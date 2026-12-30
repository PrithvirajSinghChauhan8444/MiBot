package gateway

import (
	"context"
	"errors"
	"strings"
	"time"
)

var (
	// ErrNoActiveTurn indicates no active or queued turn exists for the session.
	ErrNoActiveTurn = errors.New("no active turn found for session")
	// ErrRetryUnavailable indicates the downstream handler does not support retrying failed calls.
	ErrRetryUnavailable = errors.New("turn retry is not supported by the attached turn handler")
	// ErrNoRetryableTurn indicates the session has no failed or cancelled turn state to retry.
	ErrNoRetryableTurn = errors.New("no retryable failed call found for session")
)

// RetryHandler is an optional Layer 2 capability that replays only failed work
// without rerunning the manager planning phase.
type RetryHandler interface {
	CanRetryTurn(sessionID string) bool
	RetryTurn(ctx context.Context, sessionID string, eventCh chan<- OutboundEvent) error
}

// CancelTurn cancels the active or queued turn for a session.
func (g *Gateway) CancelTurn(ctx context.Context, sessionID string) error {
	if strings.TrimSpace(sessionID) == "" {
		return ErrEmptySessionID
	}
	if g.queue == nil {
		return ErrNoActiveTurn
	}

	active, queued := g.queue.CancelSession(sessionID)
	if !active && queued == 0 {
		return ErrNoActiveTurn
	}

	ev := OutboundEvent{
		SessionID: sessionID,
		Type:      EventTurnCancelled,
		Phase:     PhaseCancelled,
		AgentName: "Orchestrator",
		Timestamp: time.Now().UTC(),
		StatusMsg: "Turn cancelled by user.",
	}
	if snap, err := g.hub.GetSnapshot(sessionID); err == nil && snap != nil {
		ev.TurnID = snap.TurnID
		ev.TraceID = snap.TraceID
		if snap.ActiveAgent != "" {
			ev.AgentName = snap.ActiveAgent
		}
	}
	g.hub.ProcessEvent(ctx, ev)
	return nil
}

// RetryTurn queues a retry of only the failed calls/subtasks for a session.
func (g *Gateway) RetryTurn(ctx context.Context, sessionID string) (<-chan OutboundEvent, error) {
	if strings.TrimSpace(sessionID) == "" {
		return nil, ErrEmptySessionID
	}
	rh, ok := g.handler.(RetryHandler)
	if !ok {
		return nil, ErrRetryUnavailable
	}
	if !rh.CanRetryTurn(sessionID) {
		return nil, ErrNoRetryableTurn
	}

	req := InboundTurnRequest{
		SessionID:  sessionID,
		Channel:    ClientTypeWeb,
		Trigger:    TriggerInteractive,
		TraceID:    generateRandomHex(16),
		SpanID:     generateRandomHex(8),
		ReceivedAt: time.Now().UTC(),
		Prompt:     "Retry failed calls",
	}
	runFn := func(ctx context.Context, req InboundTurnRequest, eventCh chan OutboundEvent) {
		g.runRetryPipeline(ctx, req, rh, eventCh)
	}

	initialFeedback := g.emitImmediateFeedback(ctx, req)
	if g.queue != nil {
		eventCh, err := g.queue.EnqueueWithExecutor(ctx, req, PriorityInteractive, runFn)
		if err != nil {
			return nil, err
		}
		return prependFeedbackEvent(initialFeedback, eventCh), nil
	}

	eventCh := make(chan OutboundEvent, 64)
	eventCh <- initialFeedback
	go runFn(ctx, req, eventCh)
	return eventCh, nil
}

func (g *Gateway) runRetryPipeline(
	ctx context.Context,
	req InboundTurnRequest,
	rh RetryHandler,
	clientEventCh chan OutboundEvent,
) {
	defer close(clientEventCh)

	internalEventCh := make(chan OutboundEvent, 64)
	go func() {
		defer close(internalEventCh)
		err := rh.RetryTurn(ctx, req.SessionID, internalEventCh)
		if err != nil {
			if ctx.Err() != nil || errors.Is(err, context.Canceled) {
				g.emitTurnCancelled(internalEventCh, req)
				return
			}
			g.emitTurnError(internalEventCh, req, err)
		}
	}()

	for ev := range internalEventCh {
		if ev.Timestamp.IsZero() {
			ev.Timestamp = time.Now().UTC()
		}
		if ctx.Err() != nil {
			ev = normalizeCancelledEvent(ev)
		}
		g.hub.ProcessEvent(ctx, ev)
		clientEventCh <- ev
	}
}
