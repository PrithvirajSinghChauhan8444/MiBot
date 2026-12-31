package web

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"assistant/src/auditlog"
	"assistant/src/connectors/google_connector"
	"assistant/src/errcodes"
	"assistant/src/gateway"
	"assistant/src/tools"
	"github.com/google/uuid"
)

// WebAdapter exposes the Modular Execution Observer API over HTTP, WebSockets, and Server-Sent Events.
type WebAdapter struct {
	gw               *gateway.Gateway
	mux              *http.ServeMux
	server           *http.Server
	ttsTool          tools.Tool
	sttTool          tools.Tool
	notifySvc        NotifyService
	scheduleSvc      ScheduleService
	signalSvc        SignalService
	daemonSvc        DaemonService
	skillSvc         SkillCatalogService
	configSvc        ConfigService
	telegramSetupSvc TelegramSetupService
	memorySvc        MemoryService
	artifactsSvc     ArtifactsService
	attachmentSvc    AttachmentService
	evalSvc          EvalService
	workspaceSyncSvc WorkspaceSyncService
	mascotSvc        MascotService
	metricsSvc       MetricsQuery
	auditLog         *auditlog.Logger
	security         SecurityConfig
	staticHandler    http.Handler
	notifMu          sync.RWMutex
	notifications    []WebNotification
	clientsMu        sync.RWMutex
	sseClients       map[string]map[*sseClient]struct{} // sessionID -> set of SSE clients
	wsClients        map[string]map[*wsClient]struct{}  // sessionID -> set of WS clients
	allSSE           map[*sseClient]struct{}            // global SSE listeners
	allWS            map[*wsClient]struct{}             // global WS listeners
	sseHistory       []sseRecord
	nextSSEID        uint64
	sseKeepalive     time.Duration
	maxBufSize       int
}

// TurnSubmissionPayload represents JSON body for POST /api/turn.
type TurnSubmissionPayload struct {
	SessionID           string                    `json:"session_id"`
	UserID              string                    `json:"user_id"`
	Prompt              string                    `json:"prompt"`
	TargetAgent         string                    `json:"target_agent,omitempty"`
	Trigger             gateway.TriggerType       `json:"trigger,omitempty"`
	AllowedCapabilities []string                  `json:"allowed_capabilities,omitempty"`
	Attachments         []gateway.MediaAttachment `json:"attachments,omitempty"`
	TraceID             string                    `json:"trace_id,omitempty"`
}

// TurnControlPayload represents JSON body for POST /api/turn/cancel and /api/turn/retry.
type TurnControlPayload struct {
	SessionID string `json:"session_id"`
}

// HITLSubmissionPayload represents JSON body for POST /api/hitl.
type HITLSubmissionPayload struct {
	RequestID    string `json:"request_id"`
	SessionID    string `json:"session_id"`
	Approved     bool   `json:"approved"`
	UserFeedback string `json:"user_feedback,omitempty"`
	Secret       string `json:"secret,omitempty"`
}

// SetTTSTool injects a configured TTS tool without coupling WebAdapter to Layer 3 implementations.
func (a *WebAdapter) SetTTSTool(t tools.Tool) {
	a.ttsTool = t
}

// NewWebAdapter constructs a WebAdapter backed by the gateway.
func NewWebAdapter(gw *gateway.Gateway) *WebAdapter {
	adapter := &WebAdapter{
		gw:           gw,
		mux:          http.NewServeMux(),
		security:     defaultSecurityConfig(),
		sseClients:   make(map[string]map[*sseClient]struct{}),
		wsClients:    make(map[string]map[*wsClient]struct{}),
		allSSE:       make(map[*sseClient]struct{}),
		allWS:        make(map[*wsClient]struct{}),
		sseKeepalive: defaultSSEKeepalive,
		maxBufSize:   defaultSSEClientMaxBack,
	}

	adapter.registerRoutes()
	adapter.registerSessionRoutes()
	adapter.registerHelperRoutes()
	adapter.registerNotificationRoutes()
	adapter.registerConfigRoutes()
	adapter.registerTelegramSetupRoutes()
	adapter.registerMemoryRoutes()
	adapter.registerArtifactRoutes()
	adapter.registerAttachmentRoutes()
	adapter.registerEvalRoutes()
	adapter.registerGoogleAuthRoutes()
	adapter.registerMascotRoutes()
	adapter.registerMetricsRoutes()
	_ = gw.RegisterObserver("web_adapter", adapter)

	return adapter
}

