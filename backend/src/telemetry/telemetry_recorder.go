package telemetry

import (
	"context"
	"fmt"
	"os"
	"sync"
	"time"

	"github.com/google/uuid"

	"assistant/src/redaction"
)

// Recorder is the narrow consumer-facing interface for starting turn traces.
type Recorder interface {
	StartTurn(ctx context.Context, start TurnStart) *TurnTrace
}

// NoopRecorder disables telemetry with zero allocations or I/O.
type NoopRecorder struct{}

// StartTurn returns nil so all trace operations are zero-cost no-ops.
func (NoopRecorder) StartTurn(context.Context, TurnStart) *TurnTrace { return nil }

// ErrorHandler receives asynchronous telemetry persistence errors.
type ErrorHandler func(error)

type turnTraceContextKey struct{}

// ContextWithTurnTrace attaches a turn trace to a context for downstream layers.
func ContextWithTurnTrace(ctx context.Context, trace *TurnTrace) context.Context {
	if trace == nil {
		return ctx
	}
	return context.WithValue(ctx, turnTraceContextKey{}, trace)
}

// TurnTraceFromContext retrieves the active turn trace, or nil when telemetry is disabled.
func TurnTraceFromContext(ctx context.Context) *TurnTrace {
	if ctx == nil {
		return nil
	}
	trace, _ := ctx.Value(turnTraceContextKey{}).(*TurnTrace)
	return trace
}

// TraceRecorder creates turn traces and persists their spans/summaries through a Sink.
type TraceRecorder struct {
	sink       Sink
	clock      Clock
	live       *LiveRegistry
	operations *OperationMetrics
	mu         sync.RWMutex
	onError    ErrorHandler
}

// NewTraceRecorder constructs a recorder injected with clock, sink, and optional live registry.
func NewTraceRecorder(sink Sink, clock Clock, live *LiveRegistry) *TraceRecorder {
	if sink == nil {
		sink = NoopSink{}
	}
	if clock == nil {
		clock = SystemClock{}
	}
	return &TraceRecorder{
		sink:  sink,
		clock: clock,
		live:  live,
		onError: func(err error) {
			_, _ = fmt.Fprintf(os.Stderr, "[telemetry] %v\n", err)
		},
	}
}

// SetOperationMetrics attaches live per-operation metrics recording for recorded spans.
func (r *TraceRecorder) SetOperationMetrics(operations *OperationMetrics) {
	if r == nil {
		return
	}
	r.mu.Lock()
	r.operations = operations
	r.mu.Unlock()
}

