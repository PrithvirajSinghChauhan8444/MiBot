package tui

import (
	"context"
	"fmt"
	"strings"
	"time"

	"assistant/src/gateway"
)

func draftTitleFromPrompt(prompt string) string {
	clean := strings.Join(strings.Fields(prompt), " ")
	if clean == "" {
		return "New chat"
	}
	runes := []rune(clean)
	if len(runes) > 48 {
		return string(runes[:47]) + "…"
	}
	return clean
}

func (a *TUIAdapter) tryHandleHITLHotkey(ctx context.Context, r rune) bool {
	a.state.mu.Lock()
	pending := a.state.PendingHITL
	emptyInput := len(a.state.InputBuffer) == 0
	if pending == nil || pending.RequiresSecret || !emptyInput {
		a.state.mu.Unlock()
		return false
	}
	var decided bool
	var approved bool
	switch r {
	case 'y', 'Y':
		decided = true
		approved = true
	case 'n', 'N':
		decided = true
		approved = false
	}
	if !decided {
		a.state.mu.Unlock()
		return false
	}
	a.state.PendingHITL = nil
	a.state.mu.Unlock()

	a.submitHITLResponse(ctx, pending, approved, "")
	return true
}

func (a *TUIAdapter) submitHITLResponse(ctx context.Context, pending *gateway.HITLApprovalPrompt, approved bool, secret string) {
	if pending == nil || a.gw == nil {
		return
	}
	verb := "DENIED"
	if approved {
		verb = "APPROVED"
	}
	a.state.AppendLog("APPROVAL", fmt.Sprintf("%s %s", verb, pending.ToolName), !approved)

	sessionID, epoch := a.currentSessionSnapshot()
	go func() {
		if a.isOfflineCheckpoint(ctx, sessionID, pending.RequestID) {
			a.resumeStoredCheckpoint(ctx, sessionID, epoch, pending, approved)
			return
		}
		err := a.gw.RespondHITL(ctx, gateway.HITLResponse{
			RequestID:   pending.RequestID,
			SessionID:   sessionID,
			Approved:    approved,
			Secret:      secret,
			RespondedAt: time.Now().UTC(),
		})
		if err != nil {
			a.state.AppendLog("ERROR", fmt.Sprintf("Failed to submit approval: %v", err), true)
			a.triggerRedraw()
		}
	}()
}

func (a *TUIAdapter) isOfflineCheckpoint(ctx context.Context, sessionID, requestID string) bool {
	checkpoints, err := a.gw.GetPendingCheckpoints(ctx, sessionID)
	if err != nil {
		return false
	}
	for _, cp := range checkpoints {
		if cp.RequestID == requestID {
			return !cp.IsLiveInMemory
		}
	}
	return false
}

func (a *TUIAdapter) resumeStoredCheckpoint(
	ctx context.Context,
	sessionID string,
	epoch uint64,
	pending *gateway.HITLApprovalPrompt,
	approved bool,
) {
	turnCtx, cancel := context.WithCancel(ctx)
	token := &tuiTurnCancel{cancel: cancel}
	a.turnMu.Lock()
	if a.cancelActive != nil {
		a.cancelActive()
	}
	a.cancelActive = cancel
	a.activeToken = token
	a.turnMu.Unlock()

	a.state.mu.Lock()
	if a.state.SessionID == sessionID {
		a.state.IsGenerating = true
		a.state.PendingHITL = nil
		a.state.StatusMessage = "Resuming checkpoint..."
		a.state.ResponseScroll = 0
	}
	a.state.mu.Unlock()

	eventCh, err := a.gw.ResumeCheckpoint(turnCtx, pending.RequestID, approved, "")
	if err != nil {
		cancel()
		a.turnMu.Lock()
		if a.activeToken == token {
			a.cancelActive = nil
			a.activeToken = nil
		}
		a.turnMu.Unlock()
		a.state.mu.Lock()
		if a.state.SessionID == sessionID {
			a.state.IsGenerating = false
			a.state.StatusMessage = ""
		}
		a.state.mu.Unlock()
		a.state.AppendLog("ERROR", fmt.Sprintf("Failed to resume checkpoint: %v", err), true)
		a.triggerRedraw()
		return
	}

	defer func() {
		cancel()
		a.turnMu.Lock()
		if a.activeToken == token {
			a.cancelActive = nil
			a.activeToken = nil
		}
		a.turnMu.Unlock()
	}()
	a.consumeTurnStream(turnCtx, eventCh, "", sessionID, epoch)
}

func (a *TUIAdapter) submitTurn(ctx context.Context, prompt string) {
	a.submitTurnForAgent(ctx, prompt, "")
}

func (a *TUIAdapter) submitTurnForAgent(ctx context.Context, prompt string, targetAgentOverride string) {
	a.startTurn(ctx, prompt, targetAgentOverride, false)
}