// Handler returns the hardened HTTP handler for integration into servers and tests.
func (a *WebAdapter) Handler() http.Handler {
	root := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if a.staticHandler != nil && !strings.HasPrefix(r.URL.Path, "/api/") && r.URL.Path != "/ws" {
			a.staticHandler.ServeHTTP(w, r)
			return
		}
		a.mux.ServeHTTP(w, r)
	})
	return a.buildHandlerChain(root)
}

// OnEvent implements gateway.ExecutionObserver to broadcast live execution events to web clients.
func (a *WebAdapter) OnEvent(ctx context.Context, ev gateway.OutboundEvent) {
	a.recordNotificationFromEvent(ev)
	a.broadcastSSE(ev)
	a.broadcastWS(ev)
}

func (a *WebAdapter) registerRoutes() {
	a.mux.HandleFunc("/api/turn", a.handleTurn)
	a.mux.HandleFunc("/api/turn/cancel", a.handleTurnCancel)
	a.mux.HandleFunc("/api/turn/retry", a.handleTurnRetry)
	a.mux.HandleFunc("/api/snapshot", a.handleSnapshot)
	a.mux.HandleFunc("/api/logs", a.handleLogs)
	a.mux.HandleFunc("/api/hitl", a.handleHITL)
	a.mux.HandleFunc("/api/personas", a.handlePersonas)
	a.mux.HandleFunc("/api/persona", a.handleSetPersona)
	a.mux.HandleFunc("/api/speech", a.handleSpeechConfig)
	a.mux.HandleFunc("/api/speech/synthesize", a.handleSpeechSynthesize)
	a.mux.HandleFunc("/api/speech/transcribe", a.handleSpeechTranscribe)
	a.mux.HandleFunc("/api/notify", a.handleNotify)
	a.mux.HandleFunc("/api/schedules", a.handleSchedules)
	a.mux.HandleFunc("/api/schedules/history", a.handleScheduleHistory)
	a.mux.HandleFunc("/api/schedules/trigger", a.handleScheduleTrigger)
	a.mux.HandleFunc("/api/schedules/snooze", a.handleScheduleSnooze)
	a.mux.HandleFunc("/api/schedules/dismiss", a.handleScheduleDismiss)
	a.mux.HandleFunc("/api/schedules/functions", a.handleScheduleFunctions)
	a.mux.HandleFunc("/api/schedules/events", a.handleScheduleEvents)
	a.mux.HandleFunc("/api/signals/state", a.handleSignalState)
	a.mux.HandleFunc("/api/signals/tasks", a.handleSignalTasks)
	a.mux.HandleFunc("/api/signals/emit", a.handleSignalEmit)
	a.mux.HandleFunc("/api/daemons", a.handleDaemons)
	a.mux.HandleFunc("/api/workspace/sync", a.handleWorkspaceSync)
	a.mux.HandleFunc("/api/workspace/tasks", a.handleWorkspaceTaskStatus)
	a.mux.HandleFunc("/api/stream", a.handleSSE)
	a.mux.HandleFunc("/api/auth/session", a.handleAuthSession)
	a.mux.HandleFunc("/api/voice/live", a.handleVoiceLive)
	a.mux.HandleFunc("/ws", a.handleWS)
}

