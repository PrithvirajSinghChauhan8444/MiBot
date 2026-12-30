package tui

import (
	"fmt"
	"strings"

	"assistant/src/gateway"
)

// EventDemuxer routes gateway events strictly separating user-facing response from telemetry.
type EventDemuxer struct {
	state *UIState
}

// NewEventDemuxer creates a demuxer bound to the UI state.
func NewEventDemuxer(state *UIState) *EventDemuxer {
	return &EventDemuxer{state: state}
}

// Process routes a single OutboundEvent to its appropriate destination pane.
func (d *EventDemuxer) Process(ev gateway.OutboundEvent) {
	d.state.mu.Lock()
	defer d.state.mu.Unlock()

	switch ev.Type {
	case gateway.EventTokenChunk:
		d.state.ActiveResponse.WriteString(ev.TextDelta)
		d.state.IsGenerating = true

	case gateway.EventThoughtChunk:
		clean := strings.TrimSpace(ev.TextDelta)
		if clean != "" {
			d.state.appendLogLocked("THOUGHT", clean, false)
		}

	case gateway.EventThoughtComplete:
		d.state.appendLogLocked("THOUGHT", "Reasoning complete. Answering...", false)

	case gateway.EventToolCall:
		name := "unknown"
		args := ""
		if ev.ToolCall != nil {
			name = ev.ToolCall.ToolName
			args = ev.ToolCall.ArgsJSON
		}
		d.state.appendLogLocked("TOOL-CALL", fmt.Sprintf("%s %s", name, args), false)
		d.state.appendActivityLocked(ActivityItem{Kind: ActivityToolCall, Title: name, Detail: args})

	case gateway.EventToolResult:
		name := "tool"
		summary := ev.StatusMsg
		isErr := false
		if ev.ToolResult != nil {
			name = ev.ToolResult.ToolName
			if ev.ToolResult.Output != "" {
				summary = ev.ToolResult.Output
			}
			isErr = ev.ToolResult.IsError
		}
		if summary == "" {
			summary = "ok"
		}
		cat := "TOOL-OK"
		if isErr {
			cat = "TOOL-ERR"
		}
		d.state.appendLogLocked(cat, fmt.Sprintf("%s -> %s", name, summary), isErr)
		d.state.appendActivityLocked(ActivityItem{Kind: ActivityToolDone, Title: name, Detail: summary, IsError: isErr})

	case gateway.EventPhaseChange:
		d.state.StatusMessage = string(ev.Phase)
		d.state.appendLogLocked("PHASE", string(ev.Phase), false)

	case gateway.EventPlanCreated:
		count := 0
		if ev.Plan != nil {
			count = len(ev.Plan.SubTasks)
		}
		d.state.appendLogLocked("PLAN", fmt.Sprintf("DAG plan created with %d task(s)", count), false)

	case gateway.EventPlanDiagnostic:
		d.state.appendLogLocked("PLAN-DIAG", ev.StatusMsg, true)

	case gateway.EventSubtaskStart:
		id := ""
		if ev.Subtask != nil {
			id = ev.Subtask.SubtaskID
		}
		d.state.appendLogLocked("SUBTASK", fmt.Sprintf("Start [%s]: %s", id, ev.StatusMsg), false)

	case gateway.EventSubtaskProgress:
		id := ""
		if ev.Subtask != nil {
			id = ev.Subtask.SubtaskID
		}
		d.state.appendLogLocked("PROGRESS", fmt.Sprintf("[%s] %s", id, ev.StatusMsg), false)

	case gateway.EventSubtaskComplete:
		id := ""
		if ev.Subtask != nil {
			id = ev.Subtask.SubtaskID
		}
		d.state.appendLogLocked("SUBTASK-OK", fmt.Sprintf("Finished [%s]", id), false)

	case gateway.EventSubtaskFailed:
		id := ""
		if ev.Subtask != nil {
			id = ev.Subtask.SubtaskID
		}
		errMsg := ev.Error
		if errMsg == "" && ev.Subtask != nil {
			errMsg = ev.Subtask.Error
		}
		d.state.appendLogLocked("SUBTASK-FAIL", fmt.Sprintf("Failed [%s]: %s", id, errMsg), true)
		if errMsg != "" && d.state.ErrorMessage == "" {
			d.state.ErrorMessage = fmt.Sprintf("Subtask %s failed: %s", id, errMsg)
		}

	case gateway.EventStatusUpdate:
		d.state.StatusMessage = ev.StatusMsg
		d.state.appendLogLocked("STATUS", ev.StatusMsg, false)

	case gateway.EventSystemLog:
		msg := ev.StatusMsg
		if ev.Log != nil && ev.Log.Message != "" {
			msg = ev.Log.Message
		}
		d.state.appendLogLocked("SYS", msg, false)

	case gateway.EventHITLRequest:
		d.state.PendingHITL = ev.HITL
		detail := ev.StatusMsg
		if ev.HITL != nil {
			detail = ev.HITL.ToolName
			if ev.HITL.Reason != "" {
				detail += " — " + ev.HITL.Reason
			}
		}
		d.state.appendLogLocked("APPROVAL", "Pending signoff: "+detail, false)

	case gateway.EventTurnComplete:
		d.state.IsGenerating = false
		d.state.PendingHITL = nil
		d.state.StatusMessage = ""
		d.finalizeTurn()

	case gateway.EventTurnError:
		d.state.IsGenerating = false
		d.state.PendingHITL = nil
		d.state.StatusMessage = ""
		errText := ev.Error
		if errText == "" {
			errText = ev.TextDelta
		}
		d.state.ErrorMessage = errText
		d.state.appendLogLocked("ERROR", errText, true)
		d.finalizeTurn()
	}
}

