// Package live wraps the Google GenAI Live API for audio-to-audio conversations.
package live

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"

	genai "google.golang.org/genai"
)

const (
	// DefaultModel is the free-tier-friendly native audio model for live conversation.
	DefaultModel = "gemini-2.5-flash-native-audio-preview-12-2025"
	// DefaultVoice is the prebuilt voice used for live audio output.
	DefaultVoice = "Puck"
	// AssistantTaskTool is the function declaration exposed to the live model.
	AssistantTaskTool = "run_assistant_task"
	// InputMIMEType is the PCM format expected by the Live API for microphone chunks.
	InputMIMEType = "audio/pcm;rate=16000"
	// OutputSampleRate is the PCM sample rate returned by native audio models.
	OutputSampleRate = 24000
)

// DefaultInstruction instructs the live model when to answer directly vs delegate to Me2.
const DefaultInstruction = `You are Me2, a warm, concise personal assistant speaking live by voice.
- Speak only in response to clear user speech. Ignore background noise, side conversations, and your own voice; never respond proactively.
- Default to short, natural spoken replies (1-3 sentences) unless the user asks for detail.
- For casual conversation, quick explanations, or clarifications you may answer directly.
- ALWAYS call run_assistant_task for requests that need the user's computer, files, apps, browser, messages, calendar, tasks, memory, current live data, or any multi-step action, or when you are not sure you can answer accurately. Pass a complete standalone request and resolve pronouns using the conversation context.
- Never claim an action was completed unless run_assistant_task returned success. If it fails, briefly explain the failure.
- Do not read out markdown, URLs, raw lists, or long code; summarize them naturally for speech.`

// Callbacks receives live session events. Callbacks may be invoked from background goroutines.
type Callbacks struct {
	OnAudio            func(pcm []byte, sampleRate int)
	OnInputTranscript  func(text string, finished bool)
	OnOutputTranscript func(text string, finished bool)
	OnInterrupted      func()
	OnTurnComplete     func()
	OnStatus           func(status string)
	OnError            func(err error)
	RunAssistantTask   func(ctx context.Context, prompt string) (string, error)
}

// Config configures a single Gemini Live audio-to-audio session.
type Config struct {
	APIKey            string
	Model             string
	Voice             string
	APIVersion        string
	Instruction       string
	SessionID         string
	Callbacks         Callbacks
	ActivitySilenceMs int32
}

// Session is an active audio-to-audio Gemini Live connection.
type Session struct {
	session *genai.Session
	cancel  context.CancelFunc
	closed  atomic.Bool
	sendMu  sync.Mutex
	done    chan struct{}

	errMu  sync.Mutex
	runErr error
}

