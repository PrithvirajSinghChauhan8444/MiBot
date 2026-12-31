package orchestrator

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"time"

	appctx "assistant/src/context"
	"assistant/src/gateway"
	"assistant/src/orchestrator/controller"
	"assistant/src/orchestrator/safety"
	"assistant/src/orchestrator/session"
	"assistant/src/sessiontitle"
	"assistant/src/telemetry"

	"github.com/google/uuid"
)

// HITLDecisionRequester extends controller.HITLRequester to return the full user decision including transient secrets.
type HITLDecisionRequester interface {
	controller.HITLRequester
	RequestHITLDecision(ctx context.Context, req controller.HITLRequest) (gateway.HITLResponse, error)
}

const postTurnPersistenceTimeout = 3 * time.Second

// Host coordinates session lifecycle, SQLite persistence, and forwards turns to the Controller.
type Host struct {
	store       session.Store
	controller  *controller.Controller
	pendingHITL sync.Map

	// Context layer (src/context): session lifecycle, compaction, hydration.
	ctxStore appctx.SessionStore
	ctxSvc   *appctx.Service
	ctxCfg   appctx.Config

	// Session title rules (src/sessiontitle): instant unique naming + background refinement.
	titles *sessiontitle.Service
}

// HostConfig holds parameters for constructing the Host.
type HostConfig struct {
	Store             session.Store
	Controller        *controller.Controller
	ContextConfig     *appctx.Config
	ContextConfigPath string
	WorkspaceDir      string
}

// NewHost creates a new Host backed by a SQLite session store and an Orchestrator Controller.
func NewHost(cfg HostConfig) (*Host, error) {
	if cfg.Store == nil {
		return nil, ErrNilStore
	}

	var ctxCfg appctx.Config
	if cfg.ContextConfig != nil {
		ctxCfg = *cfg.ContextConfig
	} else {
		loaded, err := appctx.LoadConfig(cfg.ContextConfigPath)
		if err != nil {
			return nil, fmt.Errorf("load context config: %w", err)
		}
		ctxCfg = loaded
	}
	ctxStore := newSessionStoreAdapter(cfg.Store)

	h := &Host{
		store:      cfg.Store,
		controller: cfg.Controller,
		ctxStore:   ctxStore,
		ctxSvc:     appctx.NewService(ctxStore, ctxCfg),
		ctxCfg:     ctxCfg,
	}
	h.titles = sessiontitle.NewService(
		newSessionTitleRepository(cfg.Store),
		controllerTitleGenerator{controller: cfg.Controller},
		sessiontitle.Config{
			MaxTitleRunes: ctxCfg.Session.MaxTitleRunes,
			OnError: func(err error) {
				_, _ = fmt.Fprintf(os.Stderr, "Warning: %v\n", err)
			},
		},
	)

	if h.controller != nil {
		h.controller.SetHITLRequester(h)
	}

	return h, nil
}

// Close stops pending background session-title refinements.
func (h *Host) Close() {
	if h == nil {
		return
	}
	if h.titles != nil {
		h.titles.Close()
	}
}

// ReloadRouter refreshes fast-path agent routing aliases on the underlying controller.
func (h *Host) ReloadRouter() error {
	if h.controller == nil {
		return nil
	}
	return h.controller.ReloadRouter()
}

// SafetyMode exposes the active safety mode to the gateway turn-context logger.
func (h *Host) SafetyMode() string {
	if h == nil || h.controller == nil {
		return "supervised"
	}
	return h.controller.SafetyMode()
}

