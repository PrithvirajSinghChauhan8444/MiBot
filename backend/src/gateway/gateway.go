package gateway

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"assistant/src/auditlog"
	"assistant/src/models/anthropic"
	"assistant/src/models/genai"
	"assistant/src/models/ollama"
	"assistant/src/models/openai"
	"assistant/src/models/opencode"
	"assistant/src/telemetry"
	"assistant/src/tools"
	"assistant/src/tools/fs"
)

var (
	// ErrNilHandler is returned when gateway is constructed without a downstream TurnHandler.
	ErrNilHandler = errors.New("turn handler cannot be nil")
	// ErrEmptyRequestID is returned when an HITL response lacks a RequestID.
	ErrEmptyRequestID = errors.New("request_id is required for HITL response")
)

// Gateway acts as the central ingress and egress boundary for Layer 1.
// It normalizes incoming client traffic, multiplexes outbound streaming events,
// and coordinates the execution observer telemetry hub and prioritized turn queue.
type Gateway struct {
	mu               sync.RWMutex
	handler          TurnHandler
	hub              *ObserverHub
	activeSession    string
	queue            *PriorityTurnQueue
	activeAgents     map[string]string // sessionID -> activeAgent
	switchHooks      map[string]SessionSwitchHook
	modelService     *genai.ModelService
	ollamaService    *ollama.ModelService
	opencodeService  *opencode.ModelService
	openaiService    *openai.ModelService
	anthropicService *anthropic.ModelService
	speechMu         sync.Mutex
	speechTool       tools.Tool
	sttTool          tools.Tool
	telemetry        telemetry.Recorder
	audit            *auditlog.Logger
}

// SetTelemetryRecorder injects the turn telemetry recorder at the composition root.
func (g *Gateway) SetTelemetryRecorder(recorder telemetry.Recorder) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.telemetry = recorder
}

// NewGateway creates a verified Gateway backed by a downstream TurnHandler and an ObserverHub.
func NewGateway(handler TurnHandler) (*Gateway, error) {
	return NewGatewayWithQueueConfig(handler, DefaultQueueConfig())
}

// NewGatewayWithQueueConfig creates a Gateway with explicit bounded queue settings.
func NewGatewayWithQueueConfig(handler TurnHandler, queueCfg QueueConfig) (*Gateway, error) {
	if handler == nil {
		return nil, ErrNilHandler
	}
	gw := &Gateway{
		handler:          handler,
		hub:              NewObserverHub(),
		activeAgents:     make(map[string]string),
		switchHooks:      make(map[string]SessionSwitchHook),
		modelService:     genai.NewModelService(""),
		ollamaService:    ollama.NewModelService(""),
		opencodeService:  opencode.NewModelService(""),
		openaiService:    openai.NewModelService(""),
		anthropicService: anthropic.NewModelService(""),
		speechTool:       fs.NewAudioSpeakTool(),
		sttTool:          fs.NewAudioTranscribeTool(),
	}
	gw.queue = NewPriorityTurnQueueWithConfig(gw.runTurnPipeline, queueCfg)
	gw.queue.Start(context.Background())
	return gw, nil
}

// SetActiveSession registers the active foreground session ID across Layer 1.
func (g *Gateway) SetActiveSession(sessionID string) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.activeSession = sessionID
}

// GetActiveSession retrieves the current active foreground session ID.
func (g *Gateway) GetActiveSession() string {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return g.activeSession
}

// SetActiveAgent sets the active default agent targeting for a specific session.
// Pass "auto", "manager", or "" to reset to orchestrator automatic planning.
func (g *Gateway) SetActiveAgent(sessionID, agentID string) error {
	cleanID, err := normalizeAgentTarget(agentID)
	if err != nil {
		return err
	}

	oldAgent := "auto"
	if g != nil && strings.TrimSpace(sessionID) != "" {
		oldAgent = g.resolveSessionActiveAgent(context.Background(), sessionID)
	}
	newAgent := cleanID
	if newAgent == "" {
		newAgent = "auto"
	}

	g.setCachedActiveAgent(sessionID, cleanID)
	g.persistActiveAgent(sessionID, cleanID)
	if oldAgent != newAgent {
		g.RecordConfigChange(context.Background(), auditlogChange(sessionID, "selected_agent", oldAgent, newAgent))
	}
	return nil
}

