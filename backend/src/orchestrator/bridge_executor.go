package orchestrator

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"assistant/src/bridge/protocol"
	"assistant/src/bridge/supervisor"
	"assistant/src/gateway"
	"assistant/src/orchestrator/controller"
	"assistant/src/orchestrator/planner"
	"assistant/src/orchestrator/session"
	"assistant/src/telemetry"
)

type turnBridge interface {
	IsRunning() bool
	StartTurnWithOptions(ctx context.Context, sessionID, turnID string, payload *protocol.StartTurnPayload, opts supervisor.TurnOptions) (*supervisor.TurnHandle, error)
}

// BridgeTurnExecutor implements TurnExecutor by delegating execution across the Layer 4 Bridge to Python.
type BridgeTurnExecutor struct {
	bridge turnBridge
}

// NewBridgeTurnExecutor wraps a running Supervisor as an orchestrator TurnExecutor.
func NewBridgeTurnExecutor(s *supervisor.Supervisor) *BridgeTurnExecutor {
	return newBridgeTurnExecutorWithBridge(s)
}

func newBridgeTurnExecutorWithBridge(b turnBridge) *BridgeTurnExecutor {
	return &BridgeTurnExecutor{bridge: b}
}

// Execute transmits the turn to the Python cognitive plane and streams outbound gateway events.
func (b *BridgeTurnExecutor) Execute(ctx context.Context, input TurnExecutionInput, eventCh chan<- gateway.OutboundEvent) (retErr error) {
	startedAt := time.Now().UTC()
	trace := telemetry.TurnTraceFromContext(ctx)
	defer func() {
		if trace == nil {
			return
		}
		status := telemetry.SpanStatusOK
		errText := ""
		if retErr != nil {
			status = telemetry.SpanStatusError
			errText = retErr.Error()
		} else if ctx.Err() != nil {
			status = telemetry.SpanStatusCancelled
			errText = ctx.Err().Error()
		}
		trace.RecordSpan(telemetry.Span{
			Kind:       telemetry.SpanKindBridge,
			Component:  "bridge",
			Agent:      input.Decision.TargetAgent,
			Operation:  "worker_turn",
			StartedAt:  startedAt,
			DurationMs: time.Since(startedAt).Milliseconds(),
			Status:     status,
			Error:      errText,
		})
	}()

	if b.bridge == nil {
		return fmt.Errorf("layer 4 bridge supervisor is not configured")
	}

	var hitlWg sync.WaitGroup
	opts := supervisor.TurnOptions{
		ConfirmationHandler:   buildToolConfirmationHandler(input, eventCh, &hitlWg),
		ManagerConsultHandler: b.buildManagerConsultHandler(input, eventCh),
		TelemetryHandler:      b.buildTurnTelemetryHandler(ctx, input),
	}

	payload := b.buildStartTurnPayload(input)
	handle, err := b.bridge.StartTurnWithOptions(ctx, input.SessionID, input.TurnID, payload, opts)
	if err != nil {
		emitTurnError(eventCh, input, err.Error())
		return fmt.Errorf("failed to start bridge turn: %w", err)
	}

	var hadTokens atomic.Bool
	var streamWg sync.WaitGroup
	forwardBridgeStreams(handle, input, eventCh, &streamWg, &hadTokens)

	complete, execErr := awaitTurnCompletion(ctx, handle)
	streamWg.Wait()
	hitlWg.Wait()

	if execErr != nil {
		emitTurnError(eventCh, input, execErr.Error())
		return execErr
	}

	emitConfirmationFallbackToken(eventCh, input, complete, hadTokens.Load())

	eventCh <- gateway.OutboundEvent{
		SessionID: input.SessionID,
		TraceID:   input.TraceID,
		Type:      gateway.EventTurnComplete,
		AgentName: input.Decision.TargetAgent,
	}
	return nil
}

