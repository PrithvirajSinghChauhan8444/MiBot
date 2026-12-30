package telemetry

import "time"

// SchemaVersion identifies the JSONL telemetry schema version.
const SchemaVersion = 1

// SpanKind classifies a recorded telemetry span.
type SpanKind string

const (
	SpanKindTurn      SpanKind = "turn"
	SpanKindPhase     SpanKind = "phase"
	SpanKindQueue     SpanKind = "queue"
	SpanKindModelCall SpanKind = "model_call"
	SpanKindSubtask   SpanKind = "subtask"
	SpanKindTool      SpanKind = "tool"
	SpanKindBridge    SpanKind = "bridge"
	SpanKindSynthesis SpanKind = "synthesis"
)

// SpanStatus represents the terminal state of a span or turn.
type SpanStatus string

const (
	SpanStatusOK        SpanStatus = "ok"
	SpanStatusError     SpanStatus = "error"
	SpanStatusCancelled SpanStatus = "cancelled"
)

// Usage source labels. Tokens are only ever taken from provider metadata.
const (
	UsageSourceProvider    = "provider"
	UsageSourcePartial     = "partial"
	UsageSourceUnavailable = "unavailable"
)

// Record types stored in JSONL lines.
const (
	RecordTypeSpan        = "span"
	RecordTypeTurnSummary = "turn_summary"
)

// Span is an immutable, measured unit of work within a turn.
type Span struct {
	SchemaVersion int            `json:"schema_version"`
	RecordType    string         `json:"record_type"`
	SpanID        string         `json:"span_id"`
	ParentSpanID  string         `json:"parent_span_id,omitempty"`
	TraceID       string         `json:"trace_id"`
	SessionID     string         `json:"session_id"`
	TurnID        string         `json:"turn_id"`
	SubtaskID     string         `json:"subtask_id,omitempty"`
	Kind          SpanKind       `json:"kind"`
	Component     string         `json:"component"`
	Agent         string         `json:"agent,omitempty"`
	Operation     string         `json:"operation"`
	StartedAt     time.Time      `json:"started_at"`
	DurationMs    int64          `json:"duration_ms"`
	Status        SpanStatus     `json:"status"`
	Error         string         `json:"error,omitempty"`
	Attributes    map[string]any `json:"attributes,omitempty"`
	ModelUsage    *ModelUsage    `json:"model_usage,omitempty"`
}

// ModelUsage captures provider-reported model metadata and token usage.
// Nil token fields explicitly mean the provider did not report that value.
type ModelUsage struct {
	Provider         string `json:"provider,omitempty"`
	RequestedModel   string `json:"requested_model,omitempty"`
	ActualModel      string `json:"actual_model,omitempty"`
	FallbackCount    int    `json:"fallback_count"`
	PromptTokens     *int64 `json:"prompt_tokens"`
	CompletionTokens *int64 `json:"completion_tokens"`
	ThinkingTokens   *int64 `json:"thinking_tokens"`
	CachedTokens     *int64 `json:"cached_tokens"`
	TTFTMs           *int64 `json:"ttft_ms"`
	TotalMs          int64  `json:"total_ms"`
	UsageSource      string `json:"usage_source"`
}

// ModelCallRecord is the measured result of one model invocation.
type ModelCallRecord struct {
	TraceID          string
	SessionID        string
	TurnID           string
	SubtaskID        string
	Agent            string
	Component        string
	Operation        string
	StartedAt        time.Time
	Provider         string
	RequestedModel   string
	ActualModel      string
	FallbackCount    int
	PromptTokens     *int64
	CompletionTokens *int64
	ThinkingTokens   *int64
	CachedTokens     *int64
	TTFTMs           *int64
	TotalMs          int64
	Status           SpanStatus
	Error            string
	UsageSource      string
}

// ModelCallStart marks the beginning of an in-flight model call for live metrics.
type ModelCallStart struct {
	At             time.Time
	Provider       string
	RequestedModel string
	ActualModel    string
	Agent          string
}

// TurnStart initializes a per-turn trace.
type TurnStart struct {
	TraceID       string
	SessionID     string
	TurnID        string
	Channel       string
	Route         string
	PromptPreview string
	StartedAt     time.Time
}

// TurnFinish closes a turn trace.
type TurnFinish struct {
	FinishedAt time.Time
	Status     SpanStatus
	Route      string
	Error      string
}

