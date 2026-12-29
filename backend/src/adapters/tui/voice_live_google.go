package tui

import (
	"context"
	"strings"
	"sync"
	"time"

	"assistant/src/gateway"
	voiceaudio "assistant/src/voice"
	voicelive "assistant/src/voice/live"
)

type tuiLiveTranscriptBuffer struct {
	mu     sync.Mutex
	role   string
	buffer strings.Builder
}

func (b *tuiLiveTranscriptBuffer) append(text string, finished bool) string {
	b.mu.Lock()
	defer b.mu.Unlock()
	if text != "" {
		b.buffer.WriteString(text)
	}
	if !finished {
		return ""
	}
	value := strings.TrimSpace(b.buffer.String())
	b.buffer.Reset()
	return value
}

func (b *tuiLiveTranscriptBuffer) flush() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	value := strings.TrimSpace(b.buffer.String())
	b.buffer.Reset()
	return value
}

func (a *TUIAdapter) runGoogleLiveVoiceLoop(ctx context.Context, gen uint64, cfg gateway.SpeechConfig, apiKey string) {
	defer a.finishLiveLoop(gen)

	player, err := voiceaudio.NewSystemStreamPlayer(voicelive.OutputSampleRate)
	if err != nil {
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		a.state.AppendMessage(RoleError, "Live voice playback unavailable: "+err.Error())
		return
	}
	defer player.Close()

	sessionID := a.currentSessionID()
	flushTranscript := func(role string, text string) {
		text = strings.TrimSpace(text)
		if text == "" {
			return
		}
		if role == "user" {
			a.state.AppendMessage(RoleUser, text)
			a.state.AppendLog("VOICE", "You: "+text, false)
			return
		}
		a.state.AppendMessage(RoleAssistant, text)
		a.state.AppendLog("VOICE", "Assistant: "+text, false)
	}

	var playbackMu sync.Mutex
	assistantActive := false
	lastAudioAt := time.Time{}
	inputBuffer := &tuiLiveTranscriptBuffer{role: "user"}
	outputBuffer := &tuiLiveTranscriptBuffer{role: "assistant"}

	liveSession, err := voicelive.Connect(ctx, voicelive.Config{
		APIKey:    apiKey,
		Model:     cfg.LiveModel,
		Voice:     cfg.LiveVoice,
		SessionID: sessionID,
		Callbacks: voicelive.Callbacks{
			OnAudio: func(pcm []byte, _ int) {
				playbackMu.Lock()
				assistantActive = true
				lastAudioAt = time.Now()
				playbackMu.Unlock()
				a.setVoiceStatus("Speaking")
				if writeErr := player.WritePCM(pcm); writeErr != nil {
					a.state.AppendLog("VOICE-ERR", writeErr.Error(), true)
				}
			},
			OnInterrupted: func() {
				playbackMu.Lock()
				assistantActive = false
				playbackMu.Unlock()
				player.Stop()
				a.setVoiceStatus("Live")
				a.state.AppendLog("VOICE", "Interrupted (barge-in)", false)
			},
			OnInputTranscript: func(text string, finished bool) {
				if transcript := inputBuffer.append(text, finished); transcript != "" {
					flushTranscript("user", transcript)
				}
			},
			OnOutputTranscript: func(text string, finished bool) {
				if transcript := outputBuffer.append(text, finished); transcript != "" {
					flushTranscript("assistant", transcript)
				}
			},
			OnTurnComplete: func() {
				if transcript := outputBuffer.flush(); transcript != "" {
					flushTranscript("assistant", transcript)
				}
				if transcript := inputBuffer.flush(); transcript != "" {
					flushTranscript("user", transcript)
				}
				playbackMu.Lock()
				assistantActive = false
				playbackMu.Unlock()
				a.setVoiceStatus("Live")
			},
			OnStatus: func(status string) {
				switch status {
				case "working":
					a.setVoiceStatus("Working")
				case "ready":
					a.setVoiceStatus("Live")
				case "session_closing_soon":
					a.state.AppendLog("VOICE", "Live session closing soon; restart /voice live if needed", false)
				}
			},
			OnError: func(err error) {
				if ctx.Err() == nil {
					a.state.AppendLog("VOICE-ERR", err.Error(), true)
					a.state.AppendMessage(RoleError, "Live voice error: "+err.Error())
				}
			},
			RunAssistantTask: func(taskCtx context.Context, prompt string) (string, error) {
				a.state.AppendLog("VOICE", "Delegating to assistant: "+prompt, false)
				a.setVoiceStatus("Working")
				return a.gw.RunAssistantTaskText(taskCtx, sessionID, prompt, gateway.ClientTypeCLI)
			},
		},
	})
	if err != nil {
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		a.state.AppendMessage(RoleError, "Failed to start Gemini Live voice: "+err.Error())
		return
	}
	defer liveSession.Close()

	recorder, err := voiceaudio.NewSystemRecorder(voiceaudio.DefaultSampleRate)
	if err != nil {
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		return
	}
	streamCtx, cancelStream := context.WithCancel(ctx)
	defer cancelStream()
	reader, wait, err := recorder.Stream(streamCtx)
	if err != nil {
		a.state.AppendLog("VOICE-ERR", err.Error(), true)
		return
	}
	defer wait()

	go func() {
		waitErr := liveSession.Wait()
		if waitErr != nil && ctx.Err() == nil {
			a.state.AppendLog("VOICE-ERR", waitErr.Error(), true)
		}
		cancelStream()
	}()

	buf := make([]byte, 1280) // 40ms @ 16kHz mono s16le
	for {
		n, readErr := reader.Read(buf)
		if n > 0 {
			playbackMu.Lock()
			speaking := assistantActive
			last := lastAudioAt
			playbackMu.Unlock()
			if !speaking && time.Since(last) > 300*time.Millisecond {
				chunk := make([]byte, n)
				copy(chunk, buf[:n])
				if sendErr := liveSession.SendAudio(ctx, chunk); sendErr != nil {
					if ctx.Err() == nil {
						a.state.AppendLog("VOICE-ERR", sendErr.Error(), true)
					}
					return
				}
			}
		}
		if readErr != nil {
			return
		}
	}
}