func forwardBridgeStreams(
	handle *supervisor.TurnHandle,
	input TurnExecutionInput,
	eventCh chan<- gateway.OutboundEvent,
	wg *sync.WaitGroup,
	hadTokens *atomic.Bool,
) {
	wg.Add(4)

	go func() {
		defer wg.Done()
		for token := range handle.Tokens() {
			if token != "" {
				hadTokens.Store(true)
			}
			eventCh <- gateway.OutboundEvent{
				SessionID: input.SessionID,
				TraceID:   input.TraceID,
				Type:      gateway.EventTokenChunk,
				AgentName: input.Decision.TargetAgent,
				TextDelta: token,
			}
		}
	}()

	go func() {
		defer wg.Done()
		for thought := range handle.Thoughts() {
			eventCh <- gateway.OutboundEvent{
				SessionID: input.SessionID,
				TraceID:   input.TraceID,
				Type:      gateway.EventThoughtChunk,
				AgentName: input.Decision.TargetAgent,
				TextDelta: thought,
			}
		}
	}()

	go func() {
		defer wg.Done()
		for tc := range handle.ToolCalls() {
			argsBytes, _ := json.Marshal(tc.Arguments)
			eventCh <- gateway.OutboundEvent{
				SessionID: input.SessionID,
				TraceID:   input.TraceID,
				Type:      gateway.EventToolCall,
				AgentName: input.Decision.TargetAgent,
				StatusMsg: fmt.Sprintf("Executing tool %s...", tc.ToolName),
				ToolCall: &gateway.ToolCallInfo{
					CallID:         tc.CallID,
					ToolName:       tc.ToolName,
					Arguments:      tc.Arguments,
					ArgsJSON:       string(argsBytes),
					IdempotencyKey: tc.IdempotencyKey,
				},
			}
		}
	}()

	go func() {
		defer wg.Done()
		for tr := range handle.ToolResults() {
			statusMsg := fmt.Sprintf("Tool %s completed (%dms)", tr.ToolName, tr.DurationMs)
			if tr.IsError {
				statusMsg = fmt.Sprintf("Tool %s failed (%dms)", tr.ToolName, tr.DurationMs)
			}
			eventCh <- gateway.OutboundEvent{
				SessionID: input.SessionID,
				TraceID:   input.TraceID,
				Type:      gateway.EventToolResult,
				AgentName: input.Decision.TargetAgent,
				StatusMsg: statusMsg,
				ToolResult: &gateway.ToolResultInfo{
					CallID:       tr.CallID,
					ToolName:     tr.ToolName,
					ExitCode:     tr.ExitCode,
					Output:       tr.Output,
					ArtifactPath: tr.ArtifactPath,
					DurationMs:   tr.DurationMs,
					IsError:      tr.IsError,
				},
			}
		}
	}()
}

func awaitTurnCompletion(ctx context.Context, handle *supervisor.TurnHandle) (*protocol.TurnCompletePayload, error) {
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case err := <-handle.Errors():
		return nil, err
	case complete := <-handle.Complete():
		if complete == nil {
			return nil, nil
		}
		return complete, turnCompletionError(complete)
	}
}

// turnCompletionError classifies non-success terminal worker statuses so they are
// never reported as completed subtasks.
func turnCompletionError(complete *protocol.TurnCompletePayload) error {
	if complete == nil {
		return nil
	}
	switch complete.Status {
	case "", "success", "waiting_for_user_confirmation":
		return nil
	case "cancelled":
		return context.Canceled
	case "paused_budget":
		return fmt.Errorf(
			"paused_budget: %s",
			completionDetail(complete.FinalResponse, "token budget reached; subtask paused for continuation"),
		)
	case "stuck_loop":
		return fmt.Errorf(
			"stuck_loop: %s",
			completionDetail(complete.FinalResponse, "worker stopped because a loop/stall was detected"),
		)
	case "error", "failed", "max_iterations_reached":
		return fmt.Errorf("%s", completionDetail(complete.FinalResponse, complete.Status))
	default:
		return nil
	}
}

func completionDetail(finalResponse, fallback string) string {
	if strings.TrimSpace(finalResponse) != "" {
		return finalResponse
	}
	return fallback
}