// ExecuteTurn handles the inbound turn lifecycle: session resolution, SQLite recording, and controller delegation.
func (h *Host) ExecuteTurn(
	ctx context.Context,
	req gateway.InboundTurnRequest,
	eventCh chan<- gateway.OutboundEvent,
) error {
	turnID := fmt.Sprintf("turn_%d_%s", time.Now().UnixMilli(), uuid.New().String()[:6])
	if trace := telemetry.TurnTraceFromContext(ctx); trace != nil {
		trace.SetTurnID(turnID)
		trace.UpdateLive(telemetry.LiveUpdate{At: time.Now().UTC(), Agent: "Host", Operation: "session_prepare"})
	}

	// 1. Resolve or create persistent session and assign its instant unique title.
	sessCtx, err := h.ctxSvc.CreateContext(ctx, req.SessionID, req.UserID, string(req.Channel), req.Prompt)
	if err != nil {
		return fmt.Errorf("session store failed: %w", err)
	}
	sess := toSessionSession(sessCtx)
	firstTurn := sess.MessageCount == 0
	initialTitle := sessiontitle.InitialTitle{
		Title: sess.Title,
		Auto:  sess.Title == sessiontitle.DeriveTitle(req.Prompt, h.ctxCfg.Session.MaxTitleRunes),
	}
	if assigned, titleErr := h.titles.AssignInitialTitle(ctx, sess.SessionID, req.Prompt); titleErr != nil {
		_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to assign initial session title: %v\n", titleErr)
	} else {
		initialTitle = assigned
		sess.Title = assigned.Title
	}
	sess = h.prepareSessionForTurn(ctx, sess, turnID, req.Prompt)

	// 2. Persist user message to SQLite
	var attachmentsJSON string
	if len(req.Attachments) > 0 {
		if rawAtt, serErr := json.Marshal(req.Attachments); serErr == nil {
			attachmentsJSON = string(rawAtt)
		}
	}
	userMsg := appctx.ChatMessage{
		SessionID:       sess.SessionID,
		TurnID:          turnID,
		Role:            "user",
		AgentName:       "user",
		Content:         req.Prompt,
		AttachmentsJSON: attachmentsJSON,
		CreatedAt:       time.Now().UTC(),
	}
	if err := h.ctxSvc.AppendTurn(ctx, sess.SessionID, userMsg); err != nil {
		return fmt.Errorf("failed to record user message: %w", err)
	}

	// 3. Load and hydrate conversation history with preserved session context
	sess = h.summarizeSession(ctx, sess)
	found, err := h.ctxSvc.FindContext(ctx, appctx.FindContextQuery{SessionID: sess.SessionID})
	if err != nil {
		return fmt.Errorf("failed to load session history: %w", err)
	}
	hydratedHistory := appctx.HydrateHistory(toContextSession(sess), found.Messages, appctx.HydrateOptions{
		CurrentPrompt:     req.Prompt,
		CurrentTurnID:     turnID,
		Deduplicate:       h.ctxCfg.Session.DeduplicateCurrentPrompt,
		PlannerWindowSize: h.ctxCfg.Planner.WindowSize,
	})

	targetAgent := req.TargetAgent
	if strings.TrimSpace(targetAgent) == "" && sess.ActiveAgent != "" && sess.ActiveAgent != "auto" {
		targetAgent = sess.ActiveAgent
	}

	// 4. Emit session verification status event
	eventCh <- gateway.OutboundEvent{
		SessionID: sess.SessionID,
		TraceID:   req.TraceID,
		Type:      gateway.EventStatusUpdate,
		AgentName: "Host",
		StatusMsg: "Session verified. Handing turn to Layer 2 Orchestrator Controller...",
	}

	channel := req.Channel
	if channel == "" {
		channel = sess.Channel
	}

	// 5. Construct execution context and forward to Controller
	turnCtx := controller.TurnContext{
		SessionID:           sess.SessionID,
		TurnID:              turnID,
		TraceID:             req.TraceID,
		Channel:             channel,
		Prompt:              req.Prompt,
		Attachments:         req.Attachments,
		TargetAgent:         targetAgent,
		Trigger:             req.Trigger,
		AllowedCapabilities: req.AllowedCapabilities,
		History:             toSessionMessages(hydratedHistory),
	}

	assistantReply, err := h.controller.Orchestrate(ctx, turnCtx, eventCh)
	if err != nil {
		return err
	}

	if ctx.Err() != nil && strings.TrimSpace(assistantReply) != "" {
		assistantReply = strings.TrimSpace(assistantReply) + "\n\n[Turn interrupted before completion]"
	}

	// 6. Persist assistant response and update preserved working context.
	if err := h.persistAssistantResponse(ctx, sess.SessionID, turnID, assistantReply); err != nil {
		return err
	}
	captureCtx, captureCancel := context.WithTimeout(context.WithoutCancel(ctx), postTurnPersistenceTimeout)
	if err := appctx.CapturePostTurnState(captureCtx, h.ctxStore, toContextSession(sess), turnID, req.Prompt, assistantReply, h.ctxCfg); err != nil {
		_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to capture post-turn context state: %v\n", err)
	}
	captureCancel()
	if firstTurn && initialTitle.Auto && strings.TrimSpace(req.Prompt) != "" {
		if err := h.titles.ScheduleRefinement(context.WithoutCancel(ctx), sess.SessionID, req.Prompt); err != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to schedule session title refinement: %v\n", err)
		}
	}
	return nil
}

