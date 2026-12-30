package tui

import (
	"context"
	"fmt"
	"strings"

	"assistant/src/gateway"
	"github.com/google/uuid"
)

func (a *TUIAdapter) currentSessionID() string {
	a.sessionMu.RLock()
	defer a.sessionMu.RUnlock()
	return a.sessionID
}

func (a *TUIAdapter) currentSessionSnapshot() (string, uint64) {
	a.sessionMu.RLock()
	defer a.sessionMu.RUnlock()
	return a.sessionID, a.sessionEpoch
}

func (a *TUIAdapter) promoteSession(sessionID string) (string, uint64) {
	a.sessionMu.Lock()
	defer a.sessionMu.Unlock()
	previous := a.sessionID
	a.sessionID = sessionID
	a.sessionEpoch++
	return previous, a.sessionEpoch
}

func (a *TUIAdapter) isSessionEpochCurrent(epoch uint64) bool {
	a.sessionMu.RLock()
	defer a.sessionMu.RUnlock()
	return a.sessionEpoch == epoch
}

func (a *TUIAdapter) isDraftSession() bool {
	a.sessionMu.RLock()
	defer a.sessionMu.RUnlock()
	return a.draftSession
}

func (a *TUIAdapter) markSessionPersisted() {
	a.sessionMu.Lock()
	a.draftSession = false
	a.sessionMu.Unlock()
}

// startDraftSession switches to a fresh local session that is only persisted
// once the first prompt is submitted.
func (a *TUIAdapter) startDraftSession() {
	a.cancelActiveTurnForSwitch()
	a.unbindAutonomousConsumer()
	id := uuid.NewString()
	a.sessionMu.Lock()
	a.sessionID = id
	a.sessionEpoch++
	a.draftSession = true
	a.sessionMu.Unlock()
	a.state.ApplyDraftSession(id)
	a.syncAssignedModel()
	a.triggerRedraw()
}

func (a *TUIAdapter) bindAutonomousConsumer(ctx context.Context, sessionID string, epoch uint64) {
	if a.gw == nil || sessionID == "" {
		return
	}
	a.sessionMu.Lock()
	previous := a.autonomousSess
	a.autonomousSess = sessionID
	a.sessionMu.Unlock()

	if previous != "" && previous != sessionID {
		a.gw.UnregisterAutonomousConsumer(previous)
	}
	a.gw.RegisterAutonomousConsumer(sessionID, func(req gateway.InboundTurnRequest, eventCh <-chan gateway.OutboundEvent) {
		a.refreshInterceptedMails()
		a.state.AppendLog("WATCHER", "Autonomous inbound turn triggered", false)
		a.triggerRedraw()
		a.consumeTurnStream(ctx, eventCh, req.Prompt, sessionID, epoch)
	})
}

func (a *TUIAdapter) unbindAutonomousConsumer() {
	a.sessionMu.Lock()
	sessionID := a.autonomousSess
	a.autonomousSess = ""
	a.sessionMu.Unlock()
	if sessionID != "" && a.gw != nil {
		a.gw.UnregisterAutonomousConsumer(sessionID)
	}
}

func (a *TUIAdapter) applySessionSwitch(ctx context.Context, res *gateway.SessionSwitchResult) {
	if res == nil {
		return
	}
	nextID := res.Session.SessionID
	previousID, epoch := a.promoteSession(nextID)
	a.markSessionPersisted()
	a.bindAutonomousConsumer(ctx, nextID, epoch)
	a.cancelActiveTurnForSwitch()

	pending := resumePendingPrompt(res.PendingCheckpoints)
	notice := buildResumeNotice(res, pending != nil)
	a.state.ApplySessionResume(nextID, res.Session.Title, res.ActiveAgent, notice, res.History, pending)
	a.syncAssignedModel()
	a.state.AppendLog("SYS", fmt.Sprintf("Resumed session %s (was %s)", nextID, previousID), false)
	a.triggerRedraw()
}

func (a *TUIAdapter) cancelActiveTurnForSwitch() {
	a.turnMu.Lock()
	cancel := a.cancelActive
	queued := a.queuedCancels
	a.cancelActive = nil
	a.activeToken = nil
	a.activePrompt = ""
	a.queuedCancels = nil
	a.turnMu.Unlock()
	if cancel != nil {
		cancel()
	}
	for _, qc := range queued {
		if qc != nil && qc.cancel != nil {
			qc.cancel()
		}
	}
	a.stopVoiceSpeech()
}

func resumePendingPrompt(checkpoints []gateway.PendingCheckpointInfo) *gateway.HITLApprovalPrompt {
	if len(checkpoints) == 0 {
		return nil
	}
	cp := checkpoints[0]
	return &gateway.HITLApprovalPrompt{
		RequestID:        cp.RequestID,
		ToolName:         cp.PendingToolName,
		Reason:           "Pending approval restored from saved session checkpoint",
		ArgumentsJSON:    cp.PendingToolArgs,
		AvailableChoices: []string{"Approve", "Deny"},
	}
}

func buildResumeNotice(res *gateway.SessionSwitchResult, hasPending bool) string {
	title := strings.TrimSpace(res.Session.Title)
	if title == "" {
		title = "Untitled"
	}
	agent := strings.TrimSpace(res.ActiveAgent)
	if agent == "" || agent == "auto" {
		agent = "manager"
	}
	var b strings.Builder
	fmt.Fprintf(&b, "**Session Resumed** · %s\n", title)
	fmt.Fprintf(&b, "Agent: `@%s` · Messages: %d", agent, res.Session.MessageCount)
	if hasPending {
		b.WriteString(fmt.Sprintf(" · Pending approvals: %d", len(res.PendingCheckpoints)))
	}
	if len(res.History) == 0 {
		b.WriteString("\n_No previous messages in this session._")
	}
	return b.String()
}

func (a *TUIAdapter) reportResumeError(err error) {
	if err == nil {
		return
	}
	a.state.AppendMessage(RoleError, fmt.Sprintf("Failed to resume session: %v", err))
	a.state.AppendLog("ERROR", err.Error(), true)
	a.triggerRedraw()
}
