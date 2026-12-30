package web

// WebEvalTelemetry summarizes real JSONL telemetry and live in-flight turns for the Evals page.
type WebEvalTelemetry struct {
	Enabled               bool                      `json:"enabled"`
	CapturedAt            string                    `json:"captured_at"`
	Error                 string                    `json:"error,omitempty"`
	RecentTurns           int                       `json:"recent_turn_count"`
	CompletedTurns        int                       `json:"completed_turns"`
	FailedTurns           int                       `json:"failed_turns"`
	LiveTurnCount         int                       `json:"live_turn_count"`
	MedianQueueWaitMs     int64                     `json:"median_queue_wait_ms"`
	P95QueueWaitMs        int64                     `json:"p95_queue_wait_ms"`
	MedianPlanningMs      int64                     `json:"median_planning_ms"`
	P95PlanningMs         int64                     `json:"p95_planning_ms"`
	MedianFirstStatusMs   int64                     `json:"median_first_status_ms"`
	P95FirstStatusMs      int64                     `json:"p95_first_status_ms"`
	MedianTTFTMs          int64                     `json:"median_ttft_ms"`
	P95TTFTMs             int64                     `json:"p95_ttft_ms"`
	MedianTotalMs         int64                     `json:"median_total_ms"`
	P95TotalMs            int64                     `json:"p95_total_ms"`
	AvgModelCalls         float64                   `json:"avg_model_calls"`
	AvgToolCalls          float64                   `json:"avg_tool_calls"`
	TotalPromptTokens     *int64                    `json:"total_prompt_tokens"`
	TotalCompletionTokens *int64                    `json:"total_completion_tokens"`
	TokenTurnCount        int                       `json:"token_turn_count"`
	ProviderUsageTurns    int                       `json:"provider_usage_turns"`
	UnavailableUsageTurns int                       `json:"unavailable_usage_turns"`
	Models                []WebEvalTelemetryModel   `json:"models"`
	LiveTurns             []WebEvalTelemetryLive    `json:"live_turns"`
	Recent                []WebEvalTelemetrySummary `json:"recent_turns"`
	Rag                   *WebEvalRagTelemetry      `json:"rag,omitempty"`
}

// WebEvalRagTelemetry summarizes real Layer 5 memory retrieval and index telemetry.
type WebEvalRagTelemetry struct {
	Enabled              bool                     `json:"enabled"`
	CapturedAt           string                   `json:"captured_at"`
	Error                string                   `json:"error,omitempty"`
	RecentWindow         int                      `json:"recent_window"`
	Retrievals           int                      `json:"retrievals"`
	ZeroResultRetrievals int                      `json:"zero_result_retrievals"`
	FailedRetrievals     int                      `json:"failed_retrievals"`
	ZeroResultRatePct    float64                  `json:"zero_result_rate_pct"`
	MedianTotalMs        int64                    `json:"median_total_ms"`
	P95TotalMs           int64                    `json:"p95_total_ms"`
	MedianEmbedMs        int64                    `json:"median_embed_ms"`
	P95EmbedMs           int64                    `json:"p95_embed_ms"`
	MedianIndexMs        int64                    `json:"median_index_ms"`
	P95IndexMs           int64                    `json:"p95_index_ms"`
	MedianRankMs         int64                    `json:"median_rank_ms"`
	P95RankMs            int64                    `json:"p95_rank_ms"`
	AvgChunksReturned    float64                  `json:"avg_chunks_returned"`
	AvgTopScore          float64                  `json:"avg_top_score"`
	IndexEvents          int                      `json:"index_events"`
	FailedIndexEvents    int                      `json:"failed_index_events"`
	StoredFacts          int                      `json:"stored_facts"`
	DeletedFacts         int                      `json:"deleted_facts"`
	RebuiltIndexes       int                      `json:"rebuilt_indexes"`
	RecentRetrievals     []WebEvalRagRetrievalRow `json:"recent_retrievals"`
}

// WebEvalRagRetrievalRow describes one measured memory retrieval event.
type WebEvalRagRetrievalRow struct {
	Timestamp      string  `json:"timestamp"`
	QueryPreview   string  `json:"query_preview"`
	Category       string  `json:"category,omitempty"`
	ChunksReturned int     `json:"chunks_returned"`
	CandidateCount int     `json:"candidate_count"`
	IndexSize      int     `json:"index_size"`
	TopScore       float64 `json:"top_score"`
	EmbedLatencyMs float64 `json:"embed_latency_ms"`
	IndexLatencyMs float64 `json:"index_latency_ms"`
	RankLatencyMs  float64 `json:"rank_latency_ms"`
	TotalLatencyMs float64 `json:"total_latency_ms"`
	Status         string  `json:"status"`
	Error          string  `json:"error,omitempty"`
}

// WebEvalTelemetryModel rolls up real telemetry by actual model name.
type WebEvalTelemetryModel struct {
	ModelID              string `json:"model_id"`
	Turns                int    `json:"turns"`
	AvgTotalMs           int64  `json:"avg_total_ms"`
	MedianFirstStatusMs  int64  `json:"median_first_status_ms"`
	MedianTTFTMs         int64  `json:"median_ttft_ms"`
	PromptTokens     *int64 `json:"prompt_tokens"`
	CompletionTokens *int64 `json:"completion_tokens"`
	FailedTurns      int    `json:"failed_turns"`
}

// WebEvalTelemetryLive describes one currently active turn.
type WebEvalTelemetryLive struct {
	TraceID              string `json:"trace_id"`
	TurnID               string `json:"turn_id"`
	SessionID            string `json:"session_id"`
	Phase                string `json:"phase"`
	Agent                string `json:"agent"`
	Operation            string `json:"operation"`
	PromptPreview        string `json:"prompt_preview"`
	ActiveTool           string `json:"active_tool,omitempty"`
	ActiveSubtask        string `json:"active_subtask,omitempty"`
	ActiveModel          string `json:"active_model,omitempty"`
	ElapsedMs            int64  `json:"elapsed_ms"`
	ActiveModelElapsedMs *int64 `json:"active_model_call_elapsed_ms"`
	LastEventAgeMs       int64  `json:"last_event_age_ms"`
	ModelCallCount       int    `json:"model_call_count"`
	ToolCallCount        int    `json:"tool_call_count"`
}

// WebEvalTelemetrySummary describes one completed turn summary row.
type WebEvalTelemetrySummary struct {
	TraceID             string `json:"trace_id"`
	TurnID              string `json:"turn_id"`
	SessionID           string `json:"session_id"`
	PromptPreview       string `json:"prompt_preview"`
	Status              string `json:"status"`
	Route               string `json:"route"`
	ModelName           string `json:"model_name"`
	UsageSource         string `json:"usage_source"`
	FinishedAt          string `json:"finished_at"`
	TotalMs             int64  `json:"total_ms"`
	QueueWaitMs         int64  `json:"queue_wait_ms"`
	PlanningMs          *int64 `json:"planning_ms"`
	FirstStatusMs       *int64 `json:"first_status_ms"`
	FirstVisibleTokenMs *int64 `json:"time_to_first_token_ms"`
	ModelCallCount      int    `json:"model_call_count"`
	ToolCallCount       int    `json:"tool_call_count"`
	PromptTokens        *int64 `json:"prompt_tokens"`
	CompletionTokens    *int64 `json:"completion_tokens"`
}
