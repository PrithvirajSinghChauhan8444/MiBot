package gateway

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"assistant/src/redaction"
)

var (
	safeSessionIDRegex = regexp.MustCompile(`[^a-zA-Z0-9_\-]`)
	rootTurnIDRegex    = regexp.MustCompile(`^(turn_[0-9]+_[0-9a-fA-F]+)`)
)

// SessionFileLogger automatically appends formatted chronological operational logs
// for every active session into dedicated files on disk (e.g., <workspace_dir>/logs/sessions/<session_id>.log).
const sessionLogSyncInterval = 2 * time.Second

type SessionFileLogger struct {
	mu            sync.Mutex
	baseDir       string
	files         map[string]*os.File
	tokenBuffers  map[string]*strings.Builder
	activeTurnIDs map[string]string
	lastSync      map[string]time.Time
	syncCount     int
}

// NewSessionFileLogger initializes a file session logger rooted in baseDir.
func NewSessionFileLogger(baseDir string) (*SessionFileLogger, error) {
	if strings.TrimSpace(baseDir) == "" {
		if home, err := os.UserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
			baseDir = filepath.Join(home, ".config", "ai_assistant", "logs", "sessions")
		} else {
			baseDir = filepath.Join(".config", "ai_assistant", "logs", "sessions")
		}
	}

	if err := os.MkdirAll(baseDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create session logs directory %q: %w", baseDir, err)
	}

	return &SessionFileLogger{
		baseDir:       baseDir,
		files:         make(map[string]*os.File),
		tokenBuffers:  make(map[string]*strings.Builder),
		activeTurnIDs: make(map[string]string),
		lastSync:      make(map[string]time.Time),
	}, nil
}

// OnEvent formats and appends execution events to the respective session's log file.
// Logging intentionally ignores ctx cancellation so terminal/cancellation events still flush buffers.
func (l *SessionFileLogger) OnEvent(_ context.Context, ev OutboundEvent) {
	sessionID := sanitizeSessionID(ev.SessionID)
	isoTime := formatEventTimestamp(ev.Timestamp)
	turnKey := rootTurnID(ev.TurnID)

	l.mu.Lock()
	defer l.mu.Unlock()

	l.rotateTurnBufferIfNeededLocked(sessionID, turnKey, isoTime)

	if ev.Type == EventTokenChunk {
		l.appendTokenLocked(sessionID, ev.AgentName, ev.TextDelta)
		return
	}

	f, err := l.getOrCreateFileLocked(sessionID)
	if err != nil {
		return
	}

	l.writeEventLocked(f, sessionID, isoTime, turnKey, ev)
	l.syncIfDueLocked(f, sessionID, ev.Type == EventTurnComplete || ev.Type == EventTurnError)
}

func (l *SessionFileLogger) syncIfDueLocked(f *os.File, sessionID string, force bool) {
	now := time.Now()
	if !force && now.Sub(l.lastSync[sessionID]) < sessionLogSyncInterval {
		return
	}
	_ = f.Sync()
	l.syncCount++
	l.lastSync[sessionID] = now
}

func formatEventTimestamp(ts time.Time) string {
	if ts.IsZero() {
		ts = time.Now().UTC()
	}
	return ts.Format(time.RFC3339Nano)
}

func rootTurnID(turnID string) string {
	trimmed := strings.TrimSpace(turnID)
	if trimmed == "" {
		return ""
	}
	if match := rootTurnIDRegex.FindString(trimmed); match != "" {
		return match
	}
	if idx := strings.Index(trimmed, "_task_"); idx > 0 {
		return trimmed[:idx]
	}
	return strings.TrimSuffix(trimmed, "_summarizer")
}

