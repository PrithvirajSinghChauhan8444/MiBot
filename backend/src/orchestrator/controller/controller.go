package controller

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	"assistant/src/gateway"
	"assistant/src/orchestrator/planner"
	"assistant/src/orchestrator/router"
	"assistant/src/orchestrator/safety"
	"assistant/src/orchestrator/scheduler"
	"assistant/src/telemetry"
)

// Controller coordinates cognitive planning, DAG execution, safety gating, and response synthesis.
type Controller struct {
	manager          *planner.ManagerAgent
	gatekeeper       *safety.Gatekeeper
	executor         TurnExecutor
	spillover        OutputSpillover
	hitlRequester    HITLRequester
	taskRouter       *router.TaskRouter
	activeDAGs       sync.Map // sessionID -> *activeDAGContext
	interceptors     sync.Map // id -> TaskInterceptor
	retryStates      sync.Map // sessionID -> *CheckpointTurnState
	agentsConfigPath string
	telemetry        telemetry.Recorder
}

// New initializes a Controller with safe defaults for omitted dependencies.
func New(cfg Config) *Controller {
	gk := cfg.Gatekeeper
	if gk == nil {
		gk = safety.NewGatekeeper()
	}

	mgr := cfg.Manager
	if mgr == nil {
		mgr = planner.NewManagerAgent(nil, nil, cfg.PromptFilePath)
	}
	telemetryEnabled := cfg.Telemetry != nil
	if _, isNoop := cfg.Telemetry.(telemetry.NoopRecorder); isNoop {
		telemetryEnabled = false
	}
	mgr.SetTelemetryEnabled(telemetryEnabled)

	agentsCfgPath := cfg.AgentsConfigPath
	if agentsCfgPath == "" {
		agentsCfgPath = "config/agents.json"
	}

	return &Controller{
		manager:          mgr,
		gatekeeper:       gk,
		executor:         cfg.Executor,
		spillover:        cfg.Spillover,
		hitlRequester:    cfg.HITLRequester,
		taskRouter:       router.NewTaskRouterWithConfig(agentsCfgPath, ""),
		agentsConfigPath: agentsCfgPath,
		telemetry:        cfg.Telemetry,
	}
}

// SetHITLRequester binds the host approval handler to the controller.
func (c *Controller) SetHITLRequester(requester HITLRequester) {
	c.hitlRequester = requester
}

// SafetyMode returns the active safety/working mode for observability logging.
func (c *Controller) SafetyMode() string {
	if c == nil || c.gatekeeper == nil {
		return string(safety.ModeSupervised)
	}
	return string(c.gatekeeper.Mode())
}

// GenerateSessionTitle delegates title refinement to the manager's configured LLM.
func (c *Controller) GenerateSessionTitle(ctx context.Context, prompt string) (string, error) {
	if c.manager == nil {
		return "", errors.New("manager planner is unavailable")
	}
	return c.manager.GenerateSessionTitle(ctx, prompt)
}

// ReloadRouter refreshes fast-path agent routing aliases from config/agents.json.
func (c *Controller) ReloadRouter() error {
	if c.taskRouter == nil {
		return nil
	}
	return c.taskRouter.Reload()
}

// RegisterTaskInterceptor binds an interceptor to subtask execution hooks.
func (c *Controller) RegisterTaskInterceptor(id string, interceptor TaskInterceptor) {
	if id != "" && interceptor != nil {
		c.interceptors.Store(id, interceptor)
	}
}

// UnregisterTaskInterceptor unbinds an interceptor by ID.
func (c *Controller) UnregisterTaskInterceptor(id string) {
	c.interceptors.Delete(id)
}

// Orchestrate executes the cognitive planning and DAG execution lifecycle for a new turn.
func (c *Controller) Orchestrate(
	ctx context.Context,
	turn TurnContext,
	eventCh chan<- gateway.OutboundEvent,
) (string, error) {
	startTime := time.Now()
	ctx = c.ensureTurnTrace(ctx, turn)

	plan, directReply, err := c.resolvePlan(ctx, turn, eventCh)
	if err != nil {
		if trace := telemetry.TurnTraceFromContext(ctx); trace != nil {
			trace.Finish(telemetry.TurnFinish{
				Status: telemetry.SpanStatusError,
				Route:  turn.TargetAgent,
				Error:  err.Error(),
			})
		}
		return "", err
	}

	if plan == nil {
		duration := time.Since(startTime).Milliseconds()
		trace := telemetry.TurnTraceFromContext(ctx)
		summary := finishTurnTrace(trace, telemetry.TurnFinish{
			Status: telemetry.SpanStatusOK,
			Route:  turn.TargetAgent,
		})
		emitTurnCompletion(turn, directReply, "Turn completed successfully.", duration, false, summary, eventCh)
		return directReply, nil
	}

	c.appendTerminalSummarizerIfEnabled(plan, turn)
	c.emitPlanEvents(turn, plan, eventCh)

	sched := newParallelScheduler(plan)
	accumulator := &StringAccumulator{}

	c.emitExecutionStarted(turn, len(plan.SubTasks), false, eventCh)
	finalResponse := c.runDAGAndFinalize(ctx, sched, turn, accumulator, "Turn completed successfully.", startTime, eventCh)
	return finalResponse, nil
}

func (c *Controller) ensureTurnTrace(ctx context.Context, turn TurnContext) context.Context {
	if telemetry.TurnTraceFromContext(ctx) != nil || c.telemetry == nil {
		return ctx
	}
	trace := c.telemetry.StartTurn(ctx, telemetry.TurnStart{
		TraceID:   turn.TraceID,
		SessionID: turn.SessionID,
		Channel:   string(turn.Channel),
		Route:     turn.TargetAgent,
	})
	if trace == nil {
		return ctx
	}
	trace.SetTurnID(turn.TurnID)
	return telemetry.ContextWithTurnTrace(ctx, trace)
}

