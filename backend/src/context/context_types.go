// Package context is the neutral cross-plane context layer: session storage,
// working-state compaction, history hydration, prompt packaging, and spillover.
//
// It sits alongside src/skills as a shared boundary package. Orchestrator
// (Layer 2), agents (Layer 6), and gateway (Layer 1) may import it; this
// package must never import upward into orchestrator controllers or worker
// implementations. Persistence is reached through consumer-defined narrow
// interfaces (see context_store.go), wired at the composition root.
//
// Tunable limits live in config/context.json; the constants below are the
// code-level defaults used when that file (or a field in it) is absent.
// All size limits are token budgets (approximated in Go by EstimateTokens).
package context

import "time"

// Canonical limits (spec docs/CONTEXT_LAYER_API.md §2). These are defaults;
// config/context.json overrides them at load time via LoadConfig.
const (
	DefaultHistoryWindow      = 50
	CompactTriggerThreshold   = 16
	CompactTriggerTokens      = 4000
	CompactKeepRawCount       = 8
	CompactKeepRawTokens      = 1500
	MaxCompactedLineTokens    = 48
	MaxSessionSummaryTokens   = 640
	MaxActiveGoalTokens       = 48
	MaxKeyDecisions           = 12
	MaxRecentArtifacts        = 10
	MaxSessionTitleRunes      = 60
	PlannerWindowSize         = 10
	PlannerHistoryTokens      = 2000
	WorkerHistoryMaxMessages  = 12
	WorkerHistoryTokens       = 1800
	WorkerRecentTurnMaxTokens = 220
	WorkerOlderTurnMaxTokens  = 80
	ReActMessageWindow        = 16
	ReActMinMessageWindow     = 6
	ReActContextBudgetTokens  = 6000
	MaxToolOutputTokens       = 2000
	SpilloverThresholdBytes   = 102400
	SpilloverPreviewLines     = 50
	SpilloverPreviewBytes     = 32 * 1024
	DefaultFetchUncompacted   = 200
)

// SessionConfig mirrors the "session" section of config/context.json.
type SessionConfig struct {
	DefaultHistoryWindow     int  `json:"default_history_window"`
	MaxTitleRunes            int  `json:"max_title_runes"`
	DeduplicateCurrentPrompt bool `json:"deduplicate_current_prompt"`
}

// CompactionConfig mirrors the "compaction" section of config/context.json.
type CompactionConfig struct {
	Enabled               bool `json:"enabled"`
	TriggerThreshold      int  `json:"trigger_threshold"`
	TriggerTokenThreshold int  `json:"trigger_token_threshold"`
	KeepRawCount          int  `json:"keep_raw_count"`
	KeepRawTokens         int  `json:"keep_raw_tokens"`
	FetchUncompactedLimit int  `json:"fetch_uncompacted_limit"`
	MaxLineTokens         int  `json:"max_line_tokens"`
	MaxSummaryTokens      int  `json:"max_summary_tokens"`
}

// WorkingStateConfig mirrors the "working_state" section of config/context.json.
type WorkingStateConfig struct {
	MaxActiveGoalTokens int    `json:"max_active_goal_tokens"`
	MaxKeyDecisions     int    `json:"max_key_decisions"`
	MaxRecentArtifacts  int    `json:"max_recent_artifacts"`
	ArtifactPathPattern string `json:"artifact_path_pattern"`
}

// PlannerConfig mirrors the "planner" section of config/context.json.
type PlannerConfig struct {
	WindowSize          int  `json:"window_size"`
	HistoryBudgetTokens int  `json:"history_budget_tokens"`
	InjectSnapshot      bool `json:"inject_snapshot"`
	InjectLiveTerminals bool `json:"inject_live_terminals"`
	InjectCoreProfile   bool `json:"inject_core_profile"`
	InjectRuntimeEnv    bool `json:"inject_runtime_environment"`
}

// WorkerConfig mirrors the "worker" section of config/context.json.
type WorkerConfig struct {
	HistoryMaxMessages       int `json:"history_max_messages"`
	HistoryBudgetTokens      int `json:"history_budget_tokens"`
	RecentTurnCount          int `json:"recent_turn_count"`
	RecentTurnMaxTokens      int `json:"recent_turn_max_tokens"`
	OlderTurnMaxTokens       int `json:"older_turn_max_tokens"`
	ReactMessageWindow       int `json:"react_message_window"`
	ReactMinMessageWindow    int `json:"react_min_message_window"`
	ReactContextBudgetTokens int `json:"react_context_budget_tokens"`
	MaxToolOutputTokens      int `json:"max_tool_output_tokens"`
}

// ProfileFileConfig caps one profile markdown file; MaxTokens == 0 means uncapped.
type ProfileFileConfig struct {
	MaxTokens    int  `json:"max_tokens"`
	RulePriority bool `json:"rule_priority"`
}