func emitTurnError(eventCh chan<- gateway.OutboundEvent, input TurnExecutionInput, errMsg string) {
	eventCh <- gateway.OutboundEvent{
		SessionID: input.SessionID,
		TraceID:   input.TraceID,
		Type:      gateway.EventTurnError,
		AgentName: input.Decision.TargetAgent,
		TextDelta: errMsg,
		Error:     errMsg,
	}
}

func emitConfirmationFallbackToken(
	eventCh chan<- gateway.OutboundEvent,
	input TurnExecutionInput,
	complete *protocol.TurnCompletePayload,
	hadTokens bool,
) {
	if hadTokens || complete == nil || complete.Status != "waiting_for_user_confirmation" {
		return
	}
	if strings.TrimSpace(complete.FinalResponse) == "" {
		return
	}
	eventCh <- gateway.OutboundEvent{
		SessionID: input.SessionID,
		TraceID:   input.TraceID,
		Type:      gateway.EventTokenChunk,
		AgentName: input.Decision.TargetAgent,
		TextDelta: complete.FinalResponse,
	}
}

func buildToolConfirmationHandler(
	input TurnExecutionInput,
	eventCh chan<- gateway.OutboundEvent,
	hitlWg *sync.WaitGroup,
) supervisor.ToolConfirmationHandler {
	var preApprovalConsumed atomic.Bool
	return func(ctx context.Context, req supervisor.ToolConfirmationRequest) (supervisor.ToolConfirmationDecision, error) {
		if input.Trigger == gateway.TriggerAutonomous || input.HITLRequester == nil {
			return supervisor.ToolConfirmationDecision{}, nil
		}
		if !req.RequiresSecret && input.PreApprovedTool != "" &&
			strings.EqualFold(req.ToolName, input.PreApprovedTool) &&
			preApprovalConsumed.CompareAndSwap(false, true) {
			return supervisor.ToolConfirmationDecision{Approved: true}, nil
		}

		hitlWg.Add(1)
		defer hitlWg.Done()

		emitPhaseChange(ctx, eventCh, input, req.ToolName, gateway.PhaseWaitingApproval,
			fmt.Sprintf("Pausing execution. Tool %s requires human approval.", req.ToolName))

		hitlReq := buildBridgeHITLRequest(input, req, eventCh)

		decision, err := requestToolDecision(ctx, input.HITLRequester, hitlReq)
		if err != nil || !decision.Approved {
			return supervisor.ToolConfirmationDecision{}, err
		}

		emitPhaseChange(ctx, eventCh, input, req.ToolName, gateway.PhaseExecuting,
			fmt.Sprintf("Human approval granted. Resuming %s execution.", req.ToolName))
		return decision, nil
	}
}

func buildBridgeHITLRequest(
	input TurnExecutionInput,
	req supervisor.ToolConfirmationRequest,
	eventCh chan<- gateway.OutboundEvent,
) controller.HITLRequest {
	target := strings.TrimSpace(input.Decision.TargetAgent)
	if target == "" {
		target = "system"
	}
	resumablePlan := &planner.TaskPlan{
		PlanID:      fmt.Sprintf("resume_%s", input.TurnID),
		PrimaryGoal: input.Prompt,
		SubTasks: []planner.SubTask{
			{
				ID:             "task_1",
				Description:    input.Prompt,
				AssignedWorker: target,
				AssignedAgent:  target,
				Status:         planner.StatusPending,
			},
		},
	}
	turnCtx := &controller.TurnContext{
		SessionID:           input.SessionID,
		TurnID:              input.TurnID,
		TraceID:             input.TraceID,
		Channel:             input.Channel,
		Prompt:              input.Prompt,
		Attachments:         input.Attachments,
		TargetAgent:         target,
		Trigger:             input.Trigger,
		AllowedCapabilities: input.AllowedCaps,
		History:             input.History,
	}
	hitlReq := controller.HITLRequest{
		SessionID:      input.SessionID,
		TurnID:         input.TurnID,
		SubtaskID:      "task_1",
		ToolName:       req.ToolName,
		Reason:         formatConfirmationReason(req),
		ArgsJSON:       req.ArgsJSON,
		RequiresSecret: req.RequiresSecret,
		EventChan:      eventCh,
		Plan:           resumablePlan,
		TurnContext:    turnCtx,
	}
	if req.RequiresSecret {
		hitlReq.SecretPrompt = "Enter sudo password"
	}
	return hitlReq
}

