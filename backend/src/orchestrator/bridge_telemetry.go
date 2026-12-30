package orchestrator

import (
	"context"
	"strings"
	"time"

	"assistant/src/bridge/protocol"
	"assistant/src/bridge/supervisor"
	"assistant/src/orchestrator/controller"
	"assistant/src/telemetry"
)

func (b *BridgeTurnExecutor) buildTurnTelemetryHandler(ctx context.Context, input controller.TurnExecutionInput) supervisor.TelemetryHandler {
	trace := telemetry.TurnTraceFromContext(ctx)
	if trace == nil {
		return nil
	}
	return func(payload *protocol.TelemetryPayload) {
		if payload == nil {
			return
		}
		applyBridgeTelemetryPayload(trace, payload, input)
	}
}

func applyBridgeTelemetryPayload(trace *telemetry.TurnTrace, payload *protocol.TelemetryPayload, input controller.TurnExecutionInput) {
	if trace == nil || payload == nil {
		return
	}
	switch payload.Kind {
	case "model_call_start":
		trace.RecordModelCallStart(telemetry.ModelCallStart{
			At:             telemetryTimestamp(payload.StartedAtMs),
			Provider:       payload.Provider,
			RequestedModel: payload.RequestedModel,
			ActualModel:    payload.ActualModel,
			Agent:          fallbackAgent(payload.Agent, input),
		})
	case "model_call":
		totalMs := payload.TotalMs
		if totalMs == 0 {
			totalMs = payload.DurationMs
		}
		trace.RecordModelCall(telemetry.ModelCallRecord{
			StartedAt:        telemetryTimestamp(payload.StartedAtMs),
			SubtaskID:        payload.SubtaskID,
			Agent:            fallbackAgent(payload.Agent, input),
			Component:        fallbackString(payload.Component, "worker"),
			Operation:        fallbackString(payload.Operation, "model_call"),
			Provider:         payload.Provider,
			RequestedModel:   payload.RequestedModel,
			ActualModel:      payload.ActualModel,
			FallbackCount:    payload.FallbackCount,
			PromptTokens:     payload.PromptTokens,
			CompletionTokens: payload.CompletionTokens,
			ThinkingTokens:   payload.ThinkingTokens,
			CachedTokens:     payload.CachedTokens,
			TTFTMs:           payload.TTFTMs,
			TotalMs:          totalMs,
			Status:           telemetryStatus(payload.Status),
			Error:            payload.Error,
			UsageSource:      payload.UsageSource,
		})
	case "tool", "span":
		durationMs := payload.DurationMs
		if durationMs == 0 {
			durationMs = payload.TotalMs
		}
		kind := telemetry.SpanKindTool
		if payload.SpanKind != "" {
			kind = telemetry.SpanKind(payload.SpanKind)
		}
		agent := fallbackAgent(payload.Agent, input)
		trace.RecordSpan(telemetry.Span{
			Kind:       kind,
			Component:  fallbackString(payload.Component, "worker"),
			Agent:      agent,
			Operation:  payload.Operation,
			SubtaskID:  payload.SubtaskID,
			StartedAt:  telemetryTimestamp(payload.StartedAtMs),
			DurationMs: durationMs,
			Status:     telemetryStatus(payload.Status),
			Error:      payload.Error,
			Attributes: telemetryAttributes(payload),
		})
	}
}

func telemetryAttributes(payload *protocol.TelemetryPayload) map[string]any {
	attrs := make(map[string]any, len(payload.Attributes)+1)
	for key, value := range payload.Attributes {
		attrs[key] = value
	}
	if payload.CallID != "" {
		attrs["call_id"] = payload.CallID
	}
	if len(attrs) == 0 {
		return nil
	}
	return attrs
}

func telemetryTimestamp(ms int64) time.Time {
	if ms <= 0 {
		return time.Time{}
	}
	return time.UnixMilli(ms).UTC()
}

func telemetryStatus(status string) telemetry.SpanStatus {
	switch strings.ToLower(strings.TrimSpace(status)) {
	case "error":
		return telemetry.SpanStatusError
	case "cancelled", "canceled":
		return telemetry.SpanStatusCancelled
	default:
		return telemetry.SpanStatusOK
	}
}

func fallbackAgent(agent string, input controller.TurnExecutionInput) string {
	if strings.TrimSpace(agent) != "" {
		return agent
	}
	return input.Decision.TargetAgent
}

func fallbackString(value, fallback string) string {
	if strings.TrimSpace(value) != "" {
		return value
	}
	return fallback
}