// summarizeSession runs rolling compaction via the context layer, keeping
// the uncompacted session when compaction fails (historical host behavior:
// a compaction error must never fail the turn).
func (h *Host) summarizeSession(ctx context.Context, sess *session.Session) *session.Session {
	if sess == nil {
		return nil
	}
	updated, err := appctx.SummarizeContext(ctx, h.ctxStore, toContextSession(sess), h.ctxCfg)
	if err != nil || updated == nil {
		return sess
	}
	return toSessionSession(updated)
}

// prepareSessionForTurn stamps the turn ID and reactivates paused sessions.
// Title derivation moved to context.CreateContext.
func (h *Host) prepareSessionForTurn(ctx context.Context, sess *session.Session, turnID, _ string) *session.Session {
	if sess == nil {
		return nil
	}
	patch := session.SessionPatch{LastTurnID: &turnID}
	if sess.Status == session.SessionStatusPaused {
		active := session.SessionStatusActive
		patch.Status = &active
	}
	if updated, err := h.store.UpdateSession(ctx, sess.SessionID, patch); err == nil && updated != nil {
		return updated
	}
	return sess
}

// RequestHITL creates a persistent checkpoint in SQLite and alerts the client.
func (h *Host) RequestHITL(ctx context.Context, req controller.HITLRequest) (bool, error) {
	resp, err := h.RequestHITLDecision(ctx, req)
	return resp.Approved, err
}