func requestToolDecision(ctx context.Context, requester controller.HITLRequester, req controller.HITLRequest) (supervisor.ToolConfirmationDecision, error) {
	if decider, ok := requester.(HITLDecisionRequester); ok {
		resp, err := decider.RequestHITLDecision(ctx, req)
		return supervisor.ToolConfirmationDecision{
			Approved: resp.Approved,
			Secret:   resp.Secret,
		}, err
	}
	approved, err := requester.RequestHITL(ctx, req)
	return supervisor.ToolConfirmationDecision{Approved: approved}, err
}

func emitPhaseChange(
	ctx context.Context,
	eventCh chan<- gateway.OutboundEvent,
	input TurnExecutionInput,
	agentName string,
	phase gateway.ExecutionPhase,
	statusMsg string,
) {
	if agentName == "" {
		agentName = input.Decision.TargetAgent
	}
	select {
	case eventCh <- gateway.OutboundEvent{
		SessionID: input.SessionID,
		TurnID:    input.TurnID,
		TraceID:   input.TraceID,
		Type:      gateway.EventPhaseChange,
		Phase:     phase,
		AgentName: agentName,
		Timestamp: time.Now().UTC(),
		StatusMsg: statusMsg,
	}:
	case <-ctx.Done():
	}
}

func formatConfirmationReason(req supervisor.ToolConfirmationRequest) string {
	reason := strings.TrimSpace(req.Reason)
	cmd := strings.TrimSpace(req.Command)
	if reason != "" && cmd != "" {
		return fmt.Sprintf("%s (command: %s)", reason, cmd)
	}
	if reason != "" {
		return reason
	}
	if cmd != "" {
		return fmt.Sprintf("Command requires human confirmation: %s", cmd)
	}
	return fmt.Sprintf("Execution of %q requires human confirmation.", req.ToolName)
}

func toProtocolAttachments(items []gateway.MediaAttachment) []protocol.MediaAttachment {
	if len(items) == 0 {
		return nil
	}
	res := make([]protocol.MediaAttachment, 0, len(items))
	for _, item := range items {
		res = append(res, protocol.MediaAttachment{
			Path:     item.Path,
			MimeType: item.MimeType,
			Filename: item.Filename,
			URL:      item.URL,
		})
	}
	return res
}

func (b *BridgeTurnExecutor) buildStartTurnPayload(input TurnExecutionInput) *protocol.StartTurnPayload {
	chatMessages := make([]protocol.ChatMessage, 0, len(input.History))
	for _, m := range input.History {
		var msgAttachments []protocol.MediaAttachment
		if m.AttachmentsJSON != "" {
			var parsed []gateway.MediaAttachment
			if err := json.Unmarshal([]byte(m.AttachmentsJSON), &parsed); err == nil {
				msgAttachments = toProtocolAttachments(parsed)
			}
		}
		chatMessages = append(chatMessages, protocol.ChatMessage{
			Role:        string(m.Role),
			Content:     m.Content,
			Attachments: msgAttachments,
		})
	}

	target := input.Decision.TargetAgent
	if target == "" {
		target = "system"
	}

	turnCtx := map[string]any{
		"trace_id": input.TraceID,
		"trigger":  string(input.Trigger),
	}
	if input.Channel != "" {
		turnCtx["channel"] = string(input.Channel)
	}

	return &protocol.StartTurnPayload{
		TargetAgent: target,
		Prompt:      input.Prompt,
		Messages:    chatMessages,
		Attachments: toProtocolAttachments(input.Attachments),
		Context:     turnCtx,
	}
}

// ConvertToSessionMessages translates raw history to session.ChatMessage.
func ConvertToSessionMessages(msgs []protocol.ChatMessage) []session.ChatMessage {
	res := make([]session.ChatMessage, 0, len(msgs))
	for _, m := range msgs {
		res = append(res, session.ChatMessage{
			Role:    m.Role,
			Content: m.Content,
		})
	}
	return res
}