func auditlogChange(sessionID, field, oldValue, newValue string) auditlog.ConfigChange {
	return auditlog.ConfigChange{
		Actor:     "user",
		SessionID: sessionID,
		Target:    "session",
		Field:     field,
		OldValue:  oldValue,
		NewValue:  newValue,
		Status:    "applied",
	}
}

func normalizeAgentTarget(agentID string) (string, error) {
	cleanID := strings.ToLower(strings.TrimSpace(agentID))
	if cleanID == "auto" || cleanID == "manager" || cleanID == "none" || cleanID == "" {
		return "", nil
	}
	canonical, ok := canonicalAgentTarget(cleanID)
	if !ok {
		return "", fmt.Errorf("unknown agent %q. Valid agents: %s", agentID, strings.Join(resolveValidAgents(), ", "))
	}
	return canonical, nil
}

func (g *Gateway) setCachedActiveAgent(sessionID, cleanID string) {
	if sessionID == "" {
		return
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if cleanID == "" {
		delete(g.activeAgents, sessionID)
		return
	}
	g.activeAgents[sessionID] = cleanID
}

func (g *Gateway) persistActiveAgent(sessionID, cleanID string) {
	if sessionID == "" {
		return
	}
	sp, ok := g.sessionProvider()
	if !ok {
		return
	}
	stored := cleanID
	if stored == "" {
		stored = "auto"
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_, _ = sp.SaveSessionState(ctx, sessionID, SessionStateUpdate{ActiveAgent: &stored})
}

// resolveSessionActiveAgent returns the cached active agent for a session, falling back to persisted session state.
func (g *Gateway) resolveSessionActiveAgent(ctx context.Context, sessionID string) string {
	g.mu.RLock()
	agent, cached := g.activeAgents[sessionID]
	g.mu.RUnlock()
	if cached {
		if agent != "" {
			return agent
		}
		return "auto"
	}

	if sp, ok := g.sessionProvider(); ok && sessionID != "" {
		if detail, err := sp.GetSession(ctx, sessionID, 0); err == nil && detail != nil {
			clean, normErr := normalizeAgentTarget(detail.Session.ActiveAgent)
			if normErr == nil {
				g.setCachedActiveAgent(sessionID, clean)
				if clean != "" {
					return clean
				}
			}
		}
	}
	return "auto"
}

// GetActiveAgent returns the current active agent targeted for a session, or "auto" if unconfigured.
func (g *Gateway) GetActiveAgent(sessionID string) string {
	g.mu.RLock()
	defer g.mu.RUnlock()
	if agent, ok := g.activeAgents[sessionID]; ok && agent != "" {
		return agent
	}
	return "auto"
}

// GetModelService returns the attached GenAI model service.
func (g *Gateway) GetModelService() *genai.ModelService {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return g.modelService
}

// GetOllamaService returns the attached local Ollama model service.
func (g *Gateway) GetOllamaService() *ollama.ModelService {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return g.ollamaService
}

// GetOpencodeService returns the attached OpenCode Go subscription model service.
func (g *Gateway) GetOpencodeService() *opencode.ModelService {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return g.opencodeService
}

// GetOpenAIService returns the attached OpenAI model service.
func (g *Gateway) GetOpenAIService() *openai.ModelService {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return g.openaiService
}

// GetAnthropicService returns the attached Anthropic model service.
func (g *Gateway) GetAnthropicService() *anthropic.ModelService {
	g.mu.RLock()
	defer g.mu.RUnlock()
	return g.anthropicService
}

// ListAvailableOllamaModels retrieves locally installed models from Ollama (/api/tags).
func (g *Gateway) ListAvailableOllamaModels(ctx context.Context, forceRefresh bool) ([]ollama.ModelInfo, error) {
	if g.ollamaService == nil {
		return nil, errors.New("ollama model service not initialized")
	}
	return g.ollamaService.ListModels(ctx, forceRefresh)
}

// curatedProviderModels exposes common models for providers without a remote catalog endpoint.
var curatedProviderModels = []genai.ModelInfo{
	{Name: "openai:gpt-4o", DisplayName: "GPT-4o", Description: "OpenAI flagship multimodal model"},
	{Name: "openai:gpt-4o-mini", DisplayName: "GPT-4o mini", Description: "Fast, affordable OpenAI model"},
	{Name: "openai:o3-mini", DisplayName: "o3-mini", Description: "OpenAI reasoning model"},
	{Name: "anthropic:claude-sonnet-4-20250514", DisplayName: "Claude Sonnet 4", Description: "Anthropic balanced reasoning model"},
	{Name: "anthropic:claude-3-7-sonnet-20250219", DisplayName: "Claude 3.7 Sonnet", Description: "Anthropic prior Sonnet model"},
	{Name: "anthropic:claude-3-5-haiku-20241022", DisplayName: "Claude 3.5 Haiku", Description: "Anthropic fast lightweight model"},
}

func curatedModelsForProvider(provider string) []genai.ModelInfo {
	prefix := provider + ":"
	models := make([]genai.ModelInfo, 0)
	for _, model := range curatedProviderModels {
		if strings.HasPrefix(model.Name, prefix) {
			models = append(models, model)
		}
	}
	return models
}

// ListAvailableModels retrieves provider-prefixed models from Google GenAI, curated cloud providers, and local Ollama.
func (g *Gateway) ListAvailableModels(ctx context.Context, forceRefresh bool) ([]genai.ModelInfo, error) {
	var combined []genai.ModelInfo
	var errs []error

	if g.modelService != nil {
		genaiModels, err := g.modelService.ListModels(ctx, forceRefresh)
		if err != nil {
			errs = append(errs, fmt.Errorf("genai: %w", err))
		} else {
			for _, gm := range genaiModels {
				name := gm.Name
				if !strings.Contains(name, ":") {
					name = "google:" + name
				}
				gm.Name = name
				combined = append(combined, gm)
			}
		}
	}

	if g.openaiService != nil {
		openaiModels, err := g.openaiService.ListModels(ctx, forceRefresh)
		if err != nil {
			errs = append(errs, fmt.Errorf("openai: %w", err))
			combined = append(combined, curatedModelsForProvider("openai")...)
		} else {
			for _, om := range openaiModels {
				combined = append(combined, genai.ModelInfo{
					Name:        "openai:" + om.Name,
					DisplayName: om.DisplayName,
					Description: om.Description,
				})
			}
		}
	} else {
		combined = append(combined, curatedModelsForProvider("openai")...)
	}

	if g.anthropicService != nil {
		anthropicModels, err := g.anthropicService.ListModels(ctx, forceRefresh)
		if err != nil {
			errs = append(errs, fmt.Errorf("anthropic: %w", err))
			combined = append(combined, curatedModelsForProvider("anthropic")...)
		} else {
			for _, am := range anthropicModels {
				combined = append(combined, genai.ModelInfo{
					Name:        "anthropic:" + am.Name,
					DisplayName: am.DisplayName,
					Description: am.Description,
				})
			}
		}
	} else {
		combined = append(combined, curatedModelsForProvider("anthropic")...)
	}

	if g.ollamaService != nil {
		ollamaModels, err := g.ollamaService.ListModels(ctx, forceRefresh)
		if err != nil {
			errs = append(errs, fmt.Errorf("ollama: %w", err))
		} else {
			for _, om := range ollamaModels {
				combined = append(combined, genai.ModelInfo{
					Name:        "ollama:" + om.Name,
					DisplayName: om.DisplayName,
					Description: om.Description,
				})
			}
		}
	}

	if g.opencodeService != nil {
		opencodeModels, err := g.opencodeService.ListModels(ctx, forceRefresh)
		if err != nil {
			errs = append(errs, fmt.Errorf("opencode: %w", err))
		} else {
			for _, om := range opencodeModels {
				combined = append(combined, genai.ModelInfo{
					Name:             "opencode:" + om.Name,
					DisplayName:      om.DisplayName,
					Description:      om.Description,
					InputTokenLimit:  int32(om.InputTokenLimit),
					OutputTokenLimit: int32(om.OutputTokenLimit),
				})
			}
		}
	}

	if len(combined) == 0 && len(errs) > 0 {
		return nil, errors.Join(errs...)
	}
	if len(combined) == 0 && g.modelService == nil && g.ollamaService == nil {
		return nil, errors.New("no model service initialized")
	}
	return combined, nil
}

// IsQuotaExceeded checks if an error message indicates rate limit or quota exhaustion (HTTP 429).
func (g *Gateway) IsQuotaExceeded(errMsg string) bool {
	lower := strings.ToLower(errMsg)
	return strings.Contains(lower, "429") ||
		strings.Contains(lower, "resource_exhausted") ||
		strings.Contains(lower, "quotaexceeded") ||
		strings.Contains(lower, "quota exceeded") ||
		strings.Contains(lower, "rate limit") ||
		strings.Contains(lower, "rate_limit") ||
		strings.Contains(lower, "too many requests")
}

// FallbackAndRetry applies a fallback model to the targeted agent and re-dispatches the turn.
func (g *Gateway) FallbackAndRetry(ctx context.Context, raw InboundTurnRequest, fallbackModel string) (<-chan OutboundEvent, InboundTurnRequest, error) {
	agentID := raw.TargetAgent
	if agentID == "" || agentID == "auto" {
		agentID = "manager"
	}

	if err := g.UpdateAgentModel(agentID, fallbackModel); err != nil {
		return nil, raw, fmt.Errorf("failed to update agent model to %q: %w", fallbackModel, err)
	}

	return g.SubmitTurn(ctx, raw)
}

// RegisterAutonomousConsumer binds a listener to receive autonomous turns for a given session.
func (g *Gateway) RegisterAutonomousConsumer(sessionID string, consumer AutonomousConsumerFunc) {
	if g.queue != nil {
		g.queue.RegisterAutonomousConsumer(sessionID, consumer)
	}
}

// UnregisterAutonomousConsumer removes a registered autonomous turn listener.
func (g *Gateway) UnregisterAutonomousConsumer(sessionID string) {
	if g.queue != nil {
		g.queue.UnregisterAutonomousConsumer(sessionID)
	}
}

// Close gracefully terminates background queue workers.
func (g *Gateway) Close() {
	if g.queue != nil {
		g.queue.Stop()
	}
}

// ObserverHub returns the gateway's execution observer hub.
func (g *Gateway) ObserverHub() *ObserverHub {
	return g.hub
}

// RegisterObserver registers a telemetry or client adapter observer with the gateway.
func (g *Gateway) RegisterObserver(id string, obs ExecutionObserver) error {
	return g.hub.RegisterObserver(id, obs)
}

// UnregisterObserver removes a registered observer by identifier.
func (g *Gateway) UnregisterObserver(id string) {
	g.hub.UnregisterObserver(id)
}

// GetSnapshot retrieves the current point-in-time execution snapshot for a session.
func (g *Gateway) GetSnapshot(sessionID string) (*TurnSnapshot, error) {
	return g.hub.GetSnapshot(sessionID)
}

// GetActiveSnapshots returns current snapshots for in-flight active sessions.
func (g *Gateway) GetActiveSnapshots() []*TurnSnapshot {
	return g.hub.GetActiveSnapshots()
}

// GetAllSnapshots returns snapshots for all sessions, including completed and failed turns.
func (g *Gateway) GetAllSnapshots() []*TurnSnapshot {
	return g.hub.GetAllSnapshots()
}

// SetPersistentStore attaches a database store to persist logs beyond RAM retention.
func (g *Gateway) SetPersistentStore(store PersistentObserverStore) {
	g.hub.SetPersistentStore(store)
}

// GetTurnLogs retrieves collected operational logs and diagnostic traces for a turn.
func (g *Gateway) GetTurnLogs(turnID string) ([]LogEntry, error) {
	return g.hub.GetTurnLogs(turnID)
}

// SubmitTurn normalizes an incoming turn, enqueues it according to priority, and begins streaming outbound events.
func (g *Gateway) SubmitTurn(ctx context.Context, raw InboundTurnRequest) (<-chan OutboundEvent, InboundTurnRequest, error) {
	g.mu.RLock()
	activeSess := g.activeSession
	g.mu.RUnlock()

	if raw.SessionID == "" && activeSess != "" {
		raw.SessionID = activeSess
	}

	// Inherit session active agent only when request omitted target_agent (explicit "auto" bypasses session lock).
	if strings.TrimSpace(raw.TargetAgent) == "" && raw.SessionID != "" {
		if activeAg := g.resolveSessionActiveAgent(ctx, raw.SessionID); activeAg != "" && activeAg != "auto" {
			raw.TargetAgent = activeAg
		}
	}

	req, err := NormalizeInbound(raw)
	if err != nil {
		return nil, InboundTurnRequest{}, fmt.Errorf("normalization failed: %w", err)
	}
	normalizedAt := time.Now().UTC()
	g.emitAutonomousActivityLog(ctx, req)

	ctx = g.startTurnTelemetry(ctx, req, normalizedAt)

	priority := PriorityInteractive
	if req.Trigger == TriggerAutonomous || req.Channel == ClientTypeInternal {
		priority = PriorityAutonomous
	}

	initialFeedback := g.emitImmediateFeedback(ctx, req)
	if g.queue != nil {
		eventCh, err := g.queue.Enqueue(ctx, req, priority)
		if err != nil {
			if trace := telemetry.TurnTraceFromContext(ctx); trace != nil {
				trace.Finish(telemetry.TurnFinish{Status: telemetry.SpanStatusError, Error: err.Error(), Route: req.TargetAgent})
			}
			return nil, req, fmt.Errorf("failed to enqueue turn: %w", err)
		}
		return prependFeedbackEvent(initialFeedback, eventCh), req, nil
	}

	eventCh := make(chan OutboundEvent, 64)
	eventCh <- initialFeedback
	go g.runTurnPipeline(ctx, req, eventCh)

	return eventCh, req, nil
}

func (g *Gateway) startTurnTelemetry(ctx context.Context, req InboundTurnRequest, normalizedAt time.Time) context.Context {
	g.mu.RLock()
	recorder := g.telemetry
	g.mu.RUnlock()
	if recorder == nil {
		return ctx
	}
	trace := recorder.StartTurn(ctx, telemetry.TurnStart{
		TraceID:       req.TraceID,
		SessionID:     req.SessionID,
		Channel:       string(req.Channel),
		Route:         req.TargetAgent,
		PromptPreview: promptPreview(req.Prompt),
		StartedAt:     req.ReceivedAt,
	})
	if trace == nil {
		return ctx
	}
	trace.MarkIngressEnded(normalizedAt)
	return telemetry.ContextWithTurnTrace(ctx, trace)
}

func (g *Gateway) emitAutonomousActivityLog(ctx context.Context, req InboundTurnRequest) {
	if g.hub == nil {
		return
	}
	var component, agentName string
	switch {
	case strings.HasPrefix(req.SessionID, "gmail_"):
		component = "gmail"
		agentName = "GmailWatcher"
	case strings.HasPrefix(req.UserID, "signal:"):
		component = "signal"
		agentName = "SignalDispatcher"
	default:
		return
	}
	msg := strings.TrimSpace(req.Prompt)
	if len(msg) > 140 {
		msg = msg[:137] + "..."
	}
	now := time.Now().UTC()
	g.hub.ProcessEvent(ctx, OutboundEvent{
		SessionID: req.SessionID,
		Type:      EventSystemLog,
		Timestamp: now,
		AgentName: agentName,
		Log: &LogEntry{
			Timestamp: now,
			Severity:  LogSeverityInfo,
			Component: component,
			Message:   msg,
		},
	})
}

// PublishEvent injects an out-of-band event into the observer hub so it reaches
// streaming observers (web SSE/WS, logs) and updates the session snapshot.
func (g *Gateway) PublishEvent(ctx context.Context, ev OutboundEvent) {
	if g == nil || g.hub == nil {
		return
	}
	if ev.Timestamp.IsZero() {
		ev.Timestamp = time.Now().UTC()
	}
	g.hub.ProcessEvent(ctx, ev)
}

// RespondHITL forwards user approval or rejection back to the active execution turn,
// or resumes a persisted post-restart checkpoint asynchronously via the observer hub.
func (g *Gateway) RespondHITL(ctx context.Context, resp HITLResponse) error {
	if resp.RequestID == "" {
		return ErrEmptyRequestID
	}
	if resp.RespondedAt.IsZero() {
		resp.RespondedAt = time.Now().UTC()
	}

	if checker, ok := g.handler.(interface{ HasPendingHITL(string) bool }); ok && !checker.HasPendingHITL(resp.RequestID) {
		if _, hasSP := g.sessionProvider(); hasSP {
			eventCh, err := g.ResumeCheckpoint(context.WithoutCancel(ctx), resp.RequestID, resp.Approved, resp.UserFeedback)
			if err != nil {
				return err
			}
			go func() {
				for range eventCh {
				}
			}()
			return nil
		}
	}

	return g.handler.SubmitHITLResponse(ctx, resp)
}

func (g *Gateway) runTurnPipeline(ctx context.Context, req InboundTurnRequest, clientEventCh chan OutboundEvent) {
	defer close(clientEventCh)

	trace := telemetry.TurnTraceFromContext(ctx)
	if trace != nil {
		ingressEndedAt := trace.IngressEndedAt()
		trace.RecordSpan(telemetry.Span{
			Kind:       telemetry.SpanKindTurn,
			Component:  "gateway",
			Operation:  "ingress_to_dispatch",
			StartedAt:  ingressEndedAt,
			DurationMs: time.Since(ingressEndedAt).Milliseconds(),
			Status:     telemetry.SpanStatusOK,
		})
	}

	g.emitTurnContextLog(ctx, req)

	internalEventCh := make(chan OutboundEvent, 64)
	go func() {
		defer close(internalEventCh)
		err := g.handler.ExecuteTurn(ctx, req, internalEventCh)
		if err != nil {
			if ctx.Err() != nil || errors.Is(err, context.Canceled) {
				g.emitTurnCancelled(internalEventCh, req)
				return
			}
			g.emitTurnError(internalEventCh, req, err)
		}
	}()

	for ev := range internalEventCh {
		if ev.Timestamp.IsZero() {
			ev.Timestamp = time.Now().UTC()
		}
		if ctx.Err() != nil {
			ev = normalizeCancelledEvent(ev)
		}
		if trace != nil {
			ev = applyGatewayTelemetry(trace, ev, req)
		}
		g.sanitizeErrorEvent(ctx, &ev)
		g.hub.ProcessEvent(ctx, ev)
		clientEventCh <- ev
	}
}

func normalizeCancelledEvent(ev OutboundEvent) OutboundEvent {
	switch ev.Type {
	case EventTurnError:
		ev.Type = EventTurnCancelled
		ev.Phase = PhaseCancelled
		ev.Error = ""
		ev.TextDelta = ""
		if ev.StatusMsg == "" {
			ev.StatusMsg = "Turn cancelled."
		}
	case EventTurnComplete:
		ev.Type = EventTurnCancelled
		ev.Phase = PhaseCancelled
		ev.Metrics = nil
		if ev.StatusMsg == "" {
			ev.StatusMsg = "Turn cancelled."
		}
	case EventPhaseChange:
		if ev.Phase == PhaseFailed {
			ev.Phase = PhaseCancelled
			if ev.StatusMsg == "" {
				ev.StatusMsg = "Turn cancelled."
			}
		}
	}
	return ev
}

func (g *Gateway) emitTurnError(eventCh chan<- OutboundEvent, req InboundTurnRequest, err error) {
	eventCh <- OutboundEvent{
		SessionID: req.SessionID,
		TraceID:   req.TraceID,
		Type:      EventTurnError,
		Phase:     PhaseFailed,
		AgentName: req.TargetAgent,
		Timestamp: time.Now().UTC(),
		Error:     err.Error(),
	}
}

func (g *Gateway) emitTurnCancelled(eventCh chan<- OutboundEvent, req InboundTurnRequest) {
	eventCh <- OutboundEvent{
		SessionID: req.SessionID,
		TraceID:   req.TraceID,
		Type:      EventTurnCancelled,
		Phase:     PhaseCancelled,
		AgentName: req.TargetAgent,
		Timestamp: time.Now().UTC(),
		StatusMsg: "Turn cancelled by user.",
	}
}