// Connect opens a Gemini Live websocket session and starts its receive loop.
func Connect(ctx context.Context, cfg Config) (*Session, error) {
	apiKey := strings.TrimSpace(cfg.APIKey)
	if apiKey == "" {
		return nil, errors.New("GEMINI_API_KEY is not configured for live voice")
	}
	model := strings.TrimSpace(cfg.Model)
	if model == "" {
		model = DefaultModel
	}
	voice := strings.TrimSpace(cfg.Voice)
	if voice == "" {
		voice = DefaultVoice
	}
	apiVersion := strings.TrimSpace(cfg.APIVersion)
	if apiVersion == "" {
		apiVersion = "v1beta"
	}
	instruction := strings.TrimSpace(cfg.Instruction)
	if instruction == "" {
		instruction = DefaultInstruction
	}
	silenceMs := cfg.ActivitySilenceMs
	if silenceMs <= 0 {
		silenceMs = 500
	}
	prefixMs := int32(150)
	proactiveAudio := false

	client, err := genai.NewClient(ctx, &genai.ClientConfig{
		APIKey:  apiKey,
		Backend: genai.BackendGeminiAPI,
		HTTPOptions: genai.HTTPOptions{
			APIVersion: apiVersion,
		},
	})
	if err != nil {
		return nil, fmt.Errorf("failed to initialize GenAI client: %w", err)
	}

	liveConfig := &genai.LiveConnectConfig{
		ResponseModalities: []genai.Modality{genai.ModalityAudio},
		SystemInstruction: &genai.Content{
			Parts: []*genai.Part{{Text: instruction}},
		},
		SpeechConfig: &genai.SpeechConfig{
			VoiceConfig: &genai.VoiceConfig{
				PrebuiltVoiceConfig: &genai.PrebuiltVoiceConfig{VoiceName: voice},
			},
		},
		InputAudioTranscription:  &genai.AudioTranscriptionConfig{},
		OutputAudioTranscription: &genai.AudioTranscriptionConfig{},
		RealtimeInputConfig: &genai.RealtimeInputConfig{
			AutomaticActivityDetection: &genai.AutomaticActivityDetection{
				StartOfSpeechSensitivity: genai.StartSensitivityLow,
				EndOfSpeechSensitivity:   genai.EndSensitivityHigh,
				PrefixPaddingMs:          &prefixMs,
				SilenceDurationMs:        &silenceMs,
			},
			ActivityHandling: genai.ActivityHandlingStartOfActivityInterrupts,
		},
		Proactivity: &genai.ProactivityConfig{
			ProactiveAudio: &proactiveAudio,
		},
		ContextWindowCompression: &genai.ContextWindowCompressionConfig{
			SlidingWindow: &genai.SlidingWindow{},
		},
		Tools: []*genai.Tool{
			{
				FunctionDeclarations: []*genai.FunctionDeclaration{
					{
						Name:        AssistantTaskTool,
						Description: "Delegate an actionable, personal-data, tool-using, or multi-step request to the main Me2 assistant orchestrator and return its final result.",
						Parameters: &genai.Schema{
							Type: genai.TypeObject,
							Properties: map[string]*genai.Schema{
								"request": {
									Type:        genai.TypeString,
									Description: "A complete standalone request for the assistant, resolving pronouns from the conversation.",
								},
							},
							Required: []string{"request"},
						},
						Behavior: genai.BehaviorBlocking,
					},
				},
			},
		},
	}

	runCtx, cancel := context.WithCancel(ctx)
	genaiSession, err := client.Live.Connect(runCtx, model, liveConfig)
	if err != nil {
		cancel()
		return nil, fmt.Errorf("failed to connect Gemini Live model %q: %w", model, err)
	}

	s := &Session{
		session: genaiSession,
		cancel:  cancel,
		done:    make(chan struct{}),
	}
	go s.receiveLoop(runCtx, cfg)
	if cfg.Callbacks.OnStatus != nil {
		cfg.Callbacks.OnStatus("ready")
	}
	return s, nil
}

// SendAudio streams a 16 kHz mono 16-bit PCM chunk to the live model.
func (s *Session) SendAudio(ctx context.Context, pcm []byte) error {
	if s == nil || s.closed.Load() {
		return errors.New("live session is closed")
	}
	if ctx != nil && ctx.Err() != nil {
		return ctx.Err()
	}
	if len(pcm) == 0 {
		return nil
	}
	s.sendMu.Lock()
	defer s.sendMu.Unlock()
	if s.closed.Load() {
		return errors.New("live session is closed")
	}
	return s.session.SendRealtimeInput(genai.LiveRealtimeInput{
		Audio: &genai.Blob{Data: pcm, MIMEType: InputMIMEType},
	})
}

// SendText sends a text message through the live realtime input channel.
func (s *Session) SendText(ctx context.Context, text string) error {
	if s == nil || s.closed.Load() {
		return errors.New("live session is closed")
	}
	if ctx != nil && ctx.Err() != nil {
		return ctx.Err()
	}
	s.sendMu.Lock()
	defer s.sendMu.Unlock()
	if s.closed.Load() {
		return errors.New("live session is closed")
	}
	return s.session.SendRealtimeInput(genai.LiveRealtimeInput{Text: text})
}

// SendAudioStreamEnd marks the end of the current microphone stream.
func (s *Session) SendAudioStreamEnd(ctx context.Context) error {
	if s == nil || s.closed.Load() {
		return errors.New("live session is closed")
	}
	if ctx != nil && ctx.Err() != nil {
		return ctx.Err()
	}
	s.sendMu.Lock()
	defer s.sendMu.Unlock()
	if s.closed.Load() {
		return errors.New("live session is closed")
	}
	return s.session.SendRealtimeInput(genai.LiveRealtimeInput{AudioStreamEnd: true})
}

// Close closes the live session and stops its receive loop.
func (s *Session) Close() error {
	if s == nil || s.closed.Swap(true) {
		return nil
	}
	if s.cancel != nil {
		s.cancel()
	}
	var err error
	if s.session != nil {
		err = s.session.Close()
	}
	return err
}

// Wait blocks until the receive loop ends and returns its terminal error.
func (s *Session) Wait() error {
	if s == nil {
		return nil
	}
	<-s.done
	s.errMu.Lock()
	defer s.errMu.Unlock()
	return s.runErr
}

