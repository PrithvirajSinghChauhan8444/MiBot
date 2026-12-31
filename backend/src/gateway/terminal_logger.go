package gateway

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"
	"sync"
	"time"

	"assistant/src/redaction"
)

// TerminalLogger renders live execution events directly to a terminal writer.
type TerminalLogger struct {
	mu     sync.Mutex
	writer io.Writer
}

// NewTerminalLogger constructs a live streaming logger attached to the given writer.
func NewTerminalLogger(w io.Writer) *TerminalLogger {
	if w == nil {
		w = os.Stdout
	}
	return &TerminalLogger{
		writer: w,
	}
}

// OnEvent processes and formats execution events for terminal display.
func (l *TerminalLogger) OnEvent(ctx context.Context, ev OutboundEvent) {
	select {
	case <-ctx.Done():
		return
	default:
	}

	ts := ev.Timestamp
	if ts.IsZero() {
		ts = time.Now()
	}
	timeStr := ts.Format("15:04:05.000")
	sessID := shortSessionID(ev.SessionID)

	l.mu.Lock()
	defer l.mu.Unlock()

	switch ev.Type {
	case EventPhaseChange:
		fmt.Fprintf(l.writer, "[%s] [%s] 🔄 PHASE: %s — %s\n", timeStr, sessID, ev.Phase, ev.StatusMsg)

	case EventSystemLog:
		if ev.Log != nil {
			fmt.Fprintf(l.writer, "[%s] [%s] 📝 [%s] %s\n", timeStr, sessID, ev.Log.Component, ev.Log.Message)
		} else if strings.TrimSpace(ev.StatusMsg) != "" {
			fmt.Fprintf(l.writer, "[%s] [%s] 📝 %s\n", timeStr, sessID, ev.StatusMsg)
		}

	case EventStatusUpdate:
		if strings.TrimSpace(ev.StatusMsg) != "" {
			fmt.Fprintf(l.writer, "[%s] [%s] ℹ️  [%s] %s\n", timeStr, sessID, ev.AgentName, ev.StatusMsg)
		}

	case EventAgentStatusChanged:
		fmt.Fprintf(l.writer, "[%s] [%s] 🔁 %s\n", timeStr, sessID, ev.StatusMsg)

	case EventConfigChanged:
		if ev.ConfigChange != nil {
			fmt.Fprintf(
				l.writer,
				"[%s] [%s] ⚙️  CONFIG: %s.%s (%s -> %s) by %s\n",
				timeStr,
				sessID,
				ev.ConfigChange.Target,
				ev.ConfigChange.Field,
				valueOrNone(ev.ConfigChange.OldValue),
				valueOrNone(ev.ConfigChange.NewValue),
				ev.ConfigChange.Actor,
			)
		}

	case EventPlanCreated:
		if ev.Plan != nil {
			fmt.Fprintf(l.writer, "[%s] [%s] 📋 PLAN: %s (%d subtasks planned)\n", timeStr, sessID, ev.Plan.PrimaryGoal, len(ev.Plan.SubTasks))
			for _, st := range ev.Plan.SubTasks {
				fmt.Fprintf(l.writer, "  ├─ Subtask %s [@%s]: %s\n", st.ID, st.AssignedWorker, st.Description)
			}
		}

	case EventSubtaskStart:
		if ev.Subtask != nil {
			fmt.Fprintf(l.writer, "[%s] [%s] ⚙️  SUBTASK START: %s [@%s] %s\n", timeStr, sessID, ev.Subtask.SubtaskID, ev.Subtask.Worker, ev.Subtask.Description)
		}

	case EventSubtaskComplete:
		if ev.Subtask != nil {
			fmt.Fprintf(l.writer, "[%s] [%s] ✅ SUBTASK COMPLETE: %s (%dms)\n", timeStr, sessID, ev.Subtask.SubtaskID, ev.Subtask.DurationMs)
		}

	case EventSubtaskFailed:
		if ev.Subtask != nil {
			detail := ev.Subtask.ErrorDetail
			if strings.TrimSpace(detail) == "" {
				detail = ev.Subtask.Error
			}
			detail = redaction.RedactSecrets(detail)
			fmt.Fprintf(l.writer, "[%s] [%s] ❌ SUBTASK FAILED: %s [%s]: %s\n", timeStr, sessID, ev.Subtask.SubtaskID, ev.Subtask.ErrorCode, detail)
		}

	case EventThoughtChunk:
		if strings.TrimSpace(ev.TextDelta) != "" {
			fmt.Fprintf(l.writer, "[%s] [%s] 💭 [@%s]: %s\n", timeStr, sessID, ev.AgentName, strings.TrimSpace(ev.TextDelta))
		}

	case EventToolCall:
		if ev.ToolCall != nil {
			args := ev.ToolCall.ArgsJSON
			if args == "" && ev.ToolCall.Arguments != nil {
				b, _ := json.Marshal(ev.ToolCall.Arguments)
				args = string(b)
			}
			if len(args) > 120 {
				args = args[:117] + "..."
			}
			fmt.Fprintf(l.writer, "[%s] [%s] 🛠️  TOOL CALL: [@%s] %s(%s)\n", timeStr, sessID, ev.AgentName, ev.ToolCall.ToolName, redaction.RedactSecrets(args))
		}

	case EventToolResult:
		if ev.ToolResult != nil {
			fmt.Fprintf(l.writer, "[%s] [%s] 🔧 TOOL RESULT: [@%s] call_id=%s\n", timeStr, sessID, ev.AgentName, ev.ToolResult.CallID)
		}

	case EventHITLRequest:
		if ev.HITL != nil {
			fmt.Fprintf(l.writer, "[%s] [%s] ✋ HITL REQUIRED: %s (%s)\n", timeStr, sessID, ev.HITL.ToolName, ev.HITL.Reason)
		}

	case EventTurnComplete:
		metricsInfo := ""
		if ev.Metrics != nil {
			metricsInfo = fmt.Sprintf(" (%dms | in=%d, out=%d tokens)", ev.Metrics.TotalDurationMs, ev.Metrics.PromptTokens, ev.Metrics.CompletionTokens)
		}
		fmt.Fprintf(l.writer, "[%s] [%s] 🏁 TURN COMPLETE%s\n", timeStr, sessID, metricsInfo)

	case EventTurnError:
		detail := ev.ErrorDetail
		if strings.TrimSpace(detail) == "" {
			detail = ev.Error
		}
		fmt.Fprintf(l.writer, "[%s] [%s] ⚠️  TURN ERROR [%s]: %s\n", timeStr, sessID, ev.ErrorCode, redaction.RedactSecrets(detail))
	}
}

func shortSessionID(s string) string {
	if len(s) > 12 {
		return s[:12]
	}
	if s == "" {
		return "system"
	}
	return s
}
