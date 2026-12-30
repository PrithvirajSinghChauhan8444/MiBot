package tui

import (
	"context"
	"fmt"
	"strings"

	"assistant/src/gateway"
	voiceaudio "assistant/src/voice"
)

func (a *TUIAdapter) handleVoiceHotkey(ctx context.Context) {
	a.voiceMu.Lock()
	live := a.voiceLiveOn
	ptt := a.voicePTT
	a.voiceMu.Unlock()

	switch {
	case live:
		a.stopLiveVoice()
	case ptt != nil:
		a.stopPushToTalk(ctx)
	default:
		a.stopVoiceSpeech()
		a.startPushToTalk(ctx)
	}
	a.triggerRedraw()
}

func (a *TUIAdapter) handleVoiceCommand(ctx context.Context, arg string) {
	clean := strings.ToLower(strings.TrimSpace(arg))
	switch {
	case clean == "" || clean == "status":
		a.renderVoiceStatus()
		return
	case clean == "listen" || clean == "ptt" || clean == "dictate":
		a.handleVoiceHotkey(ctx)
		return
	case clean == "stop":
		a.stopVoiceSpeech()
		a.stopPushToTalk(ctx)
		a.stopLiveVoice()
		a.state.AppendMessage(RoleSystem, "Voice capture and playback stopped.")
		return
	case clean == "stt" || clean == "stt status":
		a.renderVoiceStatus()
		return
	case clean == "stt on" || clean == "stt enable":
		a.handleVoiceSTTToggle(ctx, true)
		return
	case clean == "stt off" || clean == "stt disable":
		a.handleVoiceSTTToggle(ctx, false)
		return
	case clean == "stt toggle":
		a.handleVoiceSTTToggle(ctx, !a.isVoiceSTTEnabled())
		return
	case strings.HasPrefix(clean, "stt ") || strings.HasPrefix(clean, "model "):
		model := strings.TrimSpace(clean[strings.Index(clean, " ")+1:])
		a.handleVoiceSTTModel(model)
		return
	case clean == "live" || clean == "live status":
		a.renderVoiceStatus()
		return
	case clean == "live on" || clean == "live enable":
		a.startLiveVoice(ctx)
		return
	case clean == "live off" || clean == "live disable":
		a.stopLiveVoice()
		a.state.AppendMessage(RoleSystem, "Live voice conversation **OFF**.")
		return
	case clean == "live toggle":
		if a.isVoiceLive() {
			a.stopLiveVoice()
			a.state.AppendMessage(RoleSystem, "Live voice conversation **OFF**.")
		} else {
			a.startLiveVoice(ctx)
		}
		return
	}

	action, engine, err := gateway.ParseVoiceCommand(arg)
	if err != nil {
		a.state.AppendMessage(RoleError, err.Error())
		return
	}

	a.turnMu.Lock()
	switch action {
	case "on":
		a.voiceEnabled = true
	case "off":
		a.voiceEnabled = false
	case "toggle":
		a.voiceEnabled = !a.voiceEnabled
	case "engine":
		if a.gw == nil {
			a.turnMu.Unlock()
			a.state.AppendMessage(RoleError, "Gateway not attached.")
			return
		}
		if _, updErr := a.gw.UpdateSpeechConfig(gateway.SpeechConfigUpdate{Engine: &engine}); updErr != nil {
			a.turnMu.Unlock()
			a.state.AppendMessage(RoleError, fmt.Sprintf("Failed to update speech engine: %v", updErr))
			return
		}
		a.voiceEnabled = true
	}
	enabled := a.voiceEnabled
	a.turnMu.Unlock()

	status := "OFF"
	if enabled {
		status = "ON"
	}
	cfgInfo := ""
	if a.gw != nil {
		if cfg, cfgErr := a.gw.GetSpeechConfig(); cfgErr == nil {
			voice := cfg.VoiceKokoro
			if cfg.Engine == "piper" {
				voice = cfg.VoicePiper
			}
			cfgInfo = fmt.Sprintf(" (`%s` · `%s` · %.1fx)", cfg.Engine, voice, cfg.Speed)
		}
	}
	a.state.AppendMessage(RoleSystem, fmt.Sprintf("Auto-speak final responses: **%s**%s", status, cfgInfo))
	a.state.AppendLog("VOICE", fmt.Sprintf("Auto-speak %s%s", status, cfgInfo), false)
}

