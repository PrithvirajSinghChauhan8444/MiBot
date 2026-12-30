package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"text/tabwriter"

	"assistant/src/telemetry"
)

func main() {
	dir := flag.String("dir", defaultTelemetryDir(), "directory containing telemetry JSONL files")
	limit := flag.Int("limit", 0, "maximum number of turns to include (0 = all)")
	jsonOut := flag.Bool("json", false, "print selected turn summaries as JSON")
	flag.Parse()

	summaries, err := telemetry.ReadRecentSummaries(*dir, *limit)
	if err != nil {
		fmt.Fprintf(os.Stderr, "telemetry-report: %v\n", err)
		os.Exit(1)
	}
	// ReadRecentSummaries returns newest first; report chronologically.
	for i, j := 0, len(summaries)-1; i < j; i, j = i+1, j-1 {
		summaries[i], summaries[j] = summaries[j], summaries[i]
	}

	if *jsonOut {
		encoded, marshalErr := json.MarshalIndent(summaries, "", "  ")
		if marshalErr != nil {
			fmt.Fprintf(os.Stderr, "telemetry-report: marshal json: %v\n", marshalErr)
			os.Exit(1)
		}
		fmt.Println(string(encoded))
		return
	}

	if len(summaries) == 0 {
		fmt.Printf("No telemetry records found in %s\n", *dir)
		return
	}

	printTurnTable(summaries)
	fmt.Println()
	printAggregateTable(summaries)
}

func defaultTelemetryDir() string {
	if ws := strings.TrimSpace(os.Getenv("AI_ASSISTANT_WORKSPACE_DIR")); ws != "" {
		return filepath.Join(ws, "logs", "telemetry")
	}
	if home, err := os.UserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
		return filepath.Join(home, ".config", "ai_assistant", "logs", "telemetry")
	}
	return filepath.Join(".config", "ai_assistant", "logs", "telemetry")
}

func printTurnTable(summaries []telemetry.TurnSummary) {
	tw := tabwriter.NewWriter(os.Stdout, 0, 2, 2, ' ', 0)
	fmt.Fprintln(tw, "FINISHED\tSTATUS\tROUTE\tPROMPT\tTOTAL_MS\tQUEUE_MS\tPLAN_MS\tTTFT_MS\tMODEL_CALLS\tTOOLS\tPROMPT_TOK\tCOMP_TOK\tUSAGE")
	for _, item := range summaries {
		fmt.Fprintf(tw, "%s\t%s\t%s\t%s\t%d\t%d\t%s\t%s\t%d\t%d\t%s\t%s\t%s\n",
			item.FinishedAt.Format("2006-01-02 15:04:05"),
			item.Status,
			item.Route,
			truncate(item.PromptPreview, 32),
			item.TotalMs,
			item.QueueWaitMs,
			formatOptionalMs(item.PlanningMs),
			formatOptionalMs(item.FirstVisibleTokenMs),
			item.ModelCallCount,
			item.ToolCallCount,
			formatOptionalInt(item.PromptTokens),
			formatOptionalInt(item.CompletionTokens),
			item.UsageSource,
		)
	}
	_ = tw.Flush()
}

type metricAccumulator struct {
	queueWait []float64
	planning  []float64
	ttft      []float64
	total     []float64
	modelCall []float64
	promptTok []float64
	compTok   []float64
}

func (a *metricAccumulator) add(item telemetry.TurnSummary) {
	a.queueWait = append(a.queueWait, float64(item.QueueWaitMs))
	if item.PlanningMs != nil {
		a.planning = append(a.planning, float64(*item.PlanningMs))
	}
	if item.FirstVisibleTokenMs != nil {
		a.ttft = append(a.ttft, float64(*item.FirstVisibleTokenMs))
	}
	a.total = append(a.total, float64(item.TotalMs))
	a.modelCall = append(a.modelCall, float64(item.ModelCallCount))
	if item.PromptTokens != nil {
		a.promptTok = append(a.promptTok, float64(*item.PromptTokens))
	}
	if item.CompletionTokens != nil {
		a.compTok = append(a.compTok, float64(*item.CompletionTokens))
	}
}

func printAggregateTable(summaries []telemetry.TurnSummary) {
	groups := make(map[string][]telemetry.TurnSummary)
	order := make([]string, 0)
	for _, item := range summaries {
		key := item.PromptPreview
		if strings.TrimSpace(key) == "" {
			key = "(no prompt preview)"
		}
		if _, exists := groups[key]; !exists {
			order = append(order, key)
		}
		groups[key] = append(groups[key], item)
	}

	tw := tabwriter.NewWriter(os.Stdout, 0, 2, 2, ' ', 0)
	fmt.Fprintln(tw, "PROMPT\tN\tQUEUE_MED/P95\tPLAN_MED/P95\tTTFT_MED/P95\tTOTAL_MED/P95\tMODEL_CALLS_MED/P95\tPROMPT_TOKENS_MED/P95\tCOMPLETION_TOKENS_MED/P95")
	for _, key := range order {
		acc := &metricAccumulator{}
		for _, item := range groups[key] {
			acc.add(item)
		}
		fmt.Fprintf(tw, "%s\t%d\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n",
			truncate(key, 40),
			len(groups[key]),
			medianP95(acc.queueWait),
			medianP95(acc.planning),
			medianP95(acc.ttft),
			medianP95(acc.total),
			medianP95(acc.modelCall),
			medianP95(acc.promptTok),
			medianP95(acc.compTok),
		)
	}
	overall := &metricAccumulator{}
	for _, item := range summaries {
		overall.add(item)
	}
	fmt.Fprintf(tw, "OVERALL\t%d\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n",
		len(summaries),
		medianP95(overall.queueWait),
		medianP95(overall.planning),
		medianP95(overall.ttft),
		medianP95(overall.total),
		medianP95(overall.modelCall),
		medianP95(overall.promptTok),
		medianP95(overall.compTok),
	)
	_ = tw.Flush()
}

func medianP95(values []float64) string {
	if len(values) == 0 {
		return "-"
	}
	sorted := append([]float64(nil), values...)
	sort.Float64s(sorted)
	med := percentile(sorted, 50)
	p95 := percentile(sorted, 95)
	return fmt.Sprintf("%.0f/%.0f", med, p95)
}

func percentile(sorted []float64, p float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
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

func truncate(value string, maxLen int) string {
	clean := strings.ReplaceAll(strings.TrimSpace(value), "\n", " ")
	if len(clean) <= maxLen {
		return clean
	}
	if maxLen <= 3 {
		return clean[:maxLen]
	}
	return clean[:maxLen-3] + "..."
}

func formatOptionalMs(value *int64) string {
	if value == nil {
		return "-"
	}
	return fmt.Sprintf("%d", *value)
}

func formatOptionalInt(value *int64) string {
	if value == nil {
		return "-"
	}
	return fmt.Sprintf("%d", *value)
}
