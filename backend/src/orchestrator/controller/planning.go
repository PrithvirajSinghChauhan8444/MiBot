package controller

import (
	"context"
	"fmt"
	"strings"
	"time"

	"assistant/src/gateway"
	"assistant/src/orchestrator/planner"
	"assistant/src/orchestrator/router"
	"assistant/src/telemetry"
)

func (c *Controller) resolvePlan(
	ctx context.Context,
	turn TurnContext,
	eventCh chan<- gateway.OutboundEvent,
) (*planner.TaskPlan, string, error) {
	trace := telemetry.TurnTraceFromContext(ctx)
	planningStart := time.Now().UTC()

	if plan, ok := c.tryFastPathPlan(turn, eventCh); ok {
		if trace != nil {
			trace.RecordSpan(telemetry.Span{
				Kind:       telemetry.SpanKindPhase,
				Component:  "controller",
				Operation:  "planning",
				StartedAt:  planningStart,
				DurationMs: time.Since(planningStart).Milliseconds(),
				Status:     telemetry.SpanStatusOK,
				Attributes: map[string]any{"route": "fast_path"},
			})
		}
		return plan, "", nil
	}

	c.emitPlanningStarted(turn, eventCh)
	plan, directReply, err := c.planTurn(ctx, turn, eventCh)
	if err != nil {
		if trace != nil {
			trace.RecordSpan(telemetry.Span{
				Kind:       telemetry.SpanKindPhase,
				Component:  "controller",
				Operation:  "planning",
				StartedAt:  planningStart,
				DurationMs: time.Since(planningStart).Milliseconds(),
				Status:     telemetry.SpanStatusError,
				Error:      err.Error(),
			})
		}
		emitPlanningFailure(turn, err, eventCh)
		c.storePlanningRetryState(turn)
		return nil, "", fmt.Errorf("manager planning failed: %w", err)
	}
	if trace != nil {
		trace.RecordSpan(telemetry.Span{
			Kind:       telemetry.SpanKindPhase,
			Component:  "controller",
			Operation:  "planning",
			StartedAt:  planningStart,
			DurationMs: time.Since(planningStart).Milliseconds(),
			Status:     telemetry.SpanStatusOK,
		})
	}
	c.clearRetryState(turn.SessionID)
	return plan, directReply, nil
}

func (c *Controller) tryFastPathPlan(turn TurnContext, eventCh chan<- gateway.OutboundEvent) (*planner.TaskPlan, bool) {
	if c.taskRouter == nil {
		return nil, false
	}
	decision := c.taskRouter.Resolve(gateway.InboundTurnRequest{
		TargetAgent: turn.TargetAgent,
		Prompt:      turn.Prompt,
	})
	if decision.Type != router.RouteFastPath {
		return nil, false
	}

	eventCh <- gateway.OutboundEvent{
		SessionID: turn.SessionID,
		TurnID:    turn.TurnID,
		TraceID:   turn.TraceID,
		Type:      gateway.EventStatusUpdate,
		AgentName: "Router",
		Timestamp: time.Now().UTC(),
		StatusMsg: fmt.Sprintf("Fast-path routing directly to @%s...", decision.TargetAgent),
	}
	return buildFastPathPlan(decision), true
}

func buildFastPathPlan(decision router.RouteDecision) *planner.TaskPlan {
	return &planner.TaskPlan{
		PrimaryGoal: decision.Prompt,
		SubTasks: []planner.SubTask{
			{
				ID:               "task_1",
				Description:      decision.Prompt,
				AssignedWorker:   decision.TargetAgent,
				AssignedAgent:    decision.TargetAgent,
				DependsOn:        []string{},
				Status:           planner.StatusPending,
				ConfidenceScore:  1.0,
				ConfidenceReason: "Direct fast-path routing",
			},
		},
	}
}

func (c *Controller) planTurn(
	ctx context.Context,
	turn TurnContext,
	eventCh chan<- gateway.OutboundEvent,
) (*planner.TaskPlan, string, error) {
	contextData := make(map[string]interface{})
	if turn.Channel != "" {
		contextData["channel"] = string(turn.Channel)
	}
	if turn.TargetAgent != "" && turn.TargetAgent != "auto" {
		contextData["user_hinted_target"] = turn.TargetAgent
	}
	if len(contextData) == 0 {
		contextData = nil
	}

	var streamed strings.Builder
	emitManagerText := func(delta string) {
		if delta == "" {
			return
		}
		streamed.WriteString(delta)
		eventCh <- gateway.OutboundEvent{
			SessionID: turn.SessionID,
			TurnID:    turn.TurnID,
			TraceID:   turn.TraceID,
			Type:      gateway.EventTokenChunk,
			AgentName: "Manager",
			Timestamp: time.Now().UTC(),
			TextDelta: delta,
		}
	}
	onText := emitManagerText

	response, err := c.manager.Respond(ctx, turn.SessionID, turn.TurnID, turn.Prompt, contextData, turn.History, onText)
	if err != nil || response == nil {
		return nil, "", fmt.Errorf("manager returned nil or error: %w", err)
	}
	if trace := telemetry.TurnTraceFromContext(ctx); trace != nil {
		for i := range response.Telemetry {
			record := response.Telemetry[i]
			if record.Agent == "" {
				record.Agent = "manager"
			}
			if record.Component == "" {
				record.Component = "manager"
			}
			record.Operation = "planning"
			trace.RecordModelCall(record)
		}
	}
	if response.Plan != nil {
		ack := strings.TrimSpace(streamed.String())
		if ack == "" {
			emitManagerText("On it — working through the steps now.\n\n")
		} else if !strings.HasSuffix(streamed.String(), "\n") {
			emitManagerText("\n\n")
		}
		return response.Plan, "", nil
	}
	reply := strings.TrimSpace(streamed.String())
	if reply == "" {
		reply = strings.TrimSpace(response.Reply)
	}
	if reply == "" {
		return nil, "", fmt.Errorf("manager returned neither a task plan nor a direct reply")
	}
	return nil, reply, nil
}

