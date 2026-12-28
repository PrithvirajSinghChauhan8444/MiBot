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
	}
}

// SetHITLRequester binds the host approval handler to the controller.
func (c *Controller) SetHITLRequester(requester HITLRequester) {
	c.hitlRequester = requester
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

	plan, err := c.resolvePlan(ctx, turn, eventCh)
	if err != nil {
		return "", err
	}

	c.appendTerminalSummarizerIfEnabled(plan, turn)
	c.emitPlanEvents(turn, plan, eventCh)

	sched := newParallelScheduler(plan)
	accumulator := &StringAccumulator{}

	c.emitExecutionStarted(turn, len(plan.SubTasks), false, eventCh)
	finalResponse := c.runDAGAndFinalize(ctx, sched, turn, accumulator, "Turn completed successfully.", startTime, eventCh)
	return finalResponse, nil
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

	c.executeScheduledDAG(ctx, sched, turn, accumulator, eventCh)

	plan := sched.GetPlan()
	accumulated := accumulator.String()
	duration := time.Since(startTime).Milliseconds()

	if ctx.Err() != nil {
		c.storeRetryState(turn, plan, collectCompletedOutputs(plan))
		partial := selectFinalResponse(plan, accumulated)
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
		emitTurnFailed(turn, errSummary, duration, eventCh)
		return ""
	}

	finalResponse := selectFinalResponse(plan, accumulated)
	emitFallbackTokenIfSilent(turn, plan, accumulated, finalResponse, eventCh)

	emitTurnCompletion(turn, finalResponse, completionMsg, duration, retryable, eventCh)
	return finalResponse
}
