package tui

import (
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	voiceaudio "assistant/src/voice"
)

func (a *TUIAdapter) startLiveVoice(ctx context.Context) {
	if a.gw == nil {
		a.state.AppendMessage(RoleError, "Gateway not attached.")
		return
	}
	if _, err := voiceaudio.NewSystemRecorder(voiceaudio.DefaultSampleRate); err != nil {
		a.state.AppendMessage(RoleError, fmt.Sprintf("Voice capture unavailable: %v", err))
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		return
	}

	a.voiceMu.Lock()
	if a.voiceLiveOn {
		a.voiceMu.Unlock()
		a.state.AppendMessage(RoleSystem, "Live voice conversation is already ON.")
		return
	}
	liveCtx, cancel := context.WithCancel(ctx)
	a.voiceLiveOn = true
	a.voiceLiveGen++
	gen := a.voiceLiveGen
	a.voiceLiveCancel = cancel
	a.voicePending = nil
	ptt := a.voicePTT
	a.voicePTT = nil
	a.voiceMu.Unlock()

	if ptt != nil {
		ptt.cancel()
	}
	a.turnMu.Lock()
	a.voiceEnabled = true
	a.turnMu.Unlock()

	a.setVoiceStatus("Live")
	a.state.AppendMessage(RoleSystem, "Live voice conversation **ON**. Speak naturally. `Ctrl+Space` or `/voice live off` stops.")
	a.state.AppendLog("VOICE", "Live voice loop started", false)
	go a.dispatchLiveVoiceLoop(liveCtx, gen)
}

func (a *TUIAdapter) dispatchLiveVoiceLoop(ctx context.Context, gen uint64) {
	cfg, err := a.gw.GetSpeechConfig()
	if err != nil {
		a.state.AppendLog("VOICE-ERR", "Failed to load speech config: "+err.Error(), true)
		a.finishLiveLoop(gen)
		return
	}
	if !cfg.STTEnabled {
		a.state.AppendLog("VOICE-ERR", "Voice input (STT) is turned off", true)
		a.state.AppendMessage(RoleError, "Live voice unavailable: voice input (STT) is off. Run `/voice stt on` to enable.")
		a.finishLiveLoop(gen)
		return
	}
	useGoogleLive := cfg.LiveEnabled && cfg.LiveProvider != "local"
	apiKey := a.gw.ResolveGenAIAPIKey()
	if useGoogleLive && apiKey != "" {
		a.state.AppendLog("VOICE", fmt.Sprintf("Using Gemini Live audio-to-audio (%s · %s)", cfg.LiveModel, cfg.LiveVoice), false)
		a.runGoogleLiveVoiceLoop(ctx, gen, cfg, apiKey)
		return
	}
	if useGoogleLive && apiKey == "" {
		a.state.AppendLog("VOICE", "GEMINI_API_KEY missing; falling back to local live loop", false)
	}
	if err := a.ensureSTTReady(); err != nil {
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		a.state.AppendMessage(RoleError, "Live voice unavailable: "+err.Error())
		a.finishLiveLoop(gen)
		return
	}
	a.turnMu.Lock()
	a.voiceEnabled = true
	a.turnMu.Unlock()
	a.runLocalLiveVoiceLoop(ctx, gen)
}

func (a *TUIAdapter) finishLiveLoop(gen uint64) {
	a.voiceMu.Lock()
	if a.voiceLiveGen == gen {
		if a.voiceLiveOn {
			a.voiceLiveOn = false
			a.voiceLiveGen++
		}
		a.voiceLiveCancel = nil
	}
	a.voiceMu.Unlock()
	a.resetVoiceStatus()
}

func (a *TUIAdapter) stopLiveVoice() {
	a.voiceMu.Lock()
	wasOn := a.voiceLiveOn
	cancel := a.voiceLiveCancel
	a.voiceLiveOn = false
	a.voiceLiveGen++
	a.voiceLiveCancel = nil
	a.voicePending = nil
	a.voiceMu.Unlock()

	if cancel != nil {
		cancel()
	}
	a.stopVoiceSpeech()
	a.setVoiceStatus("")
	if wasOn {
		a.state.AppendLog("VOICE", "Live voice loop stopped", false)
	}
}

func (a *TUIAdapter) runLocalLiveVoiceLoop(ctx context.Context, gen uint64) {
	defer a.finishLiveLoop(gen)

	recorder, err := voiceaudio.NewSystemRecorder(voiceaudio.DefaultSampleRate)
	if err != nil {
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		return
	}
	vadCfg := voiceaudio.DefaultVADConfig()
	for {
		if ctx.Err() != nil || !a.isVoiceLive() {
			return
		}
		a.setVoiceStatus("Listening")
		pcm, recErr := recorder.RecordUtterance(ctx, vadCfg)
		if recErr != nil {
			if ctx.Err() != nil || errors.Is(recErr, context.Canceled) {
				return
			}
			if errors.Is(recErr, io.EOF) {
				continue
			}
			a.state.AppendLog("VOICE-ERR", "Live capture failed: "+recErr.Error(), true)
			return
		}
		if len(pcm) < minVoiceCaptureBytes {
			continue
		}
		if ctx.Err() != nil || !a.isVoiceLive() {
			return
		}
		a.setVoiceStatus("Transcribing")
		transcript, err := a.transcribePCM(ctx, pcm, recorder.SampleRate())
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			a.state.AppendLog("VOICE-ERR", err.Error(), true)
			continue
		}
		if transcript == "" {
			a.state.AppendLog("VOICE", "Transcription was empty.", false)
			continue
		}
		a.state.AppendLog("VOICE", "Heard: "+transcript, false)
		if done := a.handleVoiceTranscript(ctx, transcript); done != nil {
			select {
			case <-done:
			case <-ctx.Done():
				return
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(120 * time.Millisecond):
		}
	}
}