func (r *TraceRecorder) operationMetrics() *OperationMetrics {
	if r == nil {
		return nil
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.operations
}

// SetErrorHandler overrides where asynchronous persistence errors are reported.
func (r *TraceRecorder) SetErrorHandler(handler ErrorHandler) {
	if r == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if handler != nil {
		r.onError = handler
	}
}

func pipelineInfoFromSummary(summary TurnSummary) PipelineInfo {
	return PipelineInfo{
		TraceID:       summary.TraceID,
		TurnID:        summary.TurnID,
		SessionID:     summary.SessionID,
		Route:         summary.Route,
		Status:        string(summary.Status),
		FinishedAt:    summary.FinishedAt,
		TotalMs:       summary.TotalMs,
		QueueWaitMs:   summary.QueueWaitMs,
		PlanningMs:    int64Value(summary.PlanningMs),
		ExecutionMs:   int64Value(summary.ExecutionMs),
		FirstStatusMs: int64Value(summary.FirstStatusMs),
		TTFTMs:        int64Value(summary.FirstVisibleTokenMs),
	}
}

func int64Value(value *int64) int64 {
	if value == nil {
		return 0
	}
	return *value
}

func (r *TraceRecorder) reportError(err error) {
	if err == nil || r == nil {
		return
	}
	r.mu.RLock()
	handler := r.onError
	r.mu.RUnlock()
	if handler != nil {
		handler(err)
	}
}

// StartTurn begins a trace, registers live metrics, and returns the trace handle.
func (r *TraceRecorder) StartTurn(_ context.Context, start TurnStart) *TurnTrace {
	if r == nil {
		return nil
	}
	now := r.clock.Now()
	if start.StartedAt.IsZero() {
		start.StartedAt = now
	} else {
		start.StartedAt = start.StartedAt.UTC()
	}
	if start.TraceID == "" {
		start.TraceID = uuid.NewString()
	}
	start.PromptPreview = redaction.RedactSecrets(start.PromptPreview)
	trace := &TurnTrace{
		recorder:   r,
		start:      start,
		rootSpanID: "span_" + uuid.NewString(),
	}
	if r.live != nil {
		r.live.StartTurn(start)
	}
	return trace
}

// TurnTrace accumulates measured spans and emits one summary per turn.
type TurnTrace struct {
	mu             sync.Mutex
	recorder       *TraceRecorder
	start          TurnStart
	rootSpanID     string
	spans          []Span
	finished       bool
	summary        *TurnSummary
	firstStatus    bool
	firstToken     bool
	ingressEndedAt time.Time
}

// TraceID returns the trace identifier for this turn.
func (t *TurnTrace) TraceID() string {
	if t == nil {
		return ""
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.start.TraceID
}

// StartedAt returns the measured start timestamp.
func (t *TurnTrace) StartedAt() time.Time {
	if t == nil {
		return time.Time{}
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.start.StartedAt
}

// MarkIngressEnded records when gateway normalization finished.
func (t *TurnTrace) MarkIngressEnded(at time.Time) {
	if t == nil || at.IsZero() {
		return
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	t.ingressEndedAt = at
}

// IngressEndedAt returns the recorded normalization finish time, falling back to turn start.
func (t *TurnTrace) IngressEndedAt() time.Time {
	if t == nil {
		return time.Time{}
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if !t.ingressEndedAt.IsZero() {
		return t.ingressEndedAt
	}
	return t.start.StartedAt
}

// SetTurnID updates the turn identifier once assigned by Layer 2.
func (t *TurnTrace) SetTurnID(turnID string) {
	if t == nil || turnID == "" {
		return
	}
	t.mu.Lock()
	t.start.TurnID = turnID
	traceID := t.start.TraceID
	t.mu.Unlock()
	if t.recorder != nil && t.recorder.live != nil {
		t.recorder.live.UpdateTurnID(traceID, turnID)
	}
}

// TurnID returns the current turn identifier for this trace.
func (t *TurnTrace) TurnID() string {
	if t == nil {
		return ""
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.start.TurnID
}

// RecordSpan appends a span, filling schema identifiers and linking it to the turn.
func (t *TurnTrace) RecordSpan(span Span) {
	if t == nil {
		return
	}
	t.mu.Lock()
	if t.finished {
		t.mu.Unlock()
		return
	}
	if span.SchemaVersion == 0 {
		span.SchemaVersion = SchemaVersion
	}
	if span.RecordType == "" {
		span.RecordType = RecordTypeSpan
	}
	if span.SpanID == "" {
		span.SpanID = "span_" + uuid.NewString()
	}
	if span.ParentSpanID == "" {
		span.ParentSpanID = t.rootSpanID
	}
	if span.TraceID == "" {
		span.TraceID = t.start.TraceID
	}
	if span.SessionID == "" {
		span.SessionID = t.start.SessionID
	}
	if span.TurnID == "" {
		span.TurnID = t.start.TurnID
	}
	if span.StartedAt.IsZero() {
		span.StartedAt = t.recorder.clock.Now()
	}
	if span.Status == "" {
		span.Status = SpanStatusOK
	}
	if span.DurationMs < 0 {
		span.DurationMs = 0
	}
	span.Error = redaction.RedactSecrets(span.Error)
	t.spans = append(t.spans, span)
	t.mu.Unlock()
	if t.recorder != nil && t.recorder.live != nil {
		t.recorder.live.UpdateSpan(span)
	}
	if operations := t.recorder.operationMetrics(); operations != nil {
		operations.RecordSpan(span)
	}
}

// RecordModelCall converts a provider call measurement into a model_call span.
func (t *TurnTrace) RecordModelCall(record ModelCallRecord) {
	if t == nil {
		return
	}
	usageSource := record.UsageSource
	if usageSource == "" {
		if record.PromptTokens != nil || record.CompletionTokens != nil || record.ThinkingTokens != nil || record.CachedTokens != nil {
			usageSource = UsageSourceProvider
		} else {
			usageSource = UsageSourceUnavailable
		}
	}
	usage := &ModelUsage{
		Provider:         record.Provider,
		RequestedModel:   record.RequestedModel,
		ActualModel:      record.ActualModel,
		FallbackCount:    record.FallbackCount,
		PromptTokens:     record.PromptTokens,
		CompletionTokens: record.CompletionTokens,
		ThinkingTokens:   record.ThinkingTokens,
		CachedTokens:     record.CachedTokens,
		TTFTMs:           record.TTFTMs,
		TotalMs:          record.TotalMs,
		UsageSource:      usageSource,
	}
	startedAt := record.StartedAt
	if startedAt.IsZero() {
		startedAt = t.recorder.clock.Now().Add(-time.Duration(record.TotalMs) * time.Millisecond)
	}
	component := record.Component
	if component == "" {
		component = "model"
	}
	operation := record.Operation
	if operation == "" {
		operation = "model_call"
	}
	status := record.Status
	if status == "" {
		status = SpanStatusOK
	}
	t.RecordSpan(Span{
		SpanID:     "span_" + uuid.NewString(),
		TraceID:    record.TraceID,
		SessionID:  record.SessionID,
		TurnID:     record.TurnID,
		SubtaskID:  record.SubtaskID,
		Kind:       SpanKindModelCall,
		Component:  component,
		Agent:      record.Agent,
		Operation:  operation,
		StartedAt:  startedAt,
		DurationMs: record.TotalMs,
		Status:     status,
		Error:      record.Error,
		ModelUsage: usage,
	})
}

// RecordModelCallStart marks an in-flight model call for live monitoring.
func (t *TurnTrace) RecordModelCallStart(start ModelCallStart) {
	if t == nil {
		return
	}
	traceID := t.TraceID()
	if t.recorder != nil && t.recorder.live != nil {
		t.recorder.live.UpdateModelCallStart(traceID, start)
	}
}

// RecordFirstStatus records the first status/phase emission timestamp once.
func (t *TurnTrace) RecordFirstStatus(at time.Time) {
	if t == nil {
		return
	}
	t.mu.Lock()
	if t.firstStatus || t.finished {
		t.mu.Unlock()
		return
	}
	t.firstStatus = true
	t.mu.Unlock()
	if at.IsZero() {
		at = t.recorder.clock.Now()
	}
	t.RecordSpan(Span{
		Kind:       SpanKindTurn,
		Component:  "gateway",
		Operation:  "first_status",
		StartedAt:  at,
		DurationMs: 0,
		Status:     SpanStatusOK,
	})
}

// RecordFirstVisibleToken records the first user-visible token/ack timestamp once.
func (t *TurnTrace) RecordFirstVisibleToken(at time.Time) {
	if t == nil {
		return
	}
	t.mu.Lock()
	if t.firstToken || t.finished {
		t.mu.Unlock()
		return
	}
	t.firstToken = true
	t.mu.Unlock()
	if at.IsZero() {
		at = t.recorder.clock.Now()
	}
	t.RecordSpan(Span{
		Kind:       SpanKindTurn,
		Component:  "gateway",
		Operation:  "first_visible_token",
		StartedAt:  at,
		DurationMs: 0,
		Status:     SpanStatusOK,
	})
}

// UpdateLive applies an event-derived live state update.
func (t *TurnTrace) UpdateLive(update LiveUpdate) {
	if t == nil || t.recorder == nil || t.recorder.live == nil {
		return
	}
	t.recorder.live.UpdateLive(t.TraceID(), update)
}

// Finished reports whether the trace has already been closed.
func (t *TurnTrace) Finished() bool {
	if t == nil {
		return true
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.finished
}

// Summary returns a copy of the finalized summary, or nil if still active.
func (t *TurnTrace) Summary() *TurnSummary {
	if t == nil {
		return nil
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	if t.summary == nil {
		return nil
	}
	summary := *t.summary
	return &summary
}

// Finish computes the summary from measured spans and emits spans + turn_summary.
// Repeated calls return the same summary without rewriting records.
func (t *TurnTrace) Finish(finish TurnFinish) *TurnSummary {
	if t == nil {
		return nil
	}
	t.mu.Lock()
	if t.finished && t.summary != nil {
		summary := *t.summary
		t.mu.Unlock()
		return &summary
	}
	now := t.recorder.clock.Now()
	if finish.FinishedAt.IsZero() {
		finish.FinishedAt = now
	}
	if finish.Status == "" {
		finish.Status = SpanStatusOK
	}
	finish.Error = redaction.RedactSecrets(finish.Error)
	t.finished = true
	spans := append([]Span(nil), t.spans...)
	start := t.start
	t.mu.Unlock()

	route := finish.Route
	if route == "" {
		route = start.Route
	}
	summary := AggregateTurn(AggregateInput{
		Spans:      spans,
		StartedAt:  start.StartedAt,
		FinishedAt: finish.FinishedAt,
		Status:     finish.Status,
		Route:      route,
		Error:      finish.Error,
	})
	summary.TraceID = start.TraceID
	summary.SessionID = start.SessionID
	summary.TurnID = start.TurnID
	summary.Channel = start.Channel
	summary.PromptPreview = start.PromptPreview

	t.mu.Lock()
	t.summary = &summary
	t.mu.Unlock()

	if t.recorder.live != nil {
		t.recorder.live.CompleteTurn(summary)
	}
	if operations := t.recorder.operationMetrics(); operations != nil {
		operations.FinalizePipeline(pipelineInfoFromSummary(summary))
	}
	if t.recorder.sink != nil {
		for _, span := range spans {
			if err := t.recorder.sink.WriteSpan(span); err != nil {
				t.recorder.reportError(fmt.Errorf("write span: %w", err))
			}
		}
		if err := t.recorder.sink.WriteTurn(summary); err != nil {
			t.recorder.reportError(fmt.Errorf("write turn summary: %w", err))
		}
		if err := t.recorder.sink.Flush(); err != nil {
			t.recorder.reportError(fmt.Errorf("flush telemetry sink: %w", err))
		}
	}
	return &summary
}