// attachActivitiesToLastMessageLocked persists this turn's tool trace on its message.
func (d *EventDemuxer) attachActivitiesToLastMessageLocked(items []ActivityItem) {
	if len(items) == 0 || len(d.state.Messages) == 0 {
		return
	}
	last := &d.state.Messages[len(d.state.Messages)-1]
	last.Activities = items
	last.cachedLines = nil
}

// appendActivityLocked records inline activity for the active turn.
func (s *UIState) appendActivityLocked(item ActivityItem) {
	if item.Kind == ActivityToolDone {
		for i := len(s.Activities) - 1; i >= 0; i-- {
			if s.Activities[i].Kind == ActivityToolCall && s.Activities[i].Title == item.Title {
				s.Activities[i] = item
				return
			}
		}
	}
	if len(s.Activities) >= 60 {
		s.Activities = append(s.Activities[:0], s.Activities[len(s.Activities)-59:]...)
	}
	s.Activities = append(s.Activities, item)
}

// finalizeTurn commits the streamed response to conversation history.
func (d *EventDemuxer) finalizeTurn() {
	respText := strings.TrimSpace(d.state.ActiveResponse.String())
	activities := append([]ActivityItem(nil), d.state.Activities...)
	if respText != "" {
		d.state.appendMessageLocked(RoleAssistant, d.state.ActiveAgent, respText)
		d.attachActivitiesToLastMessageLocked(activities)
	} else if d.state.ErrorMessage != "" {
		d.state.appendMessageLocked(RoleError, d.state.ActiveAgent, d.state.ErrorMessage)
		d.attachActivitiesToLastMessageLocked(activities)
	}
	d.state.ActiveResponse.Reset()
	d.state.ErrorMessage = ""
	d.state.ResponseScroll = 0
	d.state.Activities = nil
}

// CancelActiveTurn flushes any partial response and clears generating state when a turn is cancelled.
func (d *EventDemuxer) CancelActiveTurn() {
	d.state.mu.Lock()
	defer d.state.mu.Unlock()

	d.state.IsGenerating = false
	d.state.PendingHITL = nil
	d.state.StatusMessage = ""

	respText := strings.TrimSpace(d.state.ActiveResponse.String())
	if respText != "" {
		d.state.appendMessageLocked(RoleAssistant, d.state.ActiveAgent, respText+"\n\n_[Cancelled]_")
	} else {
		d.state.appendMessageLocked(RoleSystem, d.state.ActiveAgent, "_[Turn cancelled]_")
	}
	d.state.ActiveResponse.Reset()
	d.state.ErrorMessage = ""
	d.state.ResponseScroll = 0
	d.state.Activities = nil
}