// POST /api/turn - Submit a new turn execution
func (a *WebAdapter) handleTurn(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var payload TurnSubmissionPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
		return
	}

	if strings.TrimSpace(payload.Prompt) == "" && len(payload.Attachments) == 0 {
		http.Error(w, "prompt cannot be empty", http.StatusBadRequest)
		return
	}

	sessionID := payload.SessionID
	if sessionID == "" {
		sessionID = uuid.NewString()
	}

	inbound := gateway.InboundTurnRequest{
		SessionID:   sessionID,
		UserID:      payload.UserID,
		Channel:     gateway.ClientTypeWeb,
		Trigger:     gateway.TriggerInteractive,
		TargetAgent: payload.TargetAgent,
		Prompt:      payload.Prompt,
		Attachments: payload.Attachments,
		TraceID:     payload.TraceID,
	}

	// Register session auth handler so google_auth_login delivers live OAuth
	// authorization links and account details directly to the web client.
	googleconnector.RegisterSessionAuthHandler(sessionID, NewWebSessionAuthHandler(a, sessionID))

	// Decouple background turn execution from HTTP request completion while preserving context values.
	turnCtx := context.WithoutCancel(r.Context())
	eventCh, normalizedReq, err := a.gw.SubmitTurn(turnCtx, inbound)
	if err != nil {
		googleconnector.UnregisterSessionAuthHandler(sessionID)
		var gwErr *gateway.GatewayError
		if errors.As(err, &gwErr) {
			writeAPIError(w, http.StatusBadRequest, gwErr.Code, gwErr.Message)
			return
		}
		a.logServerError(r, http.StatusInternalServerError, string(errcodes.CodeInternal), err.Error())
		writeAPIError(w, http.StatusInternalServerError, string(errcodes.CodeInternal), errcodes.UserMessage(errcodes.CodeInternal))
		return
	}

	// Drain eventCh in background so execution continues regardless of HTTP response lifecycle
	go func() {
		defer func() {
			googleconnector.UnregisterSessionAuthHandler(sessionID)
			if normalizedReq.SessionID != sessionID {
				googleconnector.UnregisterSessionAuthHandler(normalizedReq.SessionID)
			}
		}()
		for range eventCh {
			// Hub already processed and dispatched to OnEvent
		}
	}()

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusAccepted)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"status":     "accepted",
		"session_id": normalizedReq.SessionID,
		"trace_id":   normalizedReq.TraceID,
	})
}

// POST /api/turn/cancel - Cancel the active or queued turn for a session
func (a *WebAdapter) handleTurnCancel(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var payload TurnControlPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
		return
	}
	sessionID := strings.TrimSpace(payload.SessionID)
	if sessionID == "" {
		writeAPIError(w, http.StatusBadRequest, "invalid_request", "session_id is required")
		return
	}

	if err := a.gw.CancelTurn(r.Context(), sessionID); err != nil {
		switch {
		case errors.Is(err, gateway.ErrEmptySessionID):
			writeAPIError(w, http.StatusBadRequest, "invalid_request", err.Error())
		case errors.Is(err, gateway.ErrNoActiveTurn):
			writeAPIError(w, http.StatusNotFound, "no_active_turn", err.Error())
		default:
			writeAPIError(w, http.StatusInternalServerError, "cancel_failed", err.Error())
		}
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":     "cancelled",
		"session_id": sessionID,
	})
}

// POST /api/turn/retry - Retry only failed calls/subtasks for a session without replanning
func (a *WebAdapter) handleTurnRetry(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var payload TurnControlPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
		return
	}
	sessionID := strings.TrimSpace(payload.SessionID)
	if sessionID == "" {
		writeAPIError(w, http.StatusBadRequest, "invalid_request", "session_id is required")
		return
	}

	googleconnector.RegisterSessionAuthHandler(sessionID, NewWebSessionAuthHandler(a, sessionID))
	eventCh, err := a.gw.RetryTurn(context.WithoutCancel(r.Context()), sessionID)
	if err != nil {
		googleconnector.UnregisterSessionAuthHandler(sessionID)
		switch {
		case errors.Is(err, gateway.ErrEmptySessionID):
			writeAPIError(w, http.StatusBadRequest, "invalid_request", err.Error())
		case errors.Is(err, gateway.ErrNoRetryableTurn):
			writeAPIError(w, http.StatusNotFound, "no_retryable_turn", err.Error())
		case errors.Is(err, gateway.ErrRetryUnavailable):
			writeAPIError(w, http.StatusNotImplemented, "retry_unavailable", err.Error())
		default:
			writeAPIError(w, http.StatusInternalServerError, "retry_failed", err.Error())
		}
		return
	}

	go func() {
		defer googleconnector.UnregisterSessionAuthHandler(sessionID)
		for range eventCh {
		}
	}()

	writeJSON(w, http.StatusAccepted, map[string]interface{}{
		"status":     "accepted",
		"session_id": sessionID,
	})
}