func (a *TUIAdapter) isVoiceSTTEnabled() bool {
	if a.gw == nil {
		return false
	}
	cfg, err := a.gw.GetSpeechConfig()
	if err != nil {
		return false
	}
	return cfg.STTEnabled
}

func (a *TUIAdapter) handleVoiceSTTToggle(ctx context.Context, enabled bool) {
	if a.gw == nil {
		a.state.AppendMessage(RoleError, "Gateway not attached.")
		return
	}
	updated, err := a.gw.UpdateSpeechConfig(gateway.SpeechConfigUpdate{STTEnabled: &enabled})
	if err != nil {
		a.state.AppendMessage(RoleError, fmt.Sprintf("Failed to update voice input (STT): %v", err))
		return
	}
	if !updated.STTEnabled {
		a.cancelPushToTalk()
		a.stopLiveVoice()
	}
	stateLabel := "OFF"
	if updated.STTEnabled {
		stateLabel = "ON"
	}
	a.state.AppendMessage(RoleSystem, fmt.Sprintf("Voice input (STT): **%s**%s", stateLabel, func() string {
		if updated.STTEnabled {
			return " — microphone/live listening enabled."
		}
		return " — microphone/live listening disabled."
	}()))
	a.state.AppendLog("VOICE", "STT "+stateLabel, false)
	_ = ctx
}

func (a *TUIAdapter) handleVoiceSTTModel(model string) {
	if a.gw == nil {
		a.state.AppendMessage(RoleError, "Gateway not attached.")
		return
	}
	updated, err := a.gw.UpdateSpeechConfig(gateway.SpeechConfigUpdate{STTModel: &model})
	if err != nil {
		a.state.AppendMessage(RoleError, fmt.Sprintf("Failed to update STT model: %v", err))
		return
	}
	a.state.AppendMessage(RoleSystem, fmt.Sprintf("Local STT model set to **`%s`** (enabled: %t).", updated.STTModel, updated.STTEnabled))
	a.state.AppendLog("VOICE", "STT model -> "+updated.STTModel, false)
}

func (a *TUIAdapter) renderVoiceStatus() {
	a.turnMu.Lock()
	autoSpeak := a.voiceEnabled
	a.turnMu.Unlock()
	live := a.isVoiceLive()
	recorderReady := "ready"
	if _, err := voiceaudio.NewSystemRecorder(voiceaudio.DefaultSampleRate); err != nil {
		recorderReady = "unavailable (" + err.Error() + ")"
	}

	cfgLine := "unavailable"
	if a.gw != nil {
		if cfg, err := a.gw.GetSpeechConfig(); err == nil {
			voice := cfg.VoiceKokoro
			if cfg.Engine == "piper" {
				voice = cfg.VoicePiper
			}
			cfgLine = fmt.Sprintf("TTS `%s` · `%s` · %.1fx · STT `%s` (%t) · Live %s `%s`/`%s` (%t)",
				cfg.Engine, voice, cfg.Speed, cfg.STTModel, cfg.STTEnabled,
				cfg.LiveProvider, cfg.LiveModel, cfg.LiveVoice, cfg.LiveEnabled)
		}
	}
	status := fmt.Sprintf("**Voice**\n- %s\n- Auto-speak: **%t**\n- Live conversation: **%t**\n- Microphone: %s",
		cfgLine, autoSpeak, live, recorderReady)
	a.state.AppendMessage(RoleSystem, status)
}

func (a *TUIAdapter) setVoiceStatus(status string) {
	a.state.mu.Lock()
	a.state.VoiceStatus = status
	a.state.mu.Unlock()
	a.triggerRedraw()
}

func (a *TUIAdapter) resetVoiceStatus() {
	status := ""
	if a.isVoiceLive() {
		status = "Live"
	}
	a.setVoiceStatus(status)
}

func (a *TUIAdapter) isVoiceLive() bool {
	a.voiceMu.Lock()
	defer a.voiceMu.Unlock()
	return a.voiceLiveOn
}
