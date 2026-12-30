package bootstrap

import (
	"math"
	"sort"
	"strings"
	"time"

	"assistant/src/adapters/web"
	"assistant/src/bridge/supervisor"
	"assistant/src/telemetry"
)

func telemetryEvalSpecs() []registeredEvalSpec {
	return []registeredEvalSpec{
		{
			Command: []string{
				"go", "test", "-v",
				"./tests/go/unit/telemetry/...",
				"./tests/go/unit/bridgeprotocol/...",
				"./tests/go/modules/gateway/...",
				"./tests/go/modules/web/...",
			},
			Suite: web.WebEvalSuite{
				ID:           "suite-observability-telemetry",
				Name:         "Observability Telemetry & Metrics Pipeline",
				ShortName:    "Telemetry",
				Category:     "observability",
				TargetHelper: "system",
				Description:  "Verifies JSONL telemetry, turn aggregation, live registry, gateway timings, and metrics API endpoints.",
				TotalCases:   1,
				PassedCases:  1,
				AvgLatencyMs: 0,
				P95LatencyMs: 0,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					{
						ID:               "case-observability-1",
						SuiteID:          "suite-observability-telemetry",
						Name:             "Telemetry recorder, aggregator, live registry and metrics API",
						InputPrompt:      "go test ./tests/go/unit/telemetry/... ./tests/go/unit/bridgeprotocol/... ./tests/go/modules/gateway/... ./tests/go/modules/web/...",
						ExpectedBehavior: "Real spans/summaries aggregate truthfully, live snapshots isolate, metrics endpoints validate limits",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"go_test"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
				},
			},
		},
		{
			Command: []string{
				supervisor.FindPythonBinary(resolveBackendWorkDir()),
				"-m", "pytest",
				"tests/test_telemetry_models.py",
				"tests/test_model_call_instrumentation.py",
				"tests/test_react_engine_telemetry.py",
				"tests/test_bridge_telemetry_frames.py",
				"tests/modules/telemetry/test_bridge_daemon_telemetry.py",
				"-v",
			},
			Suite: web.WebEvalSuite{
				ID:           "suite-observability-python",
				Name:         "Python Model Instrumentation & Bridge Frames",
				ShortName:    "Instrument",
				Category:     "observability",
				TargetHelper: "research",
				Description:  "Runs pytest checks for provider usage capture, TTFT instrumentation, ReActEngine usage rollups, and telemetry frames.",
				TotalCases:   1,
				PassedCases:  1,
				AvgLatencyMs: 0,
				P95LatencyMs: 0,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					{
						ID:               "case-observability-2",
						SuiteID:          "suite-observability-python",
						Name:             "Python model instrumentation and bridge frame validation",
						InputPrompt:      "pytest tests/test_telemetry_models.py tests/test_model_call_instrumentation.py tests/test_react_engine_telemetry.py tests/test_bridge_telemetry_frames.py tests/modules/telemetry/test_bridge_daemon_telemetry.py",
						ExpectedBehavior: "Provider streams measured without mutation, token usage stays truthful, telemetry frames validate safely",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"pytest"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
				},
			},
		},
	}
}

const (
	evalTelemetryRecentLimit  = 200
	evalTelemetryDisplayLimit = 50
)