func (c *Controller) emitPlanningStarted(turn TurnContext, eventCh chan<- gateway.OutboundEvent) {
	now := time.Now().UTC()
	eventCh <- gateway.OutboundEvent{
		SessionID: turn.SessionID,
		TurnID:    turn.TurnID,
		TraceID:   turn.TraceID,
		Type:      gateway.EventPhaseChange,
		Phase:     gateway.PhasePlanning,
		AgentName: "Manager",
		Timestamp: now,
		StatusMsg: "Entering Planning phase. Decomposing user request...",
	}
	eventCh <- gateway.OutboundEvent{
		SessionID: turn.SessionID,
		TurnID:    turn.TurnID,
		TraceID:   turn.TraceID,
		Type:      gateway.EventStatusUpdate,
		AgentName: "Manager",
		Timestamp: now,
		StatusMsg: "Decomposing user request into actionable TaskPlan DAG...",
	}
}

func emitPlanningFailure(turn TurnContext, err error, eventCh chan<- gateway.OutboundEvent) {
	now := time.Now().UTC()
	eventCh <- gateway.OutboundEvent{
		SessionID: turn.SessionID,
		TurnID:    turn.TurnID,
		TraceID:   turn.TraceID,
		Type:      gateway.EventPlanDiagnostic,
		AgentName: "Manager",
		Timestamp: now,
		StatusMsg: fmt.Sprintf("Planning diagnostic: %v", err),
		Diagnostic: &gateway.PlanDiagnosticInfo{
			Goal:              turn.Prompt,
			Reason:            fmt.Sprintf("Manager planning failed: %v", err),
			FallbackTriggered: false,
			Error:             err.Error(),
		},
	}
	eventCh <- gateway.OutboundEvent{
		SessionID: turn.SessionID,
		TurnID:    turn.TurnID,
		TraceID:   turn.TraceID,
		Type:      gateway.EventPhaseChange,
		Phase:     gateway.PhaseFailed,
		AgentName: "Manager",
		Timestamp: now,
		StatusMsg: "Planning failed.",
	}
}

func (c *Controller) emitPlanEvents(
	turn TurnContext,
	plan *planner.TaskPlan,
	eventCh chan<- gateway.OutboundEvent,
) {
	subtaskItems := make([]gateway.SubtaskItemInfo, len(plan.SubTasks))
	for i, st := range plan.SubTasks {
		subtaskItems[i] = gateway.SubtaskItemInfo{
			ID:               st.ID,
			Description:      st.Description,
			AssignedWorker:   st.GetWorker(),
			DependsOn:        st.DependsOn,
			Status:           string(st.Status),
			ConfidenceScore:  st.ConfidenceScore,
			ConfidenceReason: st.ConfidenceReason,
			InputContext:     st.InputContext,
		}
	}

	now := time.Now().UTC()
	eventCh <- gateway.OutboundEvent{
		SessionID: turn.SessionID,
		TurnID:    turn.TurnID,
		TraceID:   turn.TraceID,
		Type:      gateway.EventPlanCreated,
		AgentName: "Manager",
		Timestamp: now,
		Plan: &gateway.PlanInfo{
			PlanID:      plan.PlanID,
			PrimaryGoal: plan.PrimaryGoal,
			SubTasks:    subtaskItems,
		},
	}

	emitPlanThought(turn.SessionID, turn.TraceID, plan, eventCh)

	eventCh <- gateway.OutboundEvent{
		SessionID: turn.SessionID,
		TurnID:    turn.TurnID,
		TraceID:   turn.TraceID,
		Type:      gateway.EventThoughtComplete,
		AgentName: "Manager",
		Timestamp: time.Now().UTC(),
		StatusMsg: "Manager planning completed. Beginning task execution.",
	}
}

func emitPlanThought(sessionID, traceID string, plan *planner.TaskPlan, eventCh chan<- gateway.OutboundEvent) {
	planSummary := make([]string, 0, len(plan.SubTasks))
	for _, st := range plan.SubTasks {
		planSummary = append(planSummary, fmt.Sprintf("%s (@%s)", st.ID, st.GetWorker()))
	}

	eventCh <- gateway.OutboundEvent{
		SessionID: sessionID,
		TraceID:   traceID,
		Type:      gateway.EventThoughtChunk,
		AgentName: "Manager",
		TextDelta: fmt.Sprintf("Manager planned %d subtasks: [%s]", len(plan.SubTasks), strings.Join(planSummary, ", ")),
	}
}