// RequestHITLDecision creates a persistent checkpoint in SQLite, prompts the client, and returns the decision.
func (h *Host) RequestHITLDecision(ctx context.Context, req controller.HITLRequest) (gateway.HITLResponse, error) {
	requestID := fmt.Sprintf("req_%s", uuid.New().String())

	turnStateJSON := fmt.Sprintf(`{"turn_id":%q,"tool_name":%q}`, req.TurnID, req.ToolName)
	if req.Plan != nil {
		fullState := controller.CheckpointTurnState{
			SessionID:        req.SessionID,
			TurnID:           req.TurnID,
			SubtaskID:        req.SubtaskID,
			ToolName:         req.ToolName,
			ArgsJSON:         req.ArgsJSON,
			Plan:             req.Plan,
			CompletedOutputs: req.CompletedOutputs,
			TurnContext:      req.TurnContext,
		}
		if serialized, err := json.Marshal(fullState); err == nil {
			turnStateJSON = string(serialized)
		}
	}

	cp := appctx.Checkpoint{
		RequestID:       requestID,
		SessionID:       req.SessionID,
		Status:          appctx.CheckpointPendingApproval,
		TriggerType:     string(gateway.TriggerInteractive),
		TargetAgent:     "Manager",
		PendingToolName: req.ToolName,
		PendingToolArgs: req.ArgsJSON,
		TurnStateJSON:   turnStateJSON,
		CreatedAt:       time.Now().UTC(),
		UpdatedAt:       time.Now().UTC(),
	}
	if err := h.ctxSvc.SaveCheckpoint(ctx, cp); err != nil {
		return gateway.HITLResponse{}, fmt.Errorf("failed to save checkpoint: %w", err)
	}

	respCh := make(chan gateway.HITLResponse, 1)
	h.pendingHITL.Store(requestID, respCh)
	defer h.pendingHITL.Delete(requestID)

	reason := req.Reason
	if reason == "" {
		reason = fmt.Sprintf("Execution of %q requires human confirmation.", req.ToolName)
	}

	req.EventChan <- gateway.OutboundEvent{
		SessionID: req.SessionID,
		Type:      gateway.EventHITLRequest,
		AgentName: "Manager",
		HITL: &gateway.HITLApprovalPrompt{
			RequestID:        requestID,
			ToolName:         req.ToolName,
			Reason:           reason,
			ArgumentsJSON:    req.ArgsJSON,
			AvailableChoices: []string{"Approve", "Deny"},
			RequiresSecret:   req.RequiresSecret,
			SecretPrompt:     req.SecretPrompt,
		},
	}

	select {
	case <-ctx.Done():
		_ = h.ctxSvc.ResolveCheckpoint(context.Background(), requestID, appctx.CheckpointCancelled)
		return gateway.HITLResponse{}, ctx.Err()
	case resp := <-respCh:
		auditStatus := "HITL_APPROVED"
		if !resp.Approved {
			auditStatus = "HITL_REJECTED"
		}
		_ = h.store.RecordToolAudit(ctx, session.ToolAuditEntry{
			SessionID: req.SessionID,
			TurnID:    req.TurnID,
			ToolName:  req.ToolName,
			RiskLevel: string(safety.RiskHigh),
			Status:    auditStatus,
			CreatedAt: time.Now().UTC(),
		})
		return resp, nil
	}
}

// HasPendingHITL reports whether requestID is currently waiting in memory for an active turn.
func (h *Host) HasPendingHITL(requestID string) bool {
	_, loaded := h.pendingHITL.Load(requestID)
	return loaded
}

// ValidateCheckpointPending verifies that an HITL checkpoint exists and is still awaiting approval.
func (h *Host) ValidateCheckpointPending(ctx context.Context, requestID string) error {
	if h.HasPendingHITL(requestID) {
		return nil
	}
	cp, err := h.ctxSvc.GetCheckpoint(ctx, requestID)
	if err != nil {
		if errors.Is(err, session.ErrCheckpointNotFound) {
			return ErrPendingApprovalNotFound
		}
		return fmt.Errorf("failed to retrieve checkpoint %q: %w", requestID, err)
	}
	if cp.Status != appctx.CheckpointPendingApproval {
		return ErrPendingApprovalNotFound
	}
	return nil
}

