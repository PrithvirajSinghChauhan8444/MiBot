package telemetry

import (
	"sort"
	"time"
)

// AggregateTurn deterministically computes a TurnSummary from recorded spans.
// It never estimates token counts: missing provider usage remains nil.
func AggregateTurn(input AggregateInput) TurnSummary {
	spans := append([]Span(nil), input.Spans...)
	sort.SliceStable(spans, func(i, j int) bool {
		return spans[i].StartedAt.Before(spans[j].StartedAt)
	})

	startedAt := input.StartedAt
	finishedAt := input.FinishedAt
	if startedAt.IsZero() {
		startedAt = earliestSpanStart(spans)
	}
	if finishedAt.IsZero() {
		finishedAt = latestSpanEnd(spans)
	}

	summary := TurnSummary{
		SchemaVersion:  SchemaVersion,
		RecordType:     RecordTypeTurnSummary,
		StartedAt:      startedAt,
		FinishedAt:     finishedAt,
		Status:         input.Status,
		Route:          input.Route,
		Error:          input.Error,
		QueueWaitMs:    0,
		UsageSource:    UsageSourceUnavailable,
		TotalMs:        nonNegativeMs(finishedAt.Sub(startedAt)),
		ModelCallCount: 0,
		ToolCallCount:  0,
		SubtaskCount:   0,
		FallbackCount:  0,
	}
	if summary.Status == "" {
		summary.Status = SpanStatusOK
	}

	var havePlanning, haveExecution, haveSynthesis bool
	var planningMs, executionMs, synthesisMs int64
	var tokenAcc = newTokenAccumulator()
	haveFirstStatus, haveFirstToken := false, false
	var firstStatusMs, firstTokenMs int64
	var firstTTFT *int64

	for _, span := range spans {
		switch span.Kind {
		case SpanKindQueue:
			if span.Operation == "queue_wait" || span.Operation == "" {
				summary.QueueWaitMs = span.DurationMs
			}
		case SpanKindPhase:
			switch span.Operation {
			case "planning":
				planningMs += span.DurationMs
				havePlanning = true
			case "execution":
				executionMs += span.DurationMs
				haveExecution = true
			case "synthesis":
				synthesisMs += span.DurationMs
				haveSynthesis = true
			}
		case SpanKindSynthesis:
			synthesisMs += span.DurationMs
			haveSynthesis = true
		case SpanKindTurn:
			switch span.Operation {
			case "ingress", "ingress_to_dispatch":
				v := span.DurationMs
				summary.IngressMs = cloneInt64(&v)
			case "first_status":
				firstStatusMs = nonNegativeMs(span.StartedAt.Sub(startedAt))
				haveFirstStatus = true
			case "first_visible_token":
				firstTokenMs = nonNegativeMs(span.StartedAt.Sub(startedAt))
				haveFirstToken = true
			}
		case SpanKindModelCall:
			summary.ModelCallCount++
			if span.ModelUsage != nil {
				summary.FallbackCount += span.ModelUsage.FallbackCount
				if summary.ModelName == "" {
					summary.ModelName = span.ModelUsage.ActualModel
				}
				if summary.RequestedModel == "" {
					summary.RequestedModel = span.ModelUsage.RequestedModel
				}
				if summary.Provider == "" {
					summary.Provider = span.ModelUsage.Provider
				}
				if firstTTFT == nil && span.ModelUsage.TTFTMs != nil {
					firstTTFT = cloneInt64(span.ModelUsage.TTFTMs)
				}
				tokenAcc.add(span.ModelUsage)
			} else {
				tokenAcc.addUnavailable()
			}
		case SpanKindTool:
			summary.ToolCallCount++
		case SpanKindSubtask:
			summary.SubtaskCount++
		}
	}

	if havePlanning {
		summary.PlanningMs = cloneInt64(&planningMs)
	}
	if haveExecution {
		summary.ExecutionMs = cloneInt64(&executionMs)
	}
	if haveSynthesis {
		summary.SynthesisMs = cloneInt64(&synthesisMs)
	}
	if haveFirstStatus {
		summary.FirstStatusMs = cloneInt64(&firstStatusMs)
	}
	if haveFirstToken {
		summary.FirstVisibleTokenMs = cloneInt64(&firstTokenMs)
	}
	summary.TTFTMs = firstTTFT
	tokenAcc.apply(&summary)
	return summary
}

type tokenAccumulator struct {
	calls          int
	reportedCalls  int
	prompt         int64
	completion     int64
	thinking       int64
	cached         int64
	havePrompt     bool
	haveCompletion bool
	haveThinking   bool
	haveCached     bool
}

func newTokenAccumulator() *tokenAccumulator { return &tokenAccumulator{} }

func (t *tokenAccumulator) add(usage *ModelUsage) {
	t.calls++
	reported := false
	if usage.PromptTokens != nil {
		t.prompt += *usage.PromptTokens
		t.havePrompt = true
		reported = true
	}
	if usage.CompletionTokens != nil {
		t.completion += *usage.CompletionTokens
		t.haveCompletion = true
		reported = true
	}
	if usage.ThinkingTokens != nil {
		t.thinking += *usage.ThinkingTokens
		t.haveThinking = true
		reported = true
	}
	if usage.CachedTokens != nil {
		t.cached += *usage.CachedTokens
		t.haveCached = true
		reported = true
	}
	if reported {
		t.reportedCalls++
	}
}

func (t *tokenAccumulator) addUnavailable() {
	t.calls++
}

func (t *tokenAccumulator) apply(summary *TurnSummary) {
	if t.havePrompt {
		summary.PromptTokens = cloneInt64(&t.prompt)
	}
	if t.haveCompletion {
		summary.CompletionTokens = cloneInt64(&t.completion)
	}
	if t.haveThinking {
		summary.ThinkingTokens = cloneInt64(&t.thinking)
	}
	if t.haveCached {
		summary.CachedTokens = cloneInt64(&t.cached)
	}
	switch {
	case t.calls > 0 && t.reportedCalls == t.calls:
		summary.UsageSource = UsageSourceProvider
	case t.reportedCalls > 0:
		summary.UsageSource = UsageSourcePartial
	default:
		summary.UsageSource = UsageSourceUnavailable
	}
}

func earliestSpanStart(spans []Span) time.Time {
	var earliest time.Time
	for _, span := range spans {
		if span.StartedAt.IsZero() {
			continue
		}
		if earliest.IsZero() || span.StartedAt.Before(earliest) {
			earliest = span.StartedAt
		}
	}
	return earliest
}

func latestSpanEnd(spans []Span) time.Time {
	var latest time.Time
	for _, span := range spans {
		if span.StartedAt.IsZero() {
			continue
		}
		end := span.StartedAt.Add(time.Duration(span.DurationMs) * time.Millisecond)
		if latest.IsZero() || end.After(latest) {
			latest = end
		}
	}
	return latest
}

func nonNegativeMs(d time.Duration) int64 {
	ms := d.Milliseconds()
	if ms < 0 {
		return 0
	}
	return ms
}
