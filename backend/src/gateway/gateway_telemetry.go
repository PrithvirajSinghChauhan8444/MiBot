package gateway

import (
	"strings"

	"assistant/src/redaction"
	"assistant/src/telemetry"
)

func promptPreview(prompt string) string {
	trimmed := strings.TrimSpace(prompt)
	const maxLen = 120
	if len(trimmed) <= maxLen {
		return redaction.RedactSecrets(trimmed)
	}
	return redaction.RedactSecrets(trimmed[:maxLen]) + "..."
}

func applyGatewayTelemetry(trace *telemetry.TurnTrace, ev OutboundEvent, req InboundTurnRequest) OutboundEvent {
	update := telemetry.LiveUpdate{
		At:        ev.Timestamp,
		Phase:     string(ev.Phase),
		Agent:     ev.AgentName,
		Operation: string(ev.Type),
		StatusMsg: ev.StatusMsg,
	}

	switch ev.Type {
	case EventStatusUpdate, EventPhaseChange, EventPlanCreated, EventPlanDiagnostic:
		trace.RecordFirstStatus(ev.Timestamp)
	case EventTokenChunk:
		if ev.TextDelta != "" {
			trace.RecordFirstVisibleToken(ev.Timestamp)
		}
	case EventSubtaskStart:
		if ev.Subtask != nil {
			update.ActiveSubtask = ev.Subtask.SubtaskID
			if update.Phase == "" {
				update.Phase = string(PhaseExecuting)
			}
			trace.RecordFirstStatus(ev.Timestamp)
		}
	case EventSubtaskComplete, EventSubtaskFailed:
		update.ClearActiveSubtask = true
	case EventToolCall:
		if ev.ToolCall != nil {
			update.ActiveTool = ev.ToolCall.ToolName
		}
	case EventToolResult:
		update.ClearActiveTool = true
	case EventTurnComplete, EventTurnError, EventTurnCancelled:
		update.ClearActiveTool = true
		update.ClearActiveSubtask = true
		if update.Phase == "" {
			switch ev.Type {
			case EventTurnComplete:
				update.Phase = string(PhaseCompleted)
			case EventTurnError:
				update.Phase = string(PhaseFailed)
			case EventTurnCancelled:
				update.Phase = string(PhaseCancelled)
			}
		}
	}

	trace.UpdateLive(update)

	if isTerminalEvent(ev.Type) {
		status := telemetry.SpanStatusOK
		errText := ""
		switch ev.Type {
		case EventTurnError:
			status = telemetry.SpanStatusError
			errText = ev.Error
		case EventTurnCancelled:
			status = telemetry.SpanStatusCancelled
			errText = ev.StatusMsg
		}
		summary := trace.Finish(telemetry.TurnFinish{
			FinishedAt: ev.Timestamp,
			Status:     status,
			Route:      req.TargetAgent,
			Error:      errText,
		})
		if ev.Metrics == nil && summary != nil {
			ev.Metrics = turnMetricsFromSummary(summary)
		}
	}
	return ev
}

func isTerminalEvent(eventType EventType) bool {
	return eventType == EventTurnComplete || eventType == EventTurnError || eventType == EventTurnCancelled
}

func turnMetricsFromSummary(summary *telemetry.TurnSummary) *TurnMetrics {
	if summary == nil {
		return nil
	}
	metrics := &TurnMetrics{
		ModelName:           summary.ModelName,
		UsageSource:         summary.UsageSource,
		ModelCallCount:      summary.ModelCallCount,
		ToolCallCount:       summary.ToolCallCount,
		TotalDurationMs:     summary.TotalMs,
		QueueWaitMs:         telemetry.Int64Ptr(summary.QueueWaitMs),
		PlanningMs:          cloneInt64Ptr(summary.PlanningMs),
		ExecutionMs:         cloneInt64Ptr(summary.ExecutionMs),
		FirstStatusMs:       cloneInt64Ptr(summary.FirstStatusMs),
		FirstVisibleTokenMs: cloneInt64Ptr(summary.FirstVisibleTokenMs),
	}
	if summary.PromptTokens != nil {
		metrics.PromptTokens = clampInt32(*summary.PromptTokens)
	}
	if summary.CompletionTokens != nil {
		metrics.CompletionTokens = clampInt32(*summary.CompletionTokens)
	}
	if summary.CachedTokens != nil {
		metrics.CachedTokens = clampInt32(*summary.CachedTokens)
	}
	if summary.ThinkingTokens != nil {
		metrics.ThinkingTokens = clampInt32(*summary.ThinkingTokens)
	}
	if summary.FirstVisibleTokenMs != nil {
		metrics.TimeToFirstByteMs = *summary.FirstVisibleTokenMs
	}
	return metrics
}

func cloneInt64Ptr(src *int64) *int64 {
	if src == nil {
		return nil
	}
	v := *src
	return &v
}

func clampInt32(value int64) int32 {
	const maxInt32 = int64(^uint32(0) >> 1)
	if value > maxInt32 {
		return int32(maxInt32)
	}
	if value < 0 {
		return 0
	}
	return int32(value)
}