// ResumeDAG rehydrates and continues execution of a suspended TaskPlan DAG from a checkpoint.
func (c *Controller) ResumeDAG(
	ctx context.Context,
	state CheckpointTurnState,
	eventCh chan<- gateway.OutboundEvent,
) (string, error) {
	if state.Plan == nil || state.TurnContext == nil {
		return "", errors.New("cannot resume DAG: nil plan or turn context")
	}

	startTime := time.Now()
	turn := *state.TurnContext
	ctx = c.ensureTurnTrace(ctx, turn)
	plan := state.Plan
	for i := range plan.SubTasks {
		st := &plan.SubTasks[i]
		if output, ok := state.CompletedOutputs[st.ID]; ok && st.Status == planner.StatusCompleted {
			st.Output = output
			st.Error = ""
			continue
		}
		if st.Status != planner.StatusCompleted {
			st.Status = planner.StatusPending
			st.Output = ""
			st.Error = ""
		}
	}
	c.appendTerminalSummarizerIfEnabled(plan, turn)

	sched := newParallelScheduler(plan)
	for id, output := range state.CompletedOutputs {
		_ = sched.MarkCompleted(id, output)
	}

	accumulator := preloadCompletedOutputs(plan)
	c.emitExecutionStarted(turn, len(plan.SubTasks), true, eventCh)
	finalResponse := c.runDAGAndFinalize(ctx, sched, turn, accumulator, "Resumed turn completed successfully.", startTime, eventCh)
	return finalResponse, nil
}

func newParallelScheduler(plan *planner.TaskPlan) *scheduler.TaskScheduler {
	return scheduler.NewTaskScheduler(plan, scheduler.Config{
		AllowParallel:     true,
		MaxParallel:       4,
		AutoHealDeadlocks: true,
	})
}

func preloadCompletedOutputs(plan *planner.TaskPlan) *StringAccumulator {
	accumulator := &StringAccumulator{}
	for _, st := range plan.SubTasks {
		if st.Status == planner.StatusCompleted && st.Output != "" {
			accumulator.WriteString(fmt.Sprintf("[%s Result]:\n%s\n\n", st.ID, st.Output))
		}
	}
	return accumulator
}

func (c *Controller) runDAGAndFinalize(
	ctx context.Context,
	sched *scheduler.TaskScheduler,
	turn TurnContext,
	accumulator *StringAccumulator,
	completionMsg string,
	startTime time.Time,
	eventCh chan<- gateway.OutboundEvent,
) string {
	cleanup := c.registerActiveDAG(turn.SessionID, turn.TurnID, sched)
	defer cleanup()

	trace := telemetry.TurnTraceFromContext(ctx)
	executionStart := time.Now().UTC()
	c.executeScheduledDAG(ctx, sched, turn, accumulator, eventCh)
	if trace != nil {
		execStatus := telemetry.SpanStatusOK
		if ctx.Err() != nil {
			execStatus = telemetry.SpanStatusCancelled
		}
		trace.RecordSpan(telemetry.Span{
			Kind:       telemetry.SpanKindPhase,
			Component:  "controller",
			Operation:  "execution",
			StartedAt:  executionStart,
			DurationMs: time.Since(executionStart).Milliseconds(),
			Status:     execStatus,
		})
	}

	plan := sched.GetPlan()
	accumulated := accumulator.String()
	duration := time.Since(startTime).Milliseconds()

	if ctx.Err() != nil {
		c.storeRetryState(turn, plan, collectCompletedOutputs(plan))
		partial := selectFinalResponse(plan, accumulated)
		finishTurnTrace(trace, telemetry.TurnFinish{
			Status: telemetry.SpanStatusCancelled,
			Route:  turn.TargetAgent,
			Error:  "turn cancelled",
		})
		emitTurnCancelled(turn, duration, eventCh)
		return partial
	}
	retryable := planNeedsRetry(plan)
	if retryable {
		c.storeRetryState(turn, plan, collectCompletedOutputs(plan))
	} else {
		c.clearRetryState(turn.SessionID)
	}

	if errSummary, failedOnly := hasOnlyFailedSubtasks(plan, accumulated); failedOnly {
		finishTurnTrace(trace, telemetry.TurnFinish{
			Status: telemetry.SpanStatusError,
			Route:  turn.TargetAgent,
			Error:  errSummary,
		})
		emitTurnFailed(turn, errSummary, duration, eventCh)
		return ""
	}

	synthesisStart := time.Now().UTC()
	finalResponse := selectFinalResponse(plan, accumulated)
	if trace != nil {
		trace.RecordSpan(telemetry.Span{
			Kind:       telemetry.SpanKindSynthesis,
			Component:  "controller",
			Operation:  "synthesis",
			StartedAt:  synthesisStart,
			DurationMs: time.Since(synthesisStart).Milliseconds(),
			Status:     telemetry.SpanStatusOK,
		})
	}
	emitFallbackTokenIfSilent(turn, plan, accumulated, finalResponse, eventCh)

	summary := finishTurnTrace(trace, telemetry.TurnFinish{
		Status: telemetry.SpanStatusOK,
		Route:  turn.TargetAgent,
	})
	emitTurnCompletion(turn, finalResponse, completionMsg, duration, retryable, summary, eventCh)
	return finalResponse
}

func finishTurnTrace(trace *telemetry.TurnTrace, finish telemetry.TurnFinish) *telemetry.TurnSummary {
	if trace == nil {
		return nil
	}
	return trace.Finish(finish)
}