// GET /api/snapshot - Query state snapshot ("What is happening right now?")
func (a *WebAdapter) handleSnapshot(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	sessionID := r.URL.Query().Get("session_id")
	w.Header().Set("Content-Type", "application/json")

	if sessionID != "" {
		snap, err := a.gw.GetSnapshot(sessionID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		_ = json.NewEncoder(w).Encode(snap)
		return
	}

	snapshots := a.gw.GetActiveSnapshots()
	_ = json.NewEncoder(w).Encode(snapshots)
}

// GET /api/logs - Historical turn log and diagnostic trace retrieval
func (a *WebAdapter) handleLogs(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	turnID := r.URL.Query().Get("turn_id")
	if turnID == "" {
		http.Error(w, "turn_id query parameter is required", http.StatusBadRequest)
		return
	}

	logs, err := a.gw.GetTurnLogs(turnID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(logs)
}

// POST /api/hitl - Human-in-the-loop approval or rejection response
func (a *WebAdapter) handleHITL(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var payload HITLSubmissionPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
		return
	}

	if payload.RequestID == "" {
		http.Error(w, "request_id is required", http.StatusBadRequest)
		return
	}

	resp := gateway.HITLResponse{
		RequestID:    payload.RequestID,
		SessionID:    payload.SessionID,
		Approved:     payload.Approved,
		UserFeedback: payload.UserFeedback,
		Secret:       payload.Secret,
		RespondedAt:  time.Now().UTC(),
	}

	if err := a.gw.RespondHITL(r.Context(), resp); err != nil {
		switch {
		case errors.Is(err, gateway.ErrPendingApprovalNotFound):
			writeAPIError(w, http.StatusNotFound, "approval_not_found", err.Error())
		case errors.Is(err, gateway.ErrEmptyRequestID):
			writeAPIError(w, http.StatusBadRequest, "invalid_request", err.Error())
		default:
			http.Error(w, fmt.Sprintf("failed to submit HITL response: %v", err), http.StatusInternalServerError)
		}
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{
		"status": "success",
	})
}

// GET /api/personas - Lists available personas and the active persona
func (a *WebAdapter) handlePersonas(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	personas, activeID, err := a.gw.ListPersonas()
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"active_persona": activeID,
		"personas":       personas,
	})
}

