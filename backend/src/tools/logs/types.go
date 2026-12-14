package logtools

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"assistant/src/tools"
)

// LogEntryRecord mirrors a structured operational log entry without importing gateway.
type LogEntryRecord struct {
	Timestamp time.Time `json:"timestamp"`
	Severity  string    `json:"severity"`
	Component string    `json:"component"`
	Message   string    `json:"message"`
	TurnID    string    `json:"turn_id,omitempty"`
}

// TurnSnapshotSummary summarizes a recent or active turn tracked by the observer hub.
type TurnSnapshotSummary struct {
	SessionID string    `json:"session_id"`
	TurnID    string    `json:"turn_id"`
	Status    string    `json:"status"`
	Phase     string    `json:"phase,omitempty"`
	Error     string    `json:"error,omitempty"`
	UpdatedAt time.Time `json:"updated_at"`
}

// LogObserverService exposes live and historical turn logs to log-inspection tools.
type LogObserverService interface {
	ActiveSessionID() string
	ListSnapshots() []TurnSnapshotSummary
	GetTurnLogs(turnID string) ([]LogEntryRecord, error)
}

// SessionLogSummary summarizes a session log file on disk.
type SessionLogSummary struct {
	SessionID  string    `json:"session_id"`
	FilePath   string    `json:"file_path"`
	SizeBytes  int64     `json:"size_bytes"`
	ModifiedAt time.Time `json:"modified_at"`
	ErrorCount int       `json:"error_count"`
	LastError  string    `json:"last_error,omitempty"`
}

// FailureContext captures a failure log line along with the preceding action context.
type FailureContext struct {
	LineNumber int      `json:"line_number"`
	Failure    string   `json:"failure"`
	Preceding  []string `json:"preceding_context,omitempty"`
}

func decodeArgs(argsJSON string, target interface{}) *tools.ToolResult {
	trimmed := strings.TrimSpace(argsJSON)
	if trimmed == "" {
		trimmed = "{}"
	}
	if err := json.Unmarshal([]byte(trimmed), target); err != nil {
		return toolError(fmt.Sprintf("invalid JSON arguments: %v", err))
	}
	return nil
}

func toolJSON(payload interface{}) (*tools.ToolResult, error) {
	raw, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return toolError(fmt.Sprintf("failed to encode tool response: %v", err)), nil
	}
	return &tools.ToolResult{Stdout: string(raw), ExitCode: 0}, nil
}

func toolError(msg string) *tools.ToolResult {
	return &tools.ToolResult{
		IsError:  true,
		ExitCode: 1,
		Stderr:   msg,
	}
}
