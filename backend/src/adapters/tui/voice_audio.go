package tui

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"

	"assistant/src/gateway"
	voiceaudio "assistant/src/voice"
)

const minVoiceCaptureBytes = 3200 // 100ms of 16 kHz mono s16le

func (a *TUIAdapter) startPushToTalk(ctx context.Context) {
	if a.gw == nil {
		a.state.AppendMessage(RoleError, "Gateway not attached.")
		return
	}
	if err := a.ensureSTTReady(); err != nil {
		a.state.AppendMessage(RoleError, err.Error())
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		return
	}
	a.voiceMu.Lock()
	if a.voicePTT != nil || a.voiceLiveOn {
		a.voiceMu.Unlock()
		return
	}
	a.voiceMu.Unlock()

	recorder, err := voiceaudio.NewSystemRecorder(voiceaudio.DefaultSampleRate)
	if err != nil {
		a.state.AppendMessage(RoleError, fmt.Sprintf("Voice capture unavailable: %v", err))
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		return
	}

	captureCtx, cancel := context.WithCancel(ctx)
	resultCh := make(chan tuiVoiceCaptureResult, 1)
	go func() {
		pcm, recErr := recorder.RecordRaw(captureCtx)
		resultCh <- tuiVoiceCaptureResult{pcm: pcm, err: recErr}
	}()

	session := &tuiVoicePTTSession{
		cancel:     cancel,
		result:     resultCh,
		sampleRate: recorder.SampleRate(),
	}
	a.voiceMu.Lock()
	a.voicePTT = session
	a.voiceMu.Unlock()

	a.setVoiceStatus("Listening")
	a.state.AppendLog("VOICE", "Listening — press Ctrl+Space or run /voice listen to stop", false)
}

func (a *TUIAdapter) cancelPushToTalk() {
	a.voiceMu.Lock()
	session := a.voicePTT
	a.voicePTT = nil
	a.voiceMu.Unlock()
	if session != nil {
		session.cancel()
	}
	a.resetVoiceStatus()
}

func (a *TUIAdapter) stopPushToTalk(ctx context.Context) {
	a.voiceMu.Lock()
	session := a.voicePTT
	a.voicePTT = nil
	a.voiceMu.Unlock()
	if session == nil {
		return
	}
	session.cancel()
	a.setVoiceStatus("Transcribing")
	go a.finishPushToTalk(ctx, session)
}

func (a *TUIAdapter) finishPushToTalk(ctx context.Context, session *tuiVoicePTTSession) {
	res := <-session.result
	if res.err != nil {
		a.state.AppendLog("VOICE-ERR", res.err.Error(), true)
		a.resetVoiceStatus()
		return
	}
	if len(res.pcm) < minVoiceCaptureBytes {
		a.state.AppendLog("VOICE", "No speech detected.", false)
		a.resetVoiceStatus()
		return
	}

	transcript, err := a.transcribePCM(ctx, res.pcm, session.sampleRate)
	if err != nil {
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		a.resetVoiceStatus()
		return
	}
	if transcript == "" {
		a.state.AppendLog("VOICE", "Transcription was empty.", false)
		a.resetVoiceStatus()
		return
	}

	a.state.AppendLog("VOICE", "Heard: "+transcript, false)
	if done := a.handleVoiceTranscript(ctx, transcript); done != nil {
		<-done
	}
	a.resetVoiceStatus()
}

func (a *TUIAdapter) ensureSTTReady() error {
	if a.gw == nil {
		return errors.New("gateway not attached")
	}
	cfg, err := a.gw.GetSpeechConfig()
	if err != nil {
		return fmt.Errorf("failed to load speech config: %w", err)
	}
	if !cfg.STTEnabled {
		return errors.New("speech-to-text is disabled in config/speech.json (enable stt_enabled)")
	}
	return nil
}

func (a *TUIAdapter) transcribePCM(ctx context.Context, pcm []byte, sampleRate int) (string, error) {
	if a.gw == nil {
		return "", errors.New("gateway not attached")
	}
	if sampleRate <= 0 {
		sampleRate = voiceaudio.DefaultSampleRate
	}
	wavPath, cleanup, err := writeTempWAV(pcm, sampleRate)
	if err != nil {
		return "", err
	}
	defer cleanup()

	transcribeCtx, cancel := context.WithTimeout(ctx, 120*time.Second)
	defer cancel()
	result, err := a.gw.TranscribeAudioFile(transcribeCtx, wavPath, "")
	if err != nil {
		return "", fmt.Errorf("transcription failed: %w", err)
	}
	return result.Text, nil
}