func (a *TUIAdapter) startTurn(ctx context.Context, prompt string, targetAgentOverride string, queueIfActive bool) <-chan struct{} {
	done := make(chan struct{})
	if a.gw == nil {
		a.state.AppendMessage(RoleUser, prompt)
		a.state.AppendMessage(RoleError, "Gateway not attached")
		close(done)
		return done
	}

	sessionID, epoch := a.currentSessionSnapshot()
	a.state.AppendMessage(RoleUser, prompt)
	a.state.mu.Lock()
	a.state.ResponseScroll = 0
	a.state.IsGenerating = true
	a.state.StatusMessage = "Connecting..."
	a.state.TurnStartedAt = time.Now()
	a.state.Activities = nil
	activeAgent := a.state.ActiveAgent
	a.state.mu.Unlock()

	turnCtx, cancel := context.WithCancel(ctx)
	token := &tuiTurnCancel{cancel: cancel}
	a.turnMu.Lock()
	queuedBehindActive := queueIfActive && (a.cancelActive != nil || a.gw.IsSessionBusy(sessionID))
	if queuedBehindActive {
		a.queuedCancels = append(a.queuedCancels, token)
	} else {
		if a.cancelActive != nil {
			a.cancelActive()
		}
		a.cancelActive = cancel
		a.activeToken = token
		a.activePrompt = prompt
	}
	a.turnMu.Unlock()

	if queuedBehindActive {
		a.state.AppendLog("VOICE", "Request queued behind active turn", false)
	}

	rawReq := gateway.InboundTurnRequest{
		SessionID: sessionID,
		Channel:   gateway.ClientTypeCLI,
		Trigger:   gateway.TriggerInteractive,
		Prompt:    prompt,
	}
	if targetAgentOverride != "" {
		rawReq.TargetAgent = targetAgentOverride
	} else if activeAgent != "" && activeAgent != "manager" && activeAgent != "auto" {
		rawReq.TargetAgent = activeAgent
	}

	if a.isDraftSession() {
		title := draftTitleFromPrompt(prompt)
		if _, createErr := a.gw.CreateSession(turnCtx, gateway.CreateSessionRequest{
			SessionID:   sessionID,
			UserID:      tuiSessionUserID,
			Channel:     gateway.ClientTypeCLI,
			Title:       title,
			ActiveAgent: activeAgent,
		}); createErr == nil {
			a.markSessionPersisted()
			a.bindAutonomousConsumer(ctx, sessionID, epoch)
			a.state.mu.Lock()
			if a.state.SessionID == sessionID {
				a.state.SessionTitle = title
			}
			a.state.mu.Unlock()
		}
	}
	eventCh, _, err := a.gw.SubmitTurn(turnCtx, rawReq)
	if err == nil {
		a.markSessionPersisted()
	}
	if err != nil {
		cancel()
		a.removeTurnCancel(token)
		if !queuedBehindActive {
			a.turnMu.Lock()
			if a.activeToken == token {
				a.cancelActive = nil
				a.activeToken = nil
				a.activePrompt = ""
			}
			a.turnMu.Unlock()
			a.state.mu.Lock()
			a.state.IsGenerating = false
			a.state.StatusMessage = ""
			a.state.mu.Unlock()
		}

		msg := err.Error()
		if a.gw.IsQuotaExceeded(msg) {
			msg += "\n\nTip: run `/models` and `/agent model manager google:gemini-2.5-flash` to switch models."
		}
		a.state.AppendMessage(RoleError, msg)
		a.state.AppendLog("ERROR", err.Error(), true)
		close(done)
		return done
	}

	go func() {
		defer close(done)
		defer func() {
			cancel()
			a.removeTurnCancel(token)
			a.turnMu.Lock()
			if a.activeToken == token {
				a.cancelActive = nil
				a.activeToken = nil
				a.activePrompt = ""
			}
			a.turnMu.Unlock()
		}()
		a.consumeTurnStream(turnCtx, eventCh, prompt, sessionID, epoch)
	}()
	return done
}

func (a *TUIAdapter) removeTurnCancel(token *tuiTurnCancel) {
	if token == nil {
		return
	}
	a.turnMu.Lock()
	defer a.turnMu.Unlock()
	kept := a.queuedCancels[:0]
	for _, existing := range a.queuedCancels {
		if existing != token {
			kept = append(kept, existing)
		}
	}
	a.queuedCancels = kept
}

func (a *TUIAdapter) consumeTurnStream(ctx context.Context, eventCh <-chan gateway.OutboundEvent, userPrompt, sessionID string, epoch uint64) {
	var collector gateway.ResponseTextCollector
	var hadTurnErr bool

	for {
		select {
		case <-ctx.Done():
			if a.isSessionEpochCurrent(epoch) {
				if a.demuxer != nil {
					a.demuxer.CancelActiveTurn()
				}
				a.triggerRedraw()
			}
			return
		case ev, ok := <-eventCh:
			if !ok {
				if !a.isSessionEpochCurrent(epoch) {
					return
				}
				a.state.mu.Lock()
				a.state.IsGenerating = false
				a.state.PendingHITL = nil
				a.state.StatusMessage = ""
				a.state.mu.Unlock()
				a.triggerRedraw()

				if !hadTurnErr && a.IsVoiceEnabled() && a.gw != nil && ctx.Err() == nil {
					if finalText := collector.Text(); finalText != "" {
						a.speakFinalResponse(ctx, userPrompt, finalText)
					}
				}
				return
			}
			if !a.isSessionEpochCurrent(epoch) || (ev.SessionID != "" && ev.SessionID != sessionID) {
				continue
			}
			if ev.Type == gateway.EventTurnError {
				hadTurnErr = true
			}
			collector.Process(ev)
			a.demuxer.Process(ev)
			a.triggerRedraw()
		}
	}
}
