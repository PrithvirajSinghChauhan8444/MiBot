package bootstrap

import (
	"math"
	"sort"
	"time"

	"assistant/src/adapters/web"
	"assistant/src/bridge/supervisor"
	"assistant/src/telemetry"
)

func telemetryEvalSpecs() []registeredEvalSpec {
	return []registeredEvalSpec{
		{
			Command: []string{
				"go", "test",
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
				"-q",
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

func buildEvalTelemetry(query telemetry.Query, enabled bool) *web.WebEvalTelemetry {
	summary := &web.WebEvalTelemetry{
		Enabled:    enabled,
		CapturedAt: time.Now().UTC().Format(time.RFC3339),
		Models:     make([]web.WebEvalTelemetryModel, 0),
		LiveTurns:  make([]web.WebEvalTelemetryLive, 0),
		Recent:     make([]web.WebEvalTelemetrySummary, 0),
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

	recent, err := query.RecentTurns(50)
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
	type modelAccumulator struct {
		turns         int
		totalMs       int64
		failed        int
		firstStatuses []float64
		ttfts         []float64
		prompt     int64
		completion int64
		hasPrompt  bool
		hasComp    bool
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
		if turn.Status == telemetry.SpanStatusOK {
			summary.CompletedTurns++
		} else {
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

		if len(summary.Recent) < 20 {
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
	summary.AvgModelCalls = round2(telemetryMean(modelCallVals))
	summary.AvgToolCalls = round2(telemetryMean(toolCallVals))
	if havePrompt {
		summary.TotalPromptTokens = telemetry.Int64Ptr(promptTotal)
	}
	if haveCompletion {
		summary.TotalCompletionTokens = telemetry.Int64Ptr(completionTotal)
	}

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