// TurnSummary is the single aggregated record emitted per completed turn.
type TurnSummary struct {
	SchemaVersion int        `json:"schema_version"`
	RecordType    string     `json:"record_type"`
	TraceID       string     `json:"trace_id"`
	SessionID     string     `json:"session_id"`
	TurnID        string     `json:"turn_id"`
	Channel       string     `json:"channel,omitempty"`
	Route         string     `json:"route,omitempty"`
	PromptPreview string     `json:"prompt_preview,omitempty"`
	StartedAt     time.Time  `json:"started_at"`
	FinishedAt    time.Time  `json:"finished_at"`
	Status        SpanStatus `json:"status"`
	Error         string     `json:"error,omitempty"`

	IngressMs           *int64 `json:"ingress_ms"`
	QueueWaitMs         int64  `json:"queue_wait_ms"`
	FirstStatusMs       *int64 `json:"first_status_ms"`
	FirstVisibleTokenMs *int64 `json:"time_to_first_token_ms"`
	PlanningMs          *int64 `json:"planning_ms"`
	ExecutionMs         *int64 `json:"execution_ms"`
	SynthesisMs         *int64 `json:"synthesis_ms"`
	TotalMs             int64  `json:"total_ms"`

	ModelCallCount   int    `json:"model_call_count"`
	ToolCallCount    int    `json:"tool_call_count"`
	SubtaskCount     int    `json:"subtask_count"`
	FallbackCount    int    `json:"fallback_count"`
	ModelName        string `json:"model_name,omitempty"`
	RequestedModel   string `json:"requested_model,omitempty"`
	Provider         string `json:"provider,omitempty"`
	UsageSource      string `json:"usage_source"`
	PromptTokens     *int64 `json:"prompt_tokens"`
	CompletionTokens *int64 `json:"completion_tokens"`
	ThinkingTokens   *int64 `json:"thinking_tokens"`
	CachedTokens     *int64 `json:"cached_tokens"`
	TTFTMs           *int64 `json:"model_ttft_ms"`
}

// LiveUpdate carries event-derived in-flight state for realtime monitoring.
type LiveUpdate struct {
	At                 time.Time
	Phase              string
	Agent              string
	Operation          string
	ActiveTool         string
	ActiveSubtask      string
	StatusMsg          string
	ClearActiveTool    bool
	ClearActiveSubtask bool
}

// LiveTurnMetrics is the realtime view of an in-flight turn.
type LiveTurnMetrics struct {
	SchemaVersion        int       `json:"schema_version"`
	TraceID              string    `json:"trace_id"`
	SessionID            string    `json:"session_id"`
	TurnID               string    `json:"turn_id"`
	Channel              string    `json:"channel,omitempty"`
	Route                string    `json:"route,omitempty"`
	PromptPreview        string    `json:"prompt_preview,omitempty"`
	Phase                string    `json:"phase,omitempty"`
	Agent                string    `json:"agent,omitempty"`
	Operation            string    `json:"operation,omitempty"`
	ActiveTool           string    `json:"active_tool,omitempty"`
	ActiveSubtask        string    `json:"active_subtask,omitempty"`
	StatusMsg            string    `json:"status_msg,omitempty"`
	StartedAt            time.Time `json:"started_at"`
	LastEventAt          time.Time `json:"last_event_at"`
	ElapsedMs            int64     `json:"elapsed_ms"`
	LastEventAgeMs       int64     `json:"last_event_age_ms"`
	ActiveModel          string    `json:"active_model,omitempty"`
	ActiveModelProvider  string    `json:"active_model_provider,omitempty"`
	ActiveModelElapsedMs *int64    `json:"active_model_call_elapsed_ms"`
	ModelCallCount       int       `json:"model_call_count"`
	ToolCallCount        int       `json:"tool_call_count"`
}

// Int64Ptr returns a pointer to v for nullable telemetry fields.
func Int64Ptr(v int64) *int64 { return &v }

// CloneModelUsage returns a deep copy of a ModelUsage value.
func CloneModelUsage(src *ModelUsage) *ModelUsage {
	if src == nil {
		return nil
	}
	clone := *src
	clone.PromptTokens = cloneInt64(src.PromptTokens)
	clone.CompletionTokens = cloneInt64(src.CompletionTokens)
	clone.ThinkingTokens = cloneInt64(src.ThinkingTokens)
	clone.CachedTokens = cloneInt64(src.CachedTokens)
	clone.TTFTMs = cloneInt64(src.TTFTMs)
	return &clone
}

func cloneInt64(src *int64) *int64 {
	if src == nil {
		return nil
	}
	v := *src
	return &v
}

// AggregateInput is the pure input to the turn aggregator.
type AggregateInput struct {
	Spans      []Span
	StartedAt  time.Time
	FinishedAt time.Time
	Status     SpanStatus
	Route      string
	Error      string
}