func (l *SessionFileLogger) rotateTurnBufferIfNeededLocked(sessionID, turnKey, isoTime string) {
	if turnKey == "" {
		return
	}
	prevTurn := l.activeTurnIDs[sessionID]
	if prevTurn != "" && prevTurn != turnKey {
		if buf, exists := l.tokenBuffers[sessionID]; exists && buf.Len() > 0 {
			if f, err := l.getOrCreateFileLocked(sessionID); err == nil {
				l.flushTokenBufferLocked(f, sessionID, isoTime, "[INTERRUPTED_RESPONSE]")
				l.syncIfDueLocked(f, sessionID, true)
			} else {
				buf.Reset()
			}
		}
	}
	l.activeTurnIDs[sessionID] = turnKey
}

func (l *SessionFileLogger) appendTokenLocked(sessionID, agentName, delta string) {
	buf, exists := l.tokenBuffers[sessionID]
	if !exists {
		buf = &strings.Builder{}
		l.tokenBuffers[sessionID] = buf
	}
	if strings.EqualFold(agentName, "summarizer") && buf.Len() > 0 && !strings.Contains(buf.String(), "[Summarizer Output]") {
		buf.Reset()
		buf.WriteString("[Summarizer Output]\n")
	}
	buf.WriteString(delta)
}

func (l *SessionFileLogger) flushTokenBufferLocked(f *os.File, sessionID, isoTime, header string) {
	buf, exists := l.tokenBuffers[sessionID]
	if !exists || buf.Len() == 0 {
		return
	}
	answer := strings.TrimSpace(buf.String())
	if answer != "" {
		fmt.Fprintf(f, "[%s] %s\n%s\n---\n", isoTime, header, answer)
	}
	buf.Reset()
}