func writeTempWAV(pcm []byte, sampleRate int) (string, func(), error) {
	tmpFile, err := os.CreateTemp("", "me2_tui_voice_*.wav")
	if err != nil {
		return "", func() {}, fmt.Errorf("failed to allocate temp audio file: %w", err)
	}
	path := tmpFile.Name()
	cleanup := func() { _ = os.Remove(path) }
	wav := voiceaudio.EncodeWAVPCM16(pcm, sampleRate)
	if _, err := tmpFile.Write(wav); err != nil {
		_ = tmpFile.Close()
		cleanup()
		return "", func() {}, fmt.Errorf("failed to write temp WAV: %w", err)
	}
	if err := tmpFile.Close(); err != nil {
		cleanup()
		return "", func() {}, fmt.Errorf("failed to close temp WAV: %w", err)
	}
	return path, cleanup, nil
}

func (a *TUIAdapter) speakFinalResponse(ctx context.Context, userPrompt, text string) {
	if a.gw == nil || text == "" {
		return
	}
	speechCtx, cancel := context.WithCancel(ctx)
	a.speechMu.Lock()
	if a.speechCancel != nil {
		a.speechCancel()
	}
	a.speechGen++
	gen := a.speechGen
	a.speechCancel = cancel
	a.speechMu.Unlock()

	defer func() {
		cancel()
		a.speechMu.Lock()
		if a.speechGen == gen {
			a.speechCancel = nil
		}
		a.speechMu.Unlock()
		a.resetVoiceStatus()
	}()

	a.setVoiceStatus("Speaking")
	wavPath, cleanup, err := allocateTempWAVPath()
	if err != nil {
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		return
	}
	defer cleanup()

	noPlay := false
	meta, err := a.gw.SpeakText(speechCtx, text, gateway.SpeechPlayOptions{
		OutputPath: wavPath,
		Play:       &noPlay,
		Summarize:  true,
		UserPrompt: userPrompt,
		Channel:    "tui",
	})
	if err != nil {
		if speechCtx.Err() == nil {
			a.state.AppendLog("VOICE-ERR", err.Error(), true)
		}
		return
	}

	player, err := voiceaudio.NewSystemPlayer()
	if err != nil {
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		return
	}
	if err := player.PlayFile(speechCtx, wavPath); err != nil {
		if speechCtx.Err() == nil {
			a.state.AppendLog("VOICE-ERR", err.Error(), true)
		}
		return
	}
	a.state.AppendLog("VOICE", fmt.Sprintf("Spoke via %s (%s, %.1fs)", meta.Engine, meta.Voice, meta.DurationSeconds), false)
}

func allocateTempWAVPath() (string, func(), error) {
	tmpFile, err := os.CreateTemp("", "me2_tui_tts_*.wav")
	if err != nil {
		return "", func() {}, fmt.Errorf("failed to allocate TTS temp file: %w", err)
	}
	path := tmpFile.Name()
	_ = tmpFile.Close()
	cleanup := func() { _ = os.Remove(path) }
	return path, cleanup, nil
}

func (a *TUIAdapter) stopVoiceSpeech() bool {
	a.speechMu.Lock()
	cancel := a.speechCancel
	had := cancel != nil
	a.speechCancel = nil
	a.speechGen++
	a.speechMu.Unlock()
	if cancel != nil {
		cancel()
		a.state.AppendLog("VOICE", "Playback stopped (barge-in)", false)
		a.triggerRedraw()
	}
	return had
}

// ShutdownVoice stops active voice capture, live mode, and playback when leaving the TUI.
func (a *TUIAdapter) ShutdownVoice() {
	a.voiceMu.Lock()
	a.voiceLiveOn = false
	liveCancel := a.voiceLiveCancel
	a.voiceLiveCancel = nil
	ptt := a.voicePTT
	a.voicePTT = nil
	a.voiceMu.Unlock()

	if liveCancel != nil {
		liveCancel()
	}
	if ptt != nil {
		ptt.cancel()
	}
	a.stopVoiceSpeech()
}