// ProfileGroundingConfig mirrors the "profile_grounding" section of config/context.json.
type ProfileGroundingConfig struct {
	MemorySearchPaths []string                     `json:"memory_search_paths"`
	ImperativeMarkers []string                     `json:"imperative_markers"`
	Files             map[string]ProfileFileConfig `json:"files"`
}

// SpilloverConfig mirrors the "spillover" section of config/context.json.
type SpilloverConfig struct {
	Enabled              bool   `json:"enabled"`
	ArtifactsDir         string `json:"artifacts_dir"`
	FallbackArtifactsDir string `json:"fallback_artifacts_dir"`
	ThresholdBytes       int    `json:"threshold_bytes"`
	PreviewLines         int    `json:"preview_lines"`
}

// Config is the fully-typed view of config/context.json.
type Config struct {
	Session          SessionConfig          `json:"session"`
	Compaction       CompactionConfig       `json:"compaction"`
	WorkingState     WorkingStateConfig     `json:"working_state"`
	Planner          PlannerConfig          `json:"planner"`
	Worker           WorkerConfig           `json:"worker"`
	ProfileGrounding ProfileGroundingConfig `json:"profile_grounding"`
	Spillover        SpilloverConfig        `json:"spillover"`
}

// WorkingState is the structured, compaction-surviving state of a session.
// It mirrors session.SessionWorkingState without importing the orchestrator.
type WorkingState struct {
	WorkingDir      string            `json:"working_dir,omitempty"`
	ActiveGoal      string            `json:"active_goal,omitempty"`
	KeyDecisions    []string          `json:"key_decisions,omitempty"`
	OpenTasks       []string          `json:"open_tasks,omitempty"`
	RecentArtifacts []string          `json:"recent_artifacts,omitempty"`
	Metadata        map[string]string `json:"metadata,omitempty"`
	UpdatedAt       time.Time         `json:"updated_at,omitempty"`
}

// SessionContext is the neutral view of a persisted session thread.
// Channel is a plain string (not gateway.ClientType) so this package
// stays free of Layer 1 imports.
type SessionContext struct {
	SessionID        string
	UserID           string
	Channel          string
	Title            string
	Status           string
	ActiveAgent      string
	Summary          string
	SummaryUpToID    int64
	LastTurnID       string
	WorkingStateJSON string
	WorkingState     WorkingState
	MessageCount     int
	CreatedAt        time.Time
	UpdatedAt        time.Time
}

// ChatMessage is one recorded turn message (neutral twin of
// session.ChatMessage / protocol.ChatMessage).
type ChatMessage struct {
	ID              int64
	SessionID       string
	TurnID          string
	Role            string // "user", "assistant", "system", "tool"
	AgentName       string
	Content         string
	ToolCallsJSON   string
	AttachmentsJSON string
	CreatedAt       time.Time
}

// ContextWindow is a hydrated, windowed slice of history ready to package.
type ContextWindow struct {
	Session  SessionContext
	Messages []ChatMessage
	Snapshot string // formatted [PRESERVED SESSION CONTEXT] block, if any
	RawCount int
}

// SpilloverResult reports the outcome of SpillPayload: unchanged content
// when under threshold, otherwise a preview plus the on-disk pointer.
type SpilloverResult struct {
	Content       string
	Spilled       bool
	Path          string
	OriginalBytes int
}

// CheckpointStatus represents the approval state of a paused turn.
type CheckpointStatus string

const (
	CheckpointPendingApproval CheckpointStatus = "PENDING_APPROVAL"
	CheckpointResumed         CheckpointStatus = "RESUMED"
	CheckpointCancelled       CheckpointStatus = "CANCELLED"
)

// Checkpoint is a serialized turn state paused for human-in-the-loop review.
// TriggerType is a plain string so this package needs no Layer 1 import.
type Checkpoint struct {
	RequestID       string
	SessionID       string
	Status          CheckpointStatus
	TriggerType     string
	TargetAgent     string
	PendingToolName string
	PendingToolArgs string
	TurnStateJSON   string
	CreatedAt       time.Time
	UpdatedAt       time.Time
}

// ContextFilter controls session listing queries (neutral SessionFilter).
type ContextFilter struct {
	UserID          string
	Channel         string
	Status          string
	Query           string
	IncludeArchived bool
	NeedsApproval   bool
	Limit           int
	Offset          int
}

// ContextPatch applies partial updates to a persisted session record.
type ContextPatch struct {
	Title            *string
	Status           *string
	ActiveAgent      *string
	Summary          *string
	SummaryUpToID    *int64
	LastTurnID       *string
	WorkingStateJSON *string
}

// FindContextQuery identifies a session to load: by ID if set, otherwise
// the latest session for UserID/Channel. TurnID alone cannot resolve a
// session (the persistence layer has no turn index) and returns an error.
type FindContextQuery struct {
	SessionID    string
	TurnID       string
	UserID       string
	Channel      string
	HistoryLimit int // <= 0 means Config.Session.DefaultHistoryWindow
}

// ContextLookupResult is the outcome of FindContext: session plus history.
type ContextLookupResult struct {
	Session  *SessionContext
	Messages []ChatMessage
}
