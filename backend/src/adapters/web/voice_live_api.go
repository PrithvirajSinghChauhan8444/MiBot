package web

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"

	"assistant/src/errcodes"
	"assistant/src/gateway"
	voicelive "assistant/src/voice/live"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

type voiceLiveClientMessage struct {
	Type string `json:"type"`
	Text string `json:"text,omitempty"`
}

func (a *WebAdapter) handleVoiceLive(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeAPIError(w, http.StatusMethodNotAllowed, "method_not_allowed", "GET required")
		return
	}
	if a.gw == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "live_unavailable", "gateway not attached")
		return
	}
	upgrader := websocket.Upgrader{
		ReadBufferSize:  4096,
		WriteBufferSize: 4096,
		CheckOrigin: func(req *http.Request) bool {
			origin := strings.TrimSpace(req.Header.Get("Origin"))
			if origin == "" {
				return true
			}
			return isAllowedOrigin(origin, req.Host, a.security.AllowedOrigins)
		},
	}
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer conn.Close()

	var writeMu sync.Mutex
	writeMessage := func(messageType int, data []byte) error {
		writeMu.Lock()
		defer writeMu.Unlock()
		_ = conn.SetWriteDeadline(time.Now().Add(15 * time.Second))
		return conn.WriteMessage(messageType, data)
	}
	writeJSON := func(payload any) error {
		encoded, err := json.Marshal(payload)
		if err != nil {
			return err
		}
		return writeMessage(websocket.TextMessage, encoded)
	}
	sendError := func(code errcodes.Code, detail string) {
		if code == "" {
			code = errcodes.ClassifyMessage(detail)
		}
		a.logServerError(r, 0, string(code), detail)
		_ = writeJSON(map[string]any{
			"type":    "error",
			"code":    string(code),
			"message": errcodes.UserMessage(code),
		})
	}
	closeConnection := func() {
		writeMu.Lock()
		_ = conn.Close()
		writeMu.Unlock()
	}

	cfg, err := a.gw.GetSpeechConfig()
	if err != nil {
		sendError(errcodes.CodeConfigError, "failed to load speech config: "+err.Error())
		return
	}
	if !cfg.STTEnabled {
		sendError(errcodes.CodeSTTDisabled, "voice input (STT) is turned off; enable stt_enabled to use live voice")
		return
	}
	if !cfg.LiveEnabled || strings.EqualFold(cfg.LiveProvider, "local") {
		sendError(errcodes.CodeLiveUnavailable, "live voice is disabled in config/speech.json (live_enabled=false or live_provider=local)")
		return
	}
	apiKey := a.gw.ResolveGenAIAPIKey()
	if strings.TrimSpace(apiKey) == "" {
		sendError(errcodes.CodeProviderAuth, "GEMINI_API_KEY is not configured for Gemini Live voice")
		return
	}

	sessionID := strings.TrimSpace(r.URL.Query().Get("session_id"))
	if sessionID == "" {
		sessionID = uuid.NewString()
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	liveSession, err := voicelive.Connect(ctx, voicelive.Config{
		APIKey:    apiKey,
		Model:     cfg.LiveModel,
		Voice:     cfg.LiveVoice,
		SessionID: sessionID,
		Callbacks: voicelive.Callbacks{
			OnAudio: func(pcm []byte, _ int) {
				if err := writeMessage(websocket.BinaryMessage, pcm); err != nil {
					cancel()
					closeConnection()
				}
			},
			OnInterrupted: func() {
				_ = writeJSON(map[string]any{"type": "interrupted"})
			},
			OnInputTranscript: func(text string, finished bool) {
				_ = writeJSON(map[string]any{
					"type": "transcript", "role": "user", "text": text, "finished": finished,
				})
			},
			OnOutputTranscript: func(text string, finished bool) {
				_ = writeJSON(map[string]any{
					"type": "transcript", "role": "assistant", "text": text, "finished": finished,
				})
			},
			OnTurnComplete: func() {
				_ = writeJSON(map[string]any{"type": "turn_complete"})
			},
			OnStatus: func(status string) {
				_ = writeJSON(map[string]any{"type": "status", "status": status})
			},
			OnError: func(err error) {
				sendError("", err.Error())
				closeConnection()
			},
			RunAssistantTask: func(taskCtx context.Context, prompt string) (string, error) {
				return a.gw.RunAssistantTaskText(taskCtx, sessionID, prompt, gateway.ClientTypeWeb)
			},
		},
	})
	if err != nil {
		sendError("", err.Error())
		return
	}
	defer liveSession.Close()

	if err := writeJSON(map[string]any{
		"type":       "ready",
		"session_id": sessionID,
		"model":      cfg.LiveModel,
		"voice":      cfg.LiveVoice,
	}); err != nil {
		return
	}

	conn.SetReadLimit(1 << 20)
	for {
		messageType, data, readErr := conn.ReadMessage()
		if readErr != nil {
			return
		}
		switch messageType {
		case websocket.BinaryMessage:
			if sendErr := liveSession.SendAudio(ctx, data); sendErr != nil {
				if ctx.Err() == nil {
					sendError("", sendErr.Error())
				}
				return
			}
		case websocket.TextMessage:
			var control voiceLiveClientMessage
			if err := json.Unmarshal(data, &control); err == nil {
				switch control.Type {
				case "stop", "close":
					return
				case "text":
					if strings.TrimSpace(control.Text) != "" {
						_ = liveSession.SendText(ctx, control.Text)
					}
				}
			}
		}
	}
}