func (s *Session) receiveLoop(ctx context.Context, cfg Config) {
	defer close(s.done)
	for {
		msg, err := s.session.Receive()
		if err != nil {
			if !s.closed.Load() {
				wrapped := fmt.Errorf("live receive failed: %w", err)
				s.errMu.Lock()
				s.runErr = wrapped
				s.errMu.Unlock()
				if cfg.Callbacks.OnError != nil {
					cfg.Callbacks.OnError(wrapped)
				}
			}
			return
		}
		s.handleMessage(ctx, cfg, msg)
	}
}

func (s *Session) handleMessage(ctx context.Context, cfg Config, msg *genai.LiveServerMessage) {
	if msg == nil {
		return
	}
	if msg.ServerContent != nil {
		sc := msg.ServerContent
		if sc.Interrupted && cfg.Callbacks.OnInterrupted != nil {
			cfg.Callbacks.OnInterrupted()
		}
		if sc.InputTranscription != nil && cfg.Callbacks.OnInputTranscript != nil {
			cfg.Callbacks.OnInputTranscript(sc.InputTranscription.Text, sc.InputTranscription.Finished)
		}
		if sc.OutputTranscription != nil && cfg.Callbacks.OnOutputTranscript != nil {
			cfg.Callbacks.OnOutputTranscript(sc.OutputTranscription.Text, sc.OutputTranscription.Finished)
		}
		if sc.ModelTurn != nil {
			for _, part := range sc.ModelTurn.Parts {
				if part == nil || part.InlineData == nil {
					continue
				}
				mime := strings.ToLower(part.InlineData.MIMEType)
				if !strings.HasPrefix(mime, "audio/") || len(part.InlineData.Data) == 0 {
					continue
				}
				if cfg.Callbacks.OnAudio != nil {
					rate := parseAudioRate(mime, OutputSampleRate)
					cfg.Callbacks.OnAudio(part.InlineData.Data, rate)
				}
			}
		}
		if sc.TurnComplete && cfg.Callbacks.OnTurnComplete != nil {
			cfg.Callbacks.OnTurnComplete()
		}
	}
	if msg.ToolCall != nil {
		for _, call := range msg.ToolCall.FunctionCalls {
			if call == nil {
				continue
			}
			functionCall := call
			go s.handleFunctionCall(ctx, cfg, functionCall)
		}
	}
	if msg.GoAway != nil && cfg.Callbacks.OnStatus != nil {
		cfg.Callbacks.OnStatus("session_closing_soon")
	}
}

func (s *Session) handleFunctionCall(ctx context.Context, cfg Config, call *genai.FunctionCall) {
	if cfg.Callbacks.RunAssistantTask == nil {
		_ = s.sendFunctionResponse(call, map[string]any{"error": "assistant task runner is not configured"})
		return
	}
	request := ""
	if call.Args != nil {
		if value, ok := call.Args["request"].(string); ok {
			request = strings.TrimSpace(value)
		}
		if request == "" {
			if value, ok := call.Args["prompt"].(string); ok {
				request = strings.TrimSpace(value)
			}
		}
	}
	if request == "" {
		_ = s.sendFunctionResponse(call, map[string]any{"error": "missing request argument"})
		return
	}
	if cfg.Callbacks.OnStatus != nil {
		cfg.Callbacks.OnStatus("working")
	}
	output, err := cfg.Callbacks.RunAssistantTask(ctx, request)
	if err != nil {
		_ = s.sendFunctionResponse(call, map[string]any{"error": err.Error()})
		return
	}
	_ = s.sendFunctionResponse(call, map[string]any{"output": output})
}

func (s *Session) sendFunctionResponse(call *genai.FunctionCall, response map[string]any) error {
	if s == nil || s.closed.Load() {
		return errors.New("live session is closed")
	}
	s.sendMu.Lock()
	defer s.sendMu.Unlock()
	if s.closed.Load() {
		return errors.New("live session is closed")
	}
	return s.session.SendToolResponse(genai.LiveToolResponseInput{
		FunctionResponses: []*genai.FunctionResponse{
			{
				ID:       call.ID,
				Name:     call.Name,
				Response: response,
			},
		},
	})
}

func parseAudioRate(mime string, fallback int) int {
	for _, segment := range strings.Split(strings.ToLower(mime), ";") {
		part := strings.TrimSpace(segment)
		if !strings.HasPrefix(part, "rate=") {
			continue
		}
		if rate, err := strconv.Atoi(strings.TrimSpace(strings.TrimPrefix(part, "rate="))); err == nil && rate > 0 {
			return rate
		}
	}
	return fallback
}