// POST /api/persona - Switches the active persona live mid-chat
func (a *WebAdapter) handleSetPersona(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var payload struct {
		Persona string `json:"persona"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
		return
	}
	chosen, err := a.gw.SetActivePersona(payload.Persona)
	if err != nil {
		status := http.StatusBadRequest
		if errors.Is(err, gateway.ErrPersonaNotFound) {
			status = http.StatusNotFound
		}
		http.Error(w, err.Error(), status)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"status":         "success",
		"active_persona": chosen.ID,
		"persona":        chosen,
	})
}

// GET/POST /api/speech - Inspect or update config/speech.json neural TTS configuration
func (a *WebAdapter) handleSpeechConfig(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		cfg, err := a.gw.GetSpeechConfig()
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(cfg)
	case http.MethodPost:
		var patch gateway.SpeechConfigUpdate
		if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
			http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
			return
		}
		updated, err := a.gw.UpdateSpeechConfig(patch)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status": "success",
			"config": updated,
		})
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// POST /api/speech/synthesize - Synthesizes text via configured Kokoro/Piper neural TTS
func (a *WebAdapter) handleSpeechSynthesize(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var payload struct {
		Text       string   `json:"text"`
		Engine     string   `json:"engine,omitempty"`
		Voice      string   `json:"voice,omitempty"`
		Speed      *float64 `json:"speed,omitempty"`
		Play       *bool    `json:"play,omitempty"`
		Format     string   `json:"format,omitempty"`
		Summarize  bool     `json:"summarize,omitempty"`
		UserPrompt string   `json:"user_prompt,omitempty"`
		Channel    string   `json:"channel,omitempty"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
		return
	}
	if strings.TrimSpace(payload.Text) == "" {
		http.Error(w, "text cannot be empty", http.StatusBadRequest)
		return
	}

	format := strings.ToLower(strings.TrimSpace(payload.Format))
	if format == "" {
		format = "wav"
	}
	if format != "wav" && format != "json" {
		http.Error(w, "format must be 'wav' or 'json'", http.StatusBadRequest)
		return
	}

	var tmpWav string
	playFlag := false
	if format == "wav" {
		tmp, err := os.CreateTemp("", "me2_web_tts_*.wav")
		if err != nil {
			http.Error(w, fmt.Sprintf("failed to allocate temp WAV file: %v", err), http.StatusInternalServerError)
			return
		}
		tmpWav = tmp.Name()
		_ = tmp.Close()
		defer os.Remove(tmpWav)
		if payload.Play != nil {
			playFlag = *payload.Play
		}
	} else {
		playFlag = true
		if payload.Play != nil {
			playFlag = *payload.Play
		}
	}

	argsMap := map[string]interface{}{
		"text": payload.Text,
		"play": playFlag,
	}
	if payload.Engine != "" {
		argsMap["engine"] = payload.Engine
	}
	if payload.Voice != "" {
		argsMap["voice"] = payload.Voice
	}
	if payload.Speed != nil {
		argsMap["speed"] = *payload.Speed
	}
	if tmpWav != "" {
		argsMap["output_path"] = tmpWav
	}
	if payload.Summarize {
		argsMap["summarize"] = true
		if payload.UserPrompt != "" {
			argsMap["user_prompt"] = payload.UserPrompt
		}
		if payload.Channel != "" {
			argsMap["channel"] = payload.Channel
		} else {
			argsMap["channel"] = "web"
		}
	}

	var engineMeta, voiceMeta, jsonOut string
	if a.ttsTool != nil {
		argsBytes, err := json.Marshal(argsMap)
		if err != nil {
			http.Error(w, fmt.Sprintf("failed to encode TTS arguments: %v", err), http.StatusInternalServerError)
			return
		}
		res, err := a.ttsTool.Execute(r.Context(), string(argsBytes))
		if err != nil || res.IsError {
			errMsg := "speech synthesis failed"
			if err != nil {
				errMsg = err.Error()
			} else if res.Stderr != "" {
				errMsg = res.Stderr
			}
			http.Error(w, errMsg, http.StatusInternalServerError)
			return
		}
		jsonOut = res.Stdout
		var meta struct {
			Engine string `json:"engine"`
			Voice  string `json:"voice"`
		}
		_ = json.Unmarshal([]byte(res.Stdout), &meta)
		engineMeta = meta.Engine
		voiceMeta = meta.Voice
	} else {
		playPtr := &playFlag
		meta, err := a.gw.SpeakText(r.Context(), payload.Text, gateway.SpeechPlayOptions{
			Engine:     payload.Engine,
			Voice:      payload.Voice,
			Speed:      payload.Speed,
			OutputPath: tmpWav,
			Play:       playPtr,
			Summarize:  payload.Summarize,
			UserPrompt: payload.UserPrompt,
			Channel:    payload.Channel,
		})
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		engineMeta = meta.Engine
		voiceMeta = meta.Voice
		rawMeta, _ := json.Marshal(meta)
		jsonOut = string(rawMeta)
	}

	if format == "json" {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(jsonOut))
		return
	}

	wavBytes, err := os.ReadFile(tmpWav)
	if err != nil {
		http.Error(w, fmt.Sprintf("failed to read synthesized WAV: %v", err), http.StatusInternalServerError)
		return
	}

	if engineMeta != "" {
		w.Header().Set("X-TTS-Engine", engineMeta)
	}
	if voiceMeta != "" {
		w.Header().Set("X-TTS-Voice", voiceMeta)
	}
	w.Header().Set("Content-Type", "audio/wav")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(wavBytes)
}

// Start launches a listening HTTP server on the specified network address.
func (a *WebAdapter) Start(addr string) error {
	a.server = &http.Server{
		Addr:              addr,
		Handler:           a.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       120 * time.Second,
		// WriteTimeout remains 0 so long-lived /api/stream SSE connections are not terminated.
	}
	return a.server.ListenAndServe()
}

// Shutdown gracefully stops the web server.
func (a *WebAdapter) Shutdown(ctx context.Context) error {
	if a.server == nil {
		return errors.New("server is not running")
	}
	return a.server.Shutdown(ctx)
}