func buildEvalTelemetry(query telemetry.Query, enabled bool) *web.WebEvalTelemetry {
	summary := &web.WebEvalTelemetry{
		Enabled:    enabled,
		CapturedAt: time.Now().UTC().Format(time.RFC3339),
		Models:     make([]web.WebEvalTelemetryModel, 0),
		LiveTurns:  make([]web.WebEvalTelemetryLive, 0),
		Recent:     make([]web.WebEvalTelemetrySummary, 0),
		Series:     make([]web.WebEvalTelemetryBucket, 0),
		Egress:     &web.WebEvalEgressMetrics{StorageLocation: "local"},
		SeriesKind: "historical_series",
	}
	if !enabled || query == nil {
		return summary
	}

	for _, live := range query.LiveTurns() {
		summary.LiveTurns = append(summary.LiveTurns, web.WebEvalTelemetryLive{
			TraceID:              live.TraceID,
			TurnID:               live.TurnID,
			SessionID:            live.SessionID,
			Phase:                live.Phase,
			Agent:                live.Agent,
			Operation:            live.Operation,
			PromptPreview:        live.PromptPreview,
			ActiveTool:           live.ActiveTool,
			ActiveSubtask:        live.ActiveSubtask,
			ActiveModel:          live.ActiveModel,
			ElapsedMs:            live.ElapsedMs,
			ActiveModelElapsedMs: cloneTelemetryInt64(live.ActiveModelElapsedMs),
			LastEventAgeMs:       live.LastEventAgeMs,
			ModelCallCount:       live.ModelCallCount,
			ToolCallCount:        live.ToolCallCount,
		})
	}
	summary.LiveTurnCount = len(summary.LiveTurns)

	recent, err := query.RecentTurns(evalTelemetryRecentLimit)
	if err != nil {
		summary.Error = err.Error()
		return summary
	}
	summary.RecentTurns = len(recent)
	if summary.RecentTurns == 0 {
		return summary
	}

	var queueVals, planningVals, firstStatusVals, ttftVals, totalVals, modelCallVals, toolCallVals []float64
	var promptTotal, completionTotal int64
	havePrompt, haveCompletion := false, false
	var cloudPrompt, cloudCompletion, localPrompt, localCompletion int64
	haveCloudTokens, haveLocalTokens := false, false
	egress := summary.Egress
	egress.RecentTurns = len(recent)
	type modelAccumulator struct {
		turns         int
		totalMs       int64
		failed        int
		firstStatuses []float64
		ttfts         []float64
		prompt        int64
		completion    int64
		hasPrompt     bool
		hasComp       bool
	}
	models := make(map[string]*modelAccumulator)

	for _, turn := range recent {
		queueVals = append(queueVals, float64(turn.QueueWaitMs))
		totalVals = append(totalVals, float64(turn.TotalMs))
		modelCallVals = append(modelCallVals, float64(turn.ModelCallCount))
		toolCallVals = append(toolCallVals, float64(turn.ToolCallCount))
		if turn.PlanningMs != nil {
			planningVals = append(planningVals, float64(*turn.PlanningMs))
		}
		if turn.FirstStatusMs != nil {
			firstStatusVals = append(firstStatusVals, float64(*turn.FirstStatusMs))
		}
		if turn.FirstVisibleTokenMs != nil {
			ttftVals = append(ttftVals, float64(*turn.FirstVisibleTokenMs))
		}
		switch turn.Status {
		case telemetry.SpanStatusOK:
			summary.CompletedTurns++
		case telemetry.SpanStatusCancelled:
			summary.CancelledTurns++
		default:
			summary.FailedTurns++
		}
		switch turn.UsageSource {
		case telemetry.UsageSourceProvider, telemetry.UsageSourcePartial:
			summary.ProviderUsageTurns++
		default:
			summary.UnavailableUsageTurns++
		}
		if turn.PromptTokens != nil {
			promptTotal += *turn.PromptTokens
			havePrompt = true
			summary.TokenTurnCount++
		}
		if turn.CompletionTokens != nil {
			completionTotal += *turn.CompletionTokens
			haveCompletion = true
		}
		switch classifyProviderLocation(turn.Provider) {
		case "local":
			egress.LocalInferenceTurns++
			if turn.PromptTokens != nil {
				localPrompt += *turn.PromptTokens
				haveLocalTokens = true
			}
			if turn.CompletionTokens != nil {
				localCompletion += *turn.CompletionTokens
				haveLocalTokens = true
			}
		case "cloud":
			egress.CloudInferenceTurns++
			egress.LocalStorageCloudInferenceTurns++
			if turn.PromptTokens != nil {
				cloudPrompt += *turn.PromptTokens
				haveCloudTokens = true
			}
			if turn.CompletionTokens != nil {
				cloudCompletion += *turn.CompletionTokens
				haveCloudTokens = true
			}
		default:
			egress.UnknownInferenceTurns++
		}

		modelID := turn.ModelName
		if modelID == "" {
			modelID = "unknown"
		}
		acc := models[modelID]
		if acc == nil {
			acc = &modelAccumulator{}
			models[modelID] = acc
		}
		acc.turns++
		acc.totalMs += turn.TotalMs
		if turn.Status != telemetry.SpanStatusOK {
			acc.failed++
		}
		if turn.FirstStatusMs != nil {
			acc.firstStatuses = append(acc.firstStatuses, float64(*turn.FirstStatusMs))
		}
		if turn.FirstVisibleTokenMs != nil {
			acc.ttfts = append(acc.ttfts, float64(*turn.FirstVisibleTokenMs))
		}
		if turn.PromptTokens != nil {
			acc.prompt += *turn.PromptTokens
			acc.hasPrompt = true
		}
		if turn.CompletionTokens != nil {
			acc.completion += *turn.CompletionTokens
			acc.hasComp = true
		}

		if len(summary.Recent) < evalTelemetryDisplayLimit {
			summary.Recent = append(summary.Recent, web.WebEvalTelemetrySummary{
				TraceID:             turn.TraceID,
				TurnID:              turn.TurnID,
				SessionID:           turn.SessionID,
				PromptPreview:       turn.PromptPreview,
				Status:              string(turn.Status),
				Route:               turn.Route,
				ModelName:           turn.ModelName,
				UsageSource:         turn.UsageSource,
				FinishedAt:          formatTelemetryTime(turn.FinishedAt),
				TotalMs:             turn.TotalMs,
				QueueWaitMs:         turn.QueueWaitMs,
				PlanningMs:          cloneTelemetryInt64(turn.PlanningMs),
				FirstStatusMs:       cloneTelemetryInt64(turn.FirstStatusMs),
				FirstVisibleTokenMs: cloneTelemetryInt64(turn.FirstVisibleTokenMs),
				ModelCallCount:      turn.ModelCallCount,
				ToolCallCount:       turn.ToolCallCount,
				PromptTokens:        cloneTelemetryInt64(turn.PromptTokens),
				CompletionTokens:    cloneTelemetryInt64(turn.CompletionTokens),
			})
		}
	}

	summary.MedianQueueWaitMs = int64(telemetryPercentile(queueVals, 50))
	summary.P95QueueWaitMs = int64(telemetryPercentile(queueVals, 95))
	summary.MedianPlanningMs = int64(telemetryPercentile(planningVals, 50))
	summary.P95PlanningMs = int64(telemetryPercentile(planningVals, 95))
	summary.MedianFirstStatusMs = int64(telemetryPercentile(firstStatusVals, 50))
	summary.P95FirstStatusMs = int64(telemetryPercentile(firstStatusVals, 95))
	summary.MedianTTFTMs = int64(telemetryPercentile(ttftVals, 50))
	summary.P95TTFTMs = int64(telemetryPercentile(ttftVals, 95))
	summary.MedianTotalMs = int64(telemetryPercentile(totalVals, 50))
	summary.P95TotalMs = int64(telemetryPercentile(totalVals, 95))
	summary.P99TotalMs = int64(telemetryPercentile(totalVals, 99))
	summary.AvgTotalMs = int64(telemetryMean(totalVals))
	summary.AvgTTFTMs = int64(telemetryMean(ttftVals))
	summary.AvgModelCalls = round2(telemetryMean(modelCallVals))
	summary.AvgToolCalls = round2(telemetryMean(toolCallVals))
	if havePrompt {
		summary.TotalPromptTokens = telemetry.Int64Ptr(promptTotal)
	}
	if haveCompletion {
		summary.TotalCompletionTokens = telemetry.Int64Ptr(completionTotal)
	}
	if haveCloudTokens {
		egress.CloudPromptTokens = telemetry.Int64Ptr(cloudPrompt)
		egress.CloudCompletionTokens = telemetry.Int64Ptr(cloudCompletion)
	}
	if haveLocalTokens {
		egress.LocalPromptTokens = telemetry.Int64Ptr(localPrompt)
		egress.LocalCompletionTokens = telemetry.Int64Ptr(localCompletion)
	}
	recentCount := float64(summary.RecentTurns)
	if recentCount > 0 {
		summary.SuccessRatePct = round2(float64(summary.CompletedTurns) / recentCount * 100)
	}
	windowMinutes := telemetryWindowMinutes(summary.Recent)
	if windowMinutes > 0 {
		summary.TurnsPerMinute = round2(recentCount / windowMinutes)
		summary.ErrorsPerMinute = round2(float64(summary.FailedTurns) / windowMinutes)
		summary.TokensPerMinute = round2(float64(promptTotal+completionTotal) / windowMinutes)
	}
	summary.Series = buildTelemetryBuckets(summary.Recent)

	for modelID, acc := range models {
		modelSummary := web.WebEvalTelemetryModel{
			ModelID:             modelID,
			Turns:               acc.turns,
			AvgTotalMs:          acc.totalMs / int64(max(acc.turns, 1)),
			MedianFirstStatusMs: int64(telemetryPercentile(acc.firstStatuses, 50)),
			MedianTTFTMs:        int64(telemetryPercentile(acc.ttfts, 50)),
			FailedTurns:         acc.failed,
		}
		if acc.hasPrompt {
			modelSummary.PromptTokens = telemetry.Int64Ptr(acc.prompt)
		}
		if acc.hasComp {
			modelSummary.CompletionTokens = telemetry.Int64Ptr(acc.completion)
		}
		summary.Models = append(summary.Models, modelSummary)
	}
	sort.Slice(summary.Models, func(i, j int) bool {
		if summary.Models[i].Turns != summary.Models[j].Turns {
			return summary.Models[i].Turns > summary.Models[j].Turns
		}
		return summary.Models[i].ModelID < summary.Models[j].ModelID
	})
	return summary
}