// ResumeFromCheckpoint rehydrates execution from SQLite after a process reboot or resumes pending approval.
func (h *Host) ResumeFromCheckpoint(
	ctx context.Context,
	requestID string,
	approved bool,
	feedback string,
	eventCh chan<- gateway.OutboundEvent,
) error {
	// If the in-memory channel is active, delegate directly to SubmitHITLResponse
	if _, loaded := h.pendingHITL.Load(requestID); loaded {
		return h.SubmitHITLResponse(ctx, gateway.HITLResponse{
			RequestID:    requestID,
			Approved:     approved,
			UserFeedback: feedback,
			RespondedAt:  time.Now().UTC(),
		})
	}

	// Process reboot / offline checkpoint: query SQLite
	cp, err := h.ctxSvc.GetCheckpoint(ctx, requestID)
	if err != nil {
		if errors.Is(err, session.ErrCheckpointNotFound) {
			return ErrPendingApprovalNotFound
		}
		return fmt.Errorf("failed to retrieve checkpoint %q: %w", requestID, err)
	}
	if cp.Status != appctx.CheckpointPendingApproval {
		return ErrPendingApprovalNotFound
	}

	auditStatus := "HITL_APPROVED"
	newStatus := appctx.CheckpointResumed
	if !approved {
		auditStatus = "HITL_REJECTED"
		newStatus = appctx.CheckpointCancelled
	}

	_ = h.ctxSvc.ResolveCheckpoint(ctx, requestID, newStatus)
	_ = h.store.RecordToolAudit(ctx, session.ToolAuditEntry{
		SessionID: cp.SessionID,
		TurnID:    requestID,
		ToolName:  cp.PendingToolName,
		RiskLevel: string(safety.RiskHigh),
		Status:    auditStatus,
		CreatedAt: time.Now().UTC(),
	})

	if !approved {
		declineMsg := fmt.Sprintf("Action for %q was declined by user.", cp.PendingToolName)
		_ = h.persistAssistantResponse(ctx, cp.SessionID, requestID, declineMsg)
		if eventCh != nil {
			eventCh <- gateway.OutboundEvent{
				SessionID: cp.SessionID,
				TurnID:    requestID,
				Type:      gateway.EventTurnError,
				Phase:     gateway.PhaseFailed,
				AgentName: cp.TargetAgent,
				Timestamp: time.Now().UTC(),
				Error:     declineMsg,
			}
		}
		return nil
	}

	var state controller.CheckpointTurnState
	if err := json.Unmarshal([]byte(cp.TurnStateJSON), &state); err != nil {
		return fmt.Errorf("failed to parse turn state from checkpoint: %w", err)
	}

	if state.Plan == nil || state.TurnContext == nil || h.controller == nil {
		return errors.New("cannot rehydrate DAG: incomplete checkpoint turn state or nil controller")
	}

	state.TurnContext.PreApprovedSubtaskID = state.SubtaskID
	state.TurnContext.PreApprovedTool = state.ToolName

	type resumeResult struct {
		reply string
		err   error
	}
	// Hold terminal completion until the resumed assistant reply is persisted so
	// observers reacting to EventTurnComplete never race ahead of SQLite history.
	localCh := make(chan gateway.OutboundEvent, 64)
	resultCh := make(chan resumeResult, 1)
	go func() {
		reply, err := h.controller.ResumeDAG(ctx, state, localCh)
		close(localCh)
		resultCh <- resumeResult{reply: reply, err: err}
	}()

	var heldComplete *gateway.OutboundEvent
	for ev := range localCh {
		if ev.Type == gateway.EventTurnComplete {
			copied := ev
			heldComplete = &copied
			continue
		}
		if eventCh != nil {
			eventCh <- ev
		}
	}
	result := <-resultCh
	if result.err != nil {
		return result.err
	}
	persistErr := h.persistAssistantResponse(ctx, cp.SessionID, state.TurnID, result.reply)
	if heldComplete != nil && eventCh != nil {
		eventCh <- *heldComplete
	}
	return persistErr
}

// SubmitHITLResponse resolves a pending approval and resumes execution.
func (h *Host) SubmitHITLResponse(ctx context.Context, resp gateway.HITLResponse) error {
	chRaw, loaded := h.pendingHITL.LoadAndDelete(resp.RequestID)
	if !loaded {
		return h.ResumeFromCheckpoint(ctx, resp.RequestID, resp.Approved, resp.UserFeedback, nil)
	}

	ch, ok := chRaw.(chan gateway.HITLResponse)
	if !ok {
		return errors.New("internal error: invalid HITL channel type in registry")
	}

	status := appctx.CheckpointResumed
	if !resp.Approved {
		status = appctx.CheckpointCancelled
	}
	_ = h.ctxSvc.ResolveCheckpoint(ctx, resp.RequestID, status)

	select {
	case ch <- resp:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (h *Host) persistAssistantResponse(ctx context.Context, sessionID, turnID, content string) error {
	if content == "" {
		return nil
	}
	persistCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), postTurnPersistenceTimeout)
	defer cancel()
	return h.ctxSvc.AppendTurn(persistCtx, sessionID, appctx.ChatMessage{
		SessionID: sessionID,
		TurnID:    turnID,
		Role:      "assistant",
		AgentName: "Manager",
		Content:   content,
		CreatedAt: time.Now().UTC(),
	})
}