func (l *SessionFileLogger) writeEventLocked(f *os.File, sessionID, isoTime, turnKey string, ev OutboundEvent) {
	switch ev.Type {
	case EventPhaseChange:
		fmt.Fprintf(f, "[%s] [PHASE_CHANGE] Phase: %s | Status: %s\n", isoTime, ev.Phase, ev.StatusMsg)

	case EventSystemLog:
		if ev.Log != nil {
			fmt.Fprintf(
				f,
				"[%s] [SYSTEM_LOG] Component: %s | Severity: %s | Code: %s | Message: %s\n",
				isoTime,
				ev.Log.Component,
				ev.Log.Severity,
				valueOrNone(ev.Log.ErrorCode),
				ev.Log.Message,
			)
		} else if strings.TrimSpace(ev.StatusMsg) != "" {
			fmt.Fprintf(f, "[%s] [SYSTEM_LOG] Agent: %s | Message: %s\n", isoTime, ev.AgentName, ev.StatusMsg)
		}

	case EventStatusUpdate:
		if strings.TrimSpace(ev.StatusMsg) != "" {
			fmt.Fprintf(f, "[%s] [STATUS_UPDATE] Agent: %s | Status: %s\n", isoTime, ev.AgentName, ev.StatusMsg)
		}

	case EventAgentStatusChanged:
		if strings.TrimSpace(ev.StatusMsg) != "" {
			fmt.Fprintf(f, "[%s] [AGENT_STATUS_CHANGED] Agent: %s | Status: %s\n", isoTime, ev.AgentName, ev.StatusMsg)
		}

	case EventConfigChanged:
		change := ev.ConfigChange
		if change != nil {
			fmt.Fprintf(
				f,
				"[%s] [CONFIG_CHANGE] Actor: %s | Session: %s | Target: %s | Field: %s | Old: %s | New: %s | Status: %s | ErrorCode: %s | Detail: %s\n",
				isoTime,
				valueOrEmpty(change.Actor),
				valueOrEmpty(change.SessionID),
				valueOrEmpty(change.Target),
				valueOrEmpty(change.Field),
				valueOrEmpty(change.OldValue),
				valueOrEmpty(change.NewValue),
				valueOrEmpty(change.Status),
				valueOrEmpty(change.ErrorCode),
				valueOrEmpty(change.Detail),
			)
		}

	case EventPlanCreated:
		if ev.Plan != nil {
			fmt.Fprintf(f, "[%s] [PLAN_CREATED] Goal: %s | Subtasks: %d\n", isoTime, ev.Plan.PrimaryGoal, len(ev.Plan.SubTasks))
			for _, st := range ev.Plan.SubTasks {
				fmt.Fprintf(f, "[%s] [PLAN_TASK] Subtask %s [@%s] (DependsOn: %v): %s\n", isoTime, st.ID, st.AssignedWorker, st.DependsOn, st.Description)
			}
		}

	case EventPlanDiagnostic:
		if ev.Diagnostic != nil {
			fmt.Fprintf(
				f,
				"[%s] [PLAN_DIAGNOSTIC] Goal: %s | Reason: %s | ErrorCode: %s | Error: %s\n",
				isoTime,
				ev.Diagnostic.Goal,
				ev.Diagnostic.Reason,
				valueOrNone(ev.Diagnostic.ErrorCode),
				redaction.RedactSecrets(valueOrNone(ev.Diagnostic.ErrorDetail)),
			)
		}

	case EventSubtaskStart:
		if ev.Subtask != nil {
			fmt.Fprintf(f, "[%s] [SUBTASK_START] Subtask: %s | Worker: %s | Desc: %s\n", isoTime, ev.Subtask.SubtaskID, ev.Subtask.Worker, ev.Subtask.Description)
		}

	case EventSubtaskComplete:
		if ev.Subtask != nil {
			fmt.Fprintf(f, "[%s] [SUBTASK_COMPLETE] Subtask: %s | Worker: %s | Duration: %dms | Artifact: %s\n", isoTime, ev.Subtask.SubtaskID, ev.Subtask.Worker, ev.Subtask.DurationMs, ev.Subtask.ArtifactPath)
			if strings.TrimSpace(ev.Subtask.Output) != "" {
				fmt.Fprintf(f, "[%s] [SUBTASK_OUTPUT] Subtask: %s | Worker: %s:\n%s\n", isoTime, ev.Subtask.SubtaskID, ev.Subtask.Worker, strings.TrimSpace(ev.Subtask.Output))
			}
		}

	case EventSubtaskFailed:
		if ev.Subtask != nil {
			detail := ev.Subtask.ErrorDetail
			if strings.TrimSpace(detail) == "" {
				detail = ev.Subtask.Error
			}
			detail = redaction.RedactSecrets(detail)
			fmt.Fprintf(
				f,
				"[%s] [SUBTASK_FAILED] Subtask: %s | Worker: %s | ErrorCode: %s | Error: %s\n",
				isoTime,
				ev.Subtask.SubtaskID,
				ev.Subtask.Worker,
				valueOrNone(ev.Subtask.ErrorCode),
				detail,
			)
		}

	case EventThoughtChunk:
		if strings.TrimSpace(ev.TextDelta) != "" {
			fmt.Fprintf(f, "[%s] [THOUGHT] Agent: %s | Content: %s\n", isoTime, ev.AgentName, strings.TrimSpace(ev.TextDelta))
		}

	case EventToolCall:
		if ev.ToolCall != nil {
			args := ev.ToolCall.ArgsJSON
			if args == "" && ev.ToolCall.Arguments != nil {
				b, _ := json.Marshal(ev.ToolCall.Arguments)
				args = string(b)
			}
			fmt.Fprintf(f, "[%s] [TOOL_CALL] Agent: %s | Tool: %s | CallID: %s | Args: %s\n", isoTime, ev.AgentName, ev.ToolCall.ToolName, ev.ToolCall.CallID, redaction.RedactSecrets(args))
		}

	case EventToolResult:
		if ev.ToolResult != nil {
			if ev.ToolResult.IsError {
				detail := ev.ErrorDetail
				if strings.TrimSpace(detail) == "" {
					detail = ev.ToolResult.Output
				}
				fmt.Fprintf(
					f,
					"[%s] [TOOL_RESULT] Agent: %s | ToolResult CallID: %s | ErrorCode: %s | Error: %s\n",
					isoTime,
					ev.AgentName,
					ev.ToolResult.CallID,
					valueOrNone(ev.ErrorCode),
					truncateLogDetail(redaction.RedactSecrets(detail), 2048),
				)
			} else {
				fmt.Fprintf(f, "[%s] [TOOL_RESULT] Agent: %s | ToolResult CallID: %s\n", isoTime, ev.AgentName, ev.ToolResult.CallID)
			}
		}

	case EventHITLRequest:
		if ev.HITL != nil {
			fmt.Fprintf(f, "[%s] [HITL_REQUEST] RequestID: %s | Tool: %s | Reason: %s\n", isoTime, ev.HITL.RequestID, ev.HITL.ToolName, ev.HITL.Reason)
		}

	case EventTurnComplete:
		metricsStr := "none"
		if ev.Metrics != nil {
			metricsStr = fmt.Sprintf(
				"duration=%dms, in_tokens=%d, out_tokens=%d, model=%s",
				ev.Metrics.TotalDurationMs,
				ev.Metrics.PromptTokens,
				ev.Metrics.CompletionTokens,
				valueOrNone(ev.Metrics.ModelName),
			)
		}
		fmt.Fprintf(f, "[%s] [TURN_COMPLETE] TurnID: %s | Metrics: %s\n", isoTime, ev.TurnID, metricsStr)
		l.flushTokenBufferLocked(f, sessionID, isoTime, "[FINAL_RESPONSE]")
		delete(l.activeTurnIDs, sessionID)

	case EventTurnError:
		detail := ev.ErrorDetail
		if strings.TrimSpace(detail) == "" {
			detail = ev.Error
		}
		fmt.Fprintf(
			f,
			"[%s] [TURN_ERROR] TurnID: %s | ErrorCode: %s | Error: %s\n",
			isoTime,
			ev.TurnID,
			valueOrNone(ev.ErrorCode),
			redaction.RedactSecrets(detail),
		)
		if ev.TurnID == "" || ev.TurnID == turnKey {
			l.flushTokenBufferLocked(f, sessionID, isoTime, "[PARTIAL_RESPONSE]")
			delete(l.activeTurnIDs, sessionID)
		}
	}
}