func (a *TUIAdapter) handleVoiceTranscript(ctx context.Context, transcript string) <-chan struct{} {
	clean := strings.ToLower(strings.TrimSpace(transcript))
	if clean == "" {
		return nil
	}

	a.voiceMu.Lock()
	pending := a.voicePending
	if pending != nil {
		a.voicePending = nil
	}
	a.voiceMu.Unlock()
	if pending != nil {
		if containsAnyPhrase(clean, "cancel", "stop", "abort", "don't") {
			a.cancelActiveTurnFromVoice()
			a.state.AppendMessage(RoleSystem, "Active task cancelled by voice.")
			return nil
		}
		if containsAnyPhrase(clean, "queue", "keep", "wait", "continue", "yes", "ok", "okay", "proceed") {
			a.state.AppendLog("VOICE", "Queueing confirmed follow-up request", false)
			return a.startTurn(ctx, pending.transcript, "", true)
		}
		// User changed their mind; treat the latest utterance as a fresh request.
	}

	a.state.mu.Lock()
	pendingHITL := a.state.PendingHITL
	a.state.mu.Unlock()

	if pendingHITL != nil {
		decision := voiceaudio.ClassifyFollowUp(a.currentActivePrompt(), transcript, true)
		if decision.Kind == voiceaudio.FollowUpClarification {
			approved := isVoiceApproval(clean)
			a.state.mu.Lock()
			a.state.PendingHITL = nil
			a.state.mu.Unlock()
			a.submitHITLResponse(ctx, pendingHITL, approved, "")
			a.state.AppendLog("VOICE", fmt.Sprintf("Submitted %s response by voice", approvalVerb(approved)), false)
			return nil
		}
	}

	sessionID := a.currentSessionID()
	busy := a.gw != nil && a.gw.IsSessionBusy(sessionID)
	if !busy {
		return a.startTurn(ctx, transcript, "", false)
	}

	decision := voiceaudio.ClassifyFollowUp(a.currentActivePrompt(), transcript, pendingHITL != nil)
	switch decision.Kind {
	case voiceaudio.FollowUpStatus:
		a.appendVoiceProgress(ctx)
		return nil
	case voiceaudio.FollowUpContradictory:
		a.voiceMu.Lock()
		a.voicePending = &tuiVoicePendingFollowUp{
			transcript:   transcript,
			activePrompt: a.currentActivePromptLocked(),
		}
		a.voiceMu.Unlock()
		a.state.AppendMessage(RoleSystem, "A task is still running. Say **cancel** to stop it, or **queue** to run your new request next.")
		a.state.AppendLog("VOICE", "Confirmation requested before cancelling active task", false)
		return nil
	default:
		a.state.AppendLog("VOICE", "Queued voice request behind active turn", false)
		return a.startTurn(ctx, transcript, "", true)
	}
}

func (a *TUIAdapter) currentActivePrompt() string {
	a.turnMu.Lock()
	defer a.turnMu.Unlock()
	return a.activePrompt
}

func (a *TUIAdapter) currentActivePromptLocked() string {
	a.turnMu.Lock()
	defer a.turnMu.Unlock()
	return a.activePrompt
}

func (a *TUIAdapter) appendVoiceProgress(ctx context.Context) {
	sessionID := a.currentSessionID()
	status := "Still working"
	if a.gw != nil {
		if snap, err := a.gw.GetSnapshot(sessionID); err == nil && snap != nil {
			parts := []string{}
			if snap.Phase != "" {
				parts = append(parts, "phase "+string(snap.Phase))
			}
			if snap.ActiveAgent != "" {
				parts = append(parts, "agent "+snap.ActiveAgent)
			}
			if snap.ActiveAction != nil && snap.ActiveAction.Name != "" {
				parts = append(parts, "running "+snap.ActiveAction.Name)
			}
			if len(parts) > 0 {
				status = strings.Join(parts, " · ")
			}
		}
	}
	msg := "Progress: " + status
	a.state.AppendMessage(RoleSystem, msg)
	a.state.AppendLog("VOICE", msg, false)
	_ = ctx
}

func (a *TUIAdapter) cancelActiveTurnFromVoice() {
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

func containsAnyPhrase(clean string, phrases ...string) bool {
	for _, phrase := range phrases {
		if clean == phrase || strings.HasPrefix(clean, phrase+" ") || strings.Contains(" "+clean+" ", " "+phrase+" ") {
			return true
		}
	}
	return false
}

func isVoiceApproval(clean string) bool {
	fields := strings.Fields(clean)
	if len(fields) == 0 {
		return false
	}
	first := strings.Trim(fields[0], ".,!?;:")
	switch first {
	case "yes", "yeah", "yep", "y", "approve", "approved", "allow", "ok", "okay", "confirm", "confirmed", "do", "go":
		return true
	default:
		return false
	}
}

func approvalVerb(approved bool) string {
	if approved {
		return "approval"
	}
	return "denial"
}
