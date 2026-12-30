package bootstrap

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"assistant/src/adapters/web"
)

const (
	ragTelemetryWindow        = 500
	ragTelemetryRecentDisplay = 10
)

type ragTelemetryLine struct {
	RecordType     string  `json:"record_type"`
	Timestamp      string  `json:"timestamp"`
	QueryPreview   string  `json:"query_preview"`
	Category       string  `json:"category"`
	ChunksReturned int     `json:"chunks_returned"`
	CandidateCount int     `json:"candidate_count"`
	IndexSize      int     `json:"index_size"`
	TopScore       float64 `json:"top_score"`
	EmbedLatencyMs float64 `json:"embed_latency_ms"`
	IndexLatencyMs float64 `json:"index_latency_ms"`
	RankLatencyMs  float64 `json:"rank_latency_ms"`
	TotalLatencyMs float64 `json:"total_latency_ms"`
	Status         string  `json:"status"`
	Error          string  `json:"error"`
	Operation      string  `json:"operation"`
}

func buildEvalRagTelemetry(dir string, enabled bool) *web.WebEvalRagTelemetry {
	summary := &web.WebEvalRagTelemetry{
		Enabled:          enabled,
		CapturedAt:       time.Now().UTC().Format(time.RFC3339),
		RecentWindow:     ragTelemetryWindow,
		RecentRetrievals: make([]web.WebEvalRagRetrievalRow, 0),
	}
	if !enabled || strings.TrimSpace(dir) == "" {
		return summary
	}

	paths, err := listRagTelemetryFiles(dir)
	if err != nil {
		summary.Error = err.Error()
		return summary
	}

	var totalLatency, embedLatency, indexLatency, rankLatency []float64
	var topScores, chunkCounts []float64
	seenEvents := 0
	for _, path := range paths {
		if seenEvents >= ragTelemetryWindow {
			break
		}
		raw, readErr := os.ReadFile(path)
		if readErr != nil {
			summary.Error = fmt.Sprintf("read RAG telemetry file %q: %v", path, readErr)
			continue
		}
		lines := strings.Split(strings.TrimSpace(string(raw)), "\n")
		for i := len(lines) - 1; i >= 0 && seenEvents < ragTelemetryWindow; i-- {
			line := strings.TrimSpace(lines[i])
			if line == "" {
				continue
			}
			var event ragTelemetryLine
			if parseErr := json.Unmarshal([]byte(line), &event); parseErr != nil {
				if summary.Error == "" {
					summary.Error = fmt.Sprintf("parse RAG telemetry line in %q: %v", path, parseErr)
				}
				continue
			}
			if event.RecordType != "rag_retrieval" && event.RecordType != "rag_index" {
				continue
			}
			seenEvents++
			if event.RecordType == "rag_index" {
				accumulateRagIndexEvent(summary, event)
				continue
			}
			accumulateRagRetrievalEvent(
				summary, event,
				&totalLatency, &embedLatency, &indexLatency, &rankLatency,
				&topScores, &chunkCounts,
			)
		}
	}

	applyRagTelemetryPercentiles(
		summary, totalLatency, embedLatency, indexLatency, rankLatency, topScores, chunkCounts,
	)
	return summary
}

func listRagTelemetryFiles(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, fmt.Errorf("read RAG telemetry directory %q: %w", dir, err)
	}
	paths := make([]string, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".jsonl") {
			continue
		}
		paths = append(paths, filepath.Join(dir, entry.Name()))
	}
	sort.Sort(sort.Reverse(sort.StringSlice(paths)))
	return paths, nil
}

func accumulateRagIndexEvent(summary *web.WebEvalRagTelemetry, event ragTelemetryLine) {
	summary.IndexEvents++
	if event.Status == "error" {
		summary.FailedIndexEvents++
	}
	switch event.Operation {
	case "store_fact":
		summary.StoredFacts++
	case "delete_fact":
		summary.DeletedFacts++
	case "rebuild_index":
		summary.RebuiltIndexes++
	}
}

func accumulateRagRetrievalEvent(
	summary *web.WebEvalRagTelemetry,
	event ragTelemetryLine,
	totalLatency, embedLatency, indexLatency, rankLatency *[]float64,
	topScores, chunkCounts *[]float64,
) {
	summary.Retrievals++
	if event.Status == "error" {
		summary.FailedRetrievals++
	}
	if event.ChunksReturned == 0 {
		summary.ZeroResultRetrievals++
	}
	*totalLatency = append(*totalLatency, event.TotalLatencyMs)
	*embedLatency = append(*embedLatency, event.EmbedLatencyMs)
	*indexLatency = append(*indexLatency, event.IndexLatencyMs)
	*rankLatency = append(*rankLatency, event.RankLatencyMs)
	*topScores = append(*topScores, event.TopScore)
	*chunkCounts = append(*chunkCounts, float64(event.ChunksReturned))
	if len(summary.RecentRetrievals) < ragTelemetryRecentDisplay {
		summary.RecentRetrievals = append(summary.RecentRetrievals, web.WebEvalRagRetrievalRow{
			Timestamp:      event.Timestamp,
			QueryPreview:   event.QueryPreview,
			Category:       event.Category,
			ChunksReturned: event.ChunksReturned,
			CandidateCount: event.CandidateCount,
			IndexSize:      event.IndexSize,
			TopScore:       round2(event.TopScore),
			EmbedLatencyMs: round2(event.EmbedLatencyMs),
			IndexLatencyMs: round2(event.IndexLatencyMs),
			RankLatencyMs:  round2(event.RankLatencyMs),
			TotalLatencyMs: round2(event.TotalLatencyMs),
			Status:         event.Status,
			Error:          event.Error,
		})
	}
}

func applyRagTelemetryPercentiles(
	summary *web.WebEvalRagTelemetry,
	totalLatency, embedLatency, indexLatency, rankLatency []float64,
	topScores, chunkCounts []float64,
) {
	summary.MedianTotalMs = int64(math.Round(telemetryPercentile(totalLatency, 50)))
	summary.P95TotalMs = int64(math.Round(telemetryPercentile(totalLatency, 95)))
	summary.MedianEmbedMs = int64(math.Round(telemetryPercentile(embedLatency, 50)))
	summary.P95EmbedMs = int64(math.Round(telemetryPercentile(embedLatency, 95)))
	summary.MedianIndexMs = int64(math.Round(telemetryPercentile(indexLatency, 50)))
	summary.P95IndexMs = int64(math.Round(telemetryPercentile(indexLatency, 95)))
	summary.MedianRankMs = int64(math.Round(telemetryPercentile(rankLatency, 50)))
	summary.P95RankMs = int64(math.Round(telemetryPercentile(rankLatency, 95)))
	summary.AvgChunksReturned = round2(telemetryMean(chunkCounts))
	summary.AvgTopScore = round2(telemetryMean(topScores))
	if summary.Retrievals > 0 {
		summary.ZeroResultRatePct = round2(
			float64(summary.ZeroResultRetrievals) / float64(summary.Retrievals) * 100,
		)
	}
}
