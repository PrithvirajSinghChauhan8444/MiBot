package gateway

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"assistant/src/telemetry"
)

type delayedFeedbackHandler struct {
	blockStarted chan struct{}
	releaseBlock chan struct{}
}

func (h *delayedFeedbackHandler) ExecuteTurn(ctx context.Context, req InboundTurnRequest, eventCh chan<- OutboundEvent) error {
	if req.Prompt == "block" {
		if h.blockStarted != nil {
			h.blockStarted <- struct{}{}
		}
		select {
		case <-h.releaseBlock:
		case <-ctx.Done():
			return ctx.Err()
		}
	} else {
		time.Sleep(35 * time.Millisecond)
	}
	eventCh <- OutboundEvent{
		SessionID: req.SessionID,
		TraceID:   req.TraceID,
		Type:      EventTokenChunk,
		AgentName: "System",
		Timestamp: time.Now().UTC(),
		TextDelta: "final answer",
	}
	eventCh <- OutboundEvent{
		SessionID: req.SessionID,
		TraceID:   req.TraceID,
		Type:      EventTurnComplete,
		AgentName: "Orchestrator",
		Timestamp: time.Now().UTC(),
	}
	return nil
}

func (h *delayedFeedbackHandler) SubmitHITLResponse(context.Context, HITLResponse) error {
	return nil
}

func newImmediateFeedbackTestGateway(t *testing.T, handler TurnHandler) (*Gateway, string) {
	t.Helper()
	dir := filepath.Join(t.TempDir(), "telemetry")
	clock := telemetry.SystemClock{}
	sink := telemetry.NewJSONLSink(dir, clock)
	recorder := telemetry.NewTraceRecorder(sink, clock, nil)
	gw, err := NewGateway(handler)
	if err != nil {
		t.Fatalf("new gateway: %v", err)
	}
	t.Cleanup(func() {
		gw.Close()
		_ = sink.Close()
	})
	gw.SetTelemetryRecorder(recorder)
	return gw, dir
}

func TestGatewayEmitsImmediateFeedbackBeforeProviderTokenAndMetricsDistinguishFirstStatus(t *testing.T) {
	gw, dir := newImmediateFeedbackTestGateway(t, &delayedFeedbackHandler{})
	start := time.Now()
	eventCh, _, err := gw.SubmitTurn(context.Background(), InboundTurnRequest{
		SessionID: "sess-feedback",
		Prompt:    "hello",
	})
	if err != nil {
		t.Fatalf("submit turn: %v", err)
	}

	first := <-eventCh
	elapsed := time.Since(start)
	if first.Type != EventStatusUpdate || first.StatusMsg != ImmediateFeedbackStatus {
		t.Fatalf("first event = %+v, want immediate %q status", first, ImmediateFeedbackStatus)
	}
	if first.TextDelta != "" {
		t.Fatalf("immediate feedback must not emit assistant text: %+v", first)
	}
	if elapsed > 50*time.Millisecond {
		t.Fatalf("immediate feedback took %s, want <= 50ms", elapsed)
	}

	snap, err := gw.GetSnapshot("sess-feedback")
	if err != nil {
		t.Fatalf("snapshot after immediate feedback: %v", err)
	}
	foundLog := false
	for _, entry := range snap.RecentLogs {
		if entry.Message == ImmediateFeedbackStatus {
			foundLog = true
			break
		}
	}
	if !foundLog {
		t.Fatalf("snapshot logs missing immediate feedback: %+v", snap.RecentLogs)
	}

	var streamed strings.Builder
	var terminal *OutboundEvent
	for ev := range eventCh {
		if ev.Type == EventTokenChunk {
			streamed.WriteString(ev.TextDelta)
		}
		if ev.Type == EventTurnComplete {
			copyEv := ev
			terminal = &copyEv
		}
	}
	if streamed.String() != "final answer" {
		t.Fatalf("streamed assistant content = %q, want only provider token content", streamed.String())
	}
	if terminal == nil || terminal.Metrics == nil {
		t.Fatalf("expected terminal metrics, got %+v", terminal)
	}
	metrics := terminal.Metrics
	if metrics.FirstStatusMs == nil || *metrics.FirstStatusMs > 50 {
		t.Fatalf("first_status_ms = %v, want <= 50ms", metrics.FirstStatusMs)
	}
	if metrics.FirstVisibleTokenMs == nil || *metrics.FirstVisibleTokenMs <= *metrics.FirstStatusMs {
		t.Fatalf("first_visible_token_ms = %v, want > first_status_ms %v", metrics.FirstVisibleTokenMs, metrics.FirstStatusMs)
	}

	recent, err := telemetry.ReadRecentSummaries(dir, 1)
	if err != nil || len(recent) != 1 {
		t.Fatalf("read persisted summaries: %+v err=%v", recent, err)
	}
	summary := recent[0]
	if summary.FirstStatusMs == nil || *summary.FirstStatusMs > 50 {
		t.Fatalf("persisted first_status_ms = %v, want <= 50ms", summary.FirstStatusMs)
	}
	if summary.FirstVisibleTokenMs == nil || *summary.FirstVisibleTokenMs <= *summary.FirstStatusMs {
		t.Fatalf("persisted first_visible_token_ms = %v, want > first_status_ms %v", summary.FirstVisibleTokenMs, summary.FirstStatusMs)
	}
}

func TestGatewayEmitsImmediateFeedbackWhileTurnIsQueued(t *testing.T) {
	handler := &delayedFeedbackHandler{
		blockStarted: make(chan struct{}, 1),
		releaseBlock: make(chan struct{}),
	}
	gw, _ := newImmediateFeedbackTestGateway(t, handler)

	activeCh, _, err := gw.SubmitTurn(context.Background(), InboundTurnRequest{SessionID: "sess-queued", Prompt: "block"})
	if err != nil {
		t.Fatalf("submit active: %v", err)
	}
	<-activeCh // immediate feedback
	select {
	case <-handler.blockStarted:
	case <-time.After(time.Second):
		t.Fatal("active turn did not start")
	}

	start := time.Now()
	queuedCh, _, err := gw.SubmitTurn(context.Background(), InboundTurnRequest{SessionID: "sess-queued", Prompt: "queued"})
	if err != nil {
		t.Fatalf("submit queued: %v", err)
	}
	select {
	case first := <-queuedCh:
		if first.Type != EventStatusUpdate || first.StatusMsg != ImmediateFeedbackStatus || first.TextDelta != "" {
			t.Fatalf("queued first event = %+v, want immediate status only", first)
		}
		if elapsed := time.Since(start); elapsed > 50*time.Millisecond {
			t.Fatalf("queued feedback took %s, want <= 50ms", elapsed)
		}
	case <-time.After(100 * time.Millisecond):
		t.Fatal("queued turn did not emit immediate feedback")
	}

	close(handler.releaseBlock)
	for range activeCh {
	}
	for range queuedCh {
	}
}
