package gateway

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"

	"assistant/src/models/genai"
	"assistant/src/models/ollama"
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
	mu            sync.RWMutex
	handler       TurnHandler
	hub           *ObserverHub
	activeSession string
	queue         *PriorityTurnQueue
	activeAgents  map[string]string // sessionID -> activeAgent
	switchHooks   map[string]SessionSwitchHook
	modelService  *genai.ModelService
	ollamaService *ollama.ModelService
	speechMu      sync.Mutex
	speechTool    tools.Tool
	sttTool       tools.Tool
}

// NewGateway creates a verified Gateway backed by a downstream TurnHandler and an ObserverHub.
func NewGateway(handler TurnHandler) (*Gateway, error) {
	if handler == nil {
		return nil, ErrNilHandler
	}
	gw := &Gateway{
		handler:       handler,
		hub:           NewObserverHub(),
		activeAgents:  make(map[string]string),
		switchHooks:   make(map[string]SessionSwitchHook),
		modelService:  genai.NewModelService(""),
		ollamaService: ollama.NewModelService(""),
		speechTool:    fs.NewAudioSpeakTool(),
		sttTool:       fs.NewAudioTranscribeTool(),
	}
	gw.queue = NewPriorityTurnQueue(gw.runTurnPipeline)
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

	g.setCachedActiveAgent(sessionID, cleanID)
	g.persistActiveAgent(sessionID, cleanID)
	return nil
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

// ListAvailableOllamaModels retrieves locally installed models from Ollama (/api/tags).
func (g *Gateway) ListAvailableOllamaModels(ctx context.Context, forceRefresh bool) ([]ollama.ModelInfo, error) {
	if g.ollamaService == nil {
		return nil, errors.New("ollama model service not initialized")
	}
	return g.ollamaService.ListModels(ctx, forceRefresh)
}

// ListAvailableModels retrieves available models from Google GenAI and local Ollama.
func (g *Gateway) ListAvailableModels(ctx context.Context, forceRefresh bool) ([]genai.ModelInfo, error) {
	var combined []genai.ModelInfo
	var errs []error

	if g.modelService != nil {
		genaiModels, err := g.modelService.ListModels(ctx, forceRefresh)
		if err != nil {
			errs = append(errs, fmt.Errorf("genai: %w", err))
		} else {
			combined = append(combined, genaiModels...)
		}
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
	g.emitAutonomousActivityLog(ctx, req)

	priority := PriorityInteractive
	if req.Trigger == TriggerAutonomous || req.Channel == ClientTypeInternal {
		priority = PriorityAutonomous
	}

	if g.queue != nil {
		eventCh, err := g.queue.Enqueue(ctx, req, priority)
		if err != nil {
			return nil, req, fmt.Errorf("failed to enqueue turn: %w", err)
		}
		return eventCh, req, nil
	}

	eventCh := make(chan OutboundEvent, 64)
	go g.runTurnPipeline(ctx, req, eventCh)

	return eventCh, req, nil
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