func classifyProviderLocation(provider string) string {
	switch strings.ToLower(strings.TrimSpace(provider)) {
	case "ollama", "local", "llama.cpp", "vllm":
		return "local"
	case "google", "gemini", "openai", "anthropic", "claude", "opencode":
		return "cloud"
	default:
		return "unknown"
	}
}

func telemetryBlockTime(turn web.WebEvalTelemetrySummary) time.Time {
	if parsed, err := time.Parse(time.RFC3339, turn.FinishedAt); err == nil {
		return parsed.UTC()
	}
	return time.Time{}
}

func telemetryWindowMinutes(recent []web.WebEvalTelemetrySummary) float64 {
	var earliest, latest time.Time
	for _, turn := range recent {
		at := telemetryBlockTime(turn)
		if at.IsZero() {
			continue
		}
		if earliest.IsZero() || at.Before(earliest) {
			earliest = at
		}
		if latest.IsZero() || at.After(latest) {
			latest = at
		}
	}
	if earliest.IsZero() || latest.IsZero() {
		return 1
	}
	minutes := latest.Sub(earliest).Minutes()
	if minutes < 1 {
		return 1
	}
	return minutes
}

func buildTelemetryBuckets(recent []web.WebEvalTelemetrySummary) []web.WebEvalTelemetryBucket {
	if len(recent) == 0 {
		return []web.WebEvalTelemetryBucket{}
	}
	const bucketTarget = 10
	earliest, latest := time.Time{}, time.Time{}
	for _, turn := range recent {
		at := telemetryBlockTime(turn)
		if at.IsZero() {
			continue
		}
		if earliest.IsZero() || at.Before(earliest) {
			earliest = at
		}
		if latest.IsZero() || at.After(latest) {
			latest = at
		}
	}
	if earliest.IsZero() {
		now := time.Now().UTC()
		earliest = now.Add(-time.Minute)
		latest = now
	}
	if !latest.After(earliest) {
		latest = earliest.Add(time.Minute)
	}
	bucketCount := bucketTarget
	if len(recent) < bucketCount {
		bucketCount = len(recent)
	}
	if bucketCount < 1 {
		bucketCount = 1
	}
	type accumulator struct {
		start, end time.Time
		turns      int
		completed  int
		failed     int
		cancelled  int
		totalVals  []float64
		ttftVals   []float64
		queueVals  []float64
		prompt     int64
		completion int64
		modelCalls int
		toolCalls  int
	}
	buckets := make([]accumulator, bucketCount)
	span := latest.Sub(earliest)
	step := span / time.Duration(bucketCount)
	if step <= 0 {
		step = time.Second
	}
	for i := range buckets {
		start := earliest.Add(time.Duration(i) * step)
		buckets[i].start = start
		buckets[i].end = start.Add(step)
	}
	for _, turn := range recent {
		at := telemetryBlockTime(turn)
		idx := 0
		if !at.IsZero() {
			idx = int(at.Sub(earliest) / step)
		}
		if idx < 0 {
			idx = 0
		}
		if idx >= bucketCount {
			idx = bucketCount - 1
		}
		b := &buckets[idx]
		b.turns++
		switch turn.Status {
		case "ok":
			b.completed++
		case "cancelled":
			b.cancelled++
		default:
			b.failed++
		}
		b.totalVals = append(b.totalVals, float64(turn.TotalMs))
		if turn.FirstVisibleTokenMs != nil {
			b.ttftVals = append(b.ttftVals, float64(*turn.FirstVisibleTokenMs))
		}
		b.queueVals = append(b.queueVals, float64(turn.QueueWaitMs))
		if turn.PromptTokens != nil {
			b.prompt += *turn.PromptTokens
		}
		if turn.CompletionTokens != nil {
			b.completion += *turn.CompletionTokens
		}
		b.modelCalls += turn.ModelCallCount
		b.toolCalls += turn.ToolCallCount
	}
	out := make([]web.WebEvalTelemetryBucket, 0, bucketCount)
	for _, b := range buckets {
		turns := b.turns
		errPct := 0.0
		if turns > 0 {
			errPct = round2(float64(b.failed) / float64(turns) * 100)
		}
		out = append(out, web.WebEvalTelemetryBucket{
			Label:            b.start.UTC().Format("15:04"),
			Start:            b.start.UTC().Format(time.RFC3339),
			End:              b.end.UTC().Format(time.RFC3339),
			Turns:            turns,
			Completed:        b.completed,
			Failed:           b.failed,
			Cancelled:        b.cancelled,
			AvgTotalMs:       int64(telemetryMean(b.totalVals)),
			P95TotalMs:       int64(telemetryPercentile(b.totalVals, 95)),
			AvgTTFTMs:        int64(telemetryMean(b.ttftVals)),
			AvgQueueMs:       int64(telemetryMean(b.queueVals)),
			PromptTokens:     b.prompt,
			CompletionTokens: b.completion,
			ModelCalls:       b.modelCalls,
			ToolCalls:        b.toolCalls,
			ErrorRatePct:     errPct,
		})
	}
	return out
}

func telemetryPercentile(values []float64, p float64) float64 {
	if len(values) == 0 {
		return 0
	}
	sorted := append([]float64(nil), values...)
	sort.Float64s(sorted)
	if len(sorted) == 1 {
		return sorted[0]
	}
	idx := (p / 100.0) * float64(len(sorted)-1)
	lower := int(idx)
	upper := lower + 1
	if upper >= len(sorted) {
		return sorted[len(sorted)-1]
	}
	frac := idx - float64(lower)
	return sorted[lower] + frac*(sorted[upper]-sorted[lower])
}

func telemetryMean(values []float64) float64 {
	if len(values) == 0 {
		return 0
	}
	var total float64
	for _, v := range values {
		total += v
	}
	return total / float64(len(values))
}

func round2(value float64) float64 {
	return math.Round(value*100) / 100
}

func cloneTelemetryInt64(src *int64) *int64 {
	if src == nil {
		return nil
	}
	v := *src
	return &v
}

func formatTelemetryTime(value time.Time) string {
	if value.IsZero() {
		return ""
	}
	return value.UTC().Format(time.RFC3339)
}