func valueOrNone(value string) string {
	if strings.TrimSpace(value) == "" {
		return "none"
	}
	return value
}

func truncateLogDetail(value string, maxChars int) string {
	trimmed := strings.TrimSpace(value)
	if maxChars <= 0 || len(trimmed) <= maxChars {
		return valueOrNone(trimmed)
	}
	return trimmed[:maxChars] + "...[truncated]"
}

// Close flushes and closes all underlying open session log files.
func (l *SessionFileLogger) Close() error {
	l.mu.Lock()
	defer l.mu.Unlock()

	var firstErr error
	for id, f := range l.files {
		l.syncIfDueLocked(f, id, true)
		if err := f.Close(); err != nil && firstErr == nil {
			firstErr = err
		}
		delete(l.files, id)
		delete(l.lastSync, id)
	}
	return firstErr
}

func (l *SessionFileLogger) getOrCreateFileLocked(sessionID string) (*os.File, error) {
	if f, exists := l.files[sessionID]; exists {
		return f, nil
	}

	filePath := filepath.Join(l.baseDir, sessionID+".log")
	f, err := os.OpenFile(filePath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0644)
	if err != nil {
		return nil, err
	}

	l.files[sessionID] = f
	return f, nil
}

func sanitizeSessionID(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "default"
	}
	cleaned := safeSessionIDRegex.ReplaceAllString(raw, "_")
	if len(cleaned) > 128 {
		cleaned = cleaned[:128]
	}
	return cleaned
}
