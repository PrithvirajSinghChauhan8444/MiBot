package gateway

import (
	"context"
	"time"

	"assistant/src/telemetry"
)

// ImmediateFeedbackStatus is the local acknowledgement shown as soon as a turn
// is accepted, before any model/provider work begins.
const ImmediateFeedbackStatus = "Working…"

func buildImmediateFeedbackEvent(req InboundTurnRequest, now time.Time) OutboundEvent {
	return OutboundEvent{
		SessionID: req.SessionID,
		TraceID:   req.TraceID,
		Type:      EventStatusUpdate,
		AgentName: "Assistant",
		Timestamp: now,
		StatusMsg: ImmediateFeedbackStatus,
	}
}

func (g *Gateway) emitImmediateFeedback(ctx context.Context, req InboundTurnRequest) OutboundEvent {
	now := time.Now().UTC()
	if trace := telemetry.TurnTraceFromContext(ctx); trace != nil {
		trace.RecordFirstStatus(now)
	}
	ev := buildImmediateFeedbackEvent(req, now)
	if g != nil && g.hub != nil {
		g.hub.ProcessEvent(ctx, ev)
	}
	return ev
}

func prependFeedbackEvent(initial OutboundEvent, source <-chan OutboundEvent) <-chan OutboundEvent {
	merged := make(chan OutboundEvent, 64)
	merged <- initial
	go func() {
		defer close(merged)
		for ev := range source {
			merged <- ev
		}
	}()
	return merged
}
