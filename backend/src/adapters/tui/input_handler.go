package tui

import (
	"context"
	"strings"

	"assistant/src/skills"
)

// handleCtrlC cancels an active turn, clears input, or closes transient view state.
// It returns true when the application should exit.
func (a *TUIAdapter) handleCtrlC() bool {
	a.turnMu.Lock()
	cancel := a.cancelActive
	queued := a.queuedCancels
	a.cancelActive = nil
	a.activeToken = nil
	a.queuedCancels = nil
	a.activePrompt = ""
	a.turnMu.Unlock()

	a.stopVoiceSpeech()
	if cancel != nil || len(queued) > 0 {
		if cancel != nil {
			cancel()
		}
		for _, qc := range queued {
			if qc != nil && qc.cancel != nil {
				qc.cancel()
			}
		}
		a.state.mu.Lock()
		a.state.IsGenerating = false
		if a.state.PendingHITL != nil && a.state.PendingHITL.RequiresSecret {
			a.state.resetSecretInputLocked()
		}
		a.state.PendingHITL = nil
		a.state.StatusMessage = ""
		a.state.mu.Unlock()
		a.state.AppendLog("SYS", "User cancelled running turn (Ctrl+C)", false)
		return false
	}

	a.state.mu.Lock()
	hasInput := len(a.state.InputBuffer) > 0
	if hasInput {
		a.state.clearInputBufferLocked()
		a.state.IsSuggestVisible = false
		a.state.SuggestNavigated = false
	}
	a.state.mu.Unlock()
	if hasInput {
		return false
	}
	return true
}

// handleEnter handles submission, suggestion acceptance, and approval hotkeys.
func (a *TUIAdapter) handleEnter(ctx context.Context) (shouldExit bool) {
	a.state.mu.Lock()
	pending := a.state.PendingHITL
	if pending != nil && pending.RequiresSecret {
		secret := string(a.state.InputBuffer)
		if secret == "" {
			a.state.mu.Unlock()
			return false
		}
		a.state.resetSecretInputLocked()
		a.state.PendingHITL = nil
		a.state.mu.Unlock()
		a.submitHITLResponse(ctx, pending, true, secret)
		return false
	}
	if pending != nil && len(a.state.InputBuffer) == 0 {
		a.state.PendingHITL = nil
		a.state.mu.Unlock()
		a.submitHITLResponse(ctx, pending, true, "")
		return false
	}
	if a.state.IsSuggestVisible && len(a.state.Suggestions) > 0 {
		sel := a.state.Suggestions[a.state.SelectedSuggest]
		exactMatch := strings.EqualFold(a.state.ActivePrefix, sel.Token)
		if a.state.SuggestNavigated || !exactMatch {
			a.state.mu.Unlock()
			a.acceptCurrentSuggestion()
			return false
		}
	}

	prompt := strings.TrimSpace(string(a.state.InputBuffer))
	if prompt == "" {
		a.state.mu.Unlock()
		return false
	}
	a.state.resetInputLocked()
	a.state.mu.Unlock()

	if pending != nil {
		lower := strings.ToLower(prompt)
		if lower == "y" || lower == "yes" {
			a.state.mu.Lock()
			a.state.PendingHITL = nil
			a.state.mu.Unlock()
			a.submitHITLResponse(ctx, pending, true, "")
			return false
		}
		if lower == "n" || lower == "no" {
			a.state.mu.Lock()
			a.state.PendingHITL = nil
			a.state.mu.Unlock()
			a.submitHITLResponse(ctx, pending, false, "")
			return false
		}
	}

	if strings.HasPrefix(prompt, "/") {
		return a.executeSlashCommand(ctx, prompt)
	}

	a.state.mu.Lock()
	pinnedSkill := a.state.ActiveSkill
	if pinnedSkill != "" {
		a.state.ActiveSkill = ""
	}
	a.state.mu.Unlock()

	if pinnedSkill != "" {
		a.state.AppendLog("SKILL", "Using pinned skill: "+pinnedSkill, false)
		a.submitTurn(ctx, skills.FormatDirective(pinnedSkill, prompt))
		return false
	}

	a.submitTurn(ctx, prompt)
	return false
}

// recordHistoryInput stores a menu-executed command in prompt history.
func (a *TUIAdapter) recordHistoryInput(prompt string) {
	prompt = strings.TrimSpace(prompt)
	a.state.mu.Lock()
	if prompt != "" && (len(a.state.History) == 0 || a.state.History[len(a.state.History)-1] != prompt) {
		a.state.History = append(a.state.History, prompt)
		if len(a.state.History) > maxPersistedHistory {
			a.state.History = a.state.History[len(a.state.History)-maxPersistedHistory:]
		}
	}
	a.state.clearInputBufferLocked()
	history := append([]string(nil), a.state.History...)
	a.state.mu.Unlock()
	if err := saveHistory(a.currentSessionID(), history); err != nil {
		a.state.AppendLog("WARN", "Failed to persist history: "+err.Error(), true)
	}
}

func (a *TUIAdapter) updateSuggestions() {
	a.state.mu.Lock()
	if a.state.PendingHITL != nil && a.state.PendingHITL.RequiresSecret {
		a.state.Suggestions = nil
		a.state.IsSuggestVisible = false
		a.state.SuggestNavigated = false
		a.state.mu.Unlock()
		return
	}
	matches, prefix, wordStart := a.engine.Query(a.state.InputBuffer, a.state.CursorPos)
	a.state.Suggestions = matches
	a.state.ActivePrefix = prefix
	a.state.ActiveWordStart = wordStart
	a.state.IsSuggestVisible = len(matches) > 0
	a.state.SuggestNavigated = false
	if a.state.SelectedSuggest >= len(matches) {
		a.state.SelectedSuggest = 0
	}
	a.state.mu.Unlock()
}

func (a *TUIAdapter) acceptCurrentSuggestion() {
	a.state.mu.Lock()
	defer a.state.mu.Unlock()
	if !a.state.IsSuggestVisible || len(a.state.Suggestions) == 0 {
		return
	}
	selected := a.state.Suggestions[a.state.SelectedSuggest]
	start := a.state.ActiveWordStart
	end := a.state.CursorPos

	replacement := []rune(selected.Token + " ")
	newBuf := make([]rune, 0, len(a.state.InputBuffer)+len(replacement))
	newBuf = append(newBuf, a.state.InputBuffer[:start]...)
	newBuf = append(newBuf, replacement...)
	newBuf = append(newBuf, a.state.InputBuffer[end:]...)

	a.state.InputBuffer = newBuf
	a.state.CursorPos = start + len(replacement)
	a.state.IsSuggestVisible = false
	a.state.SuggestNavigated = false
}
