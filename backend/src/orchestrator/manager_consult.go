package orchestrator

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync/atomic"
	"time"

	"assistant/src/bridge/supervisor"
	"assistant/src/gateway"
	"assistant/src/orchestrator/planner"
)

// maxManagerConsultsPerTurn bounds how often one worker turn may consult the
// manager, so a looping worker cannot burn LLM calls indefinitely.
const maxManagerConsultsPerTurn = 3

const managerConsultTimeout = 2 * time.Minute

// buildManagerConsultHandler answers a worker's ask_manager tool call by running
// a nested manager turn over the same bridge (the daemon's target_agent="manager"
// route) and returning its plan as guidance to the blocked worker.
func (b *BridgeTurnExecutor) buildManagerConsultHandler(input TurnExecutionInput, eventCh chan<- gateway.OutboundEvent) supervisor.ManagerConsultHandler {
	var consults atomic.Int32
	worker := strings.TrimSpace(input.Decision.TargetAgent)
	if worker == "" {
		worker = "system"
	}
	return func(ctx context.Context, req supervisor.ManagerConsultRequest) (string, error) {
		if strings.EqualFold(worker, "manager") {
			return "", fmt.Errorf("the manager cannot consult itself")
		}
		question := strings.TrimSpace(stringArg(req.Arguments, "question"))
		if question == "" {
			return "", fmt.Errorf("ask_manager requires a non-empty 'question' argument")
		}
		if n := consults.Add(1); n > maxManagerConsultsPerTurn {
			return "", fmt.Errorf("manager consultation limit reached (%d per subtask); proceed with best effort or report the blocker concisely", maxManagerConsultsPerTurn)
		}
		workerContext := strings.TrimSpace(stringArg(req.Arguments, "context"))

		emitPhaseChange(ctx, eventCh, input, "manager", gateway.PhaseExecuting,
			fmt.Sprintf("%s asks manager: %s", worker, question))

		goal := buildManagerConsultGoal(input.Prompt, worker, question, workerContext)
		managerInput := input
		managerInput.TurnID = fmt.Sprintf("%s_manager_%d", input.TurnID, consults.Load())
		managerInput.Decision.TargetAgent = "manager"
		managerInput.Prompt = goal

		consultCtx, cancel := context.WithTimeout(ctx, managerConsultTimeout)
		defer cancel()
		handle, err := b.bridge.StartTurnWithOptions(
			consultCtx,
			input.SessionID,
			managerInput.TurnID,
			b.buildStartTurnPayload(managerInput),
			supervisor.TurnOptions{TelemetryHandler: b.buildTurnTelemetryHandler(ctx, managerInput)},
		)
		if err != nil {
			return "", fmt.Errorf("start manager turn: %w", err)
		}
		complete, err := awaitTurnCompletion(consultCtx, handle)
		if err != nil {
			return "", fmt.Errorf("manager consultation failed: %w", err)
		}
		if complete == nil {
			return "", fmt.Errorf("manager consultation failed: empty manager response")
		}
		guidance := formatManagerGuidance(complete.FinalResponse, worker)
		emitPhaseChange(ctx, eventCh, input, "manager", gateway.PhaseExecuting,
			fmt.Sprintf("Manager guidance received; resuming %s.", worker))
		return guidance, nil
	}
}

func buildManagerConsultGoal(subtaskPrompt, worker, question, workerContext string) string {
	var sb strings.Builder
	sb.WriteString(fmt.Sprintf("Specialist worker %q executing a subtask asks the manager for guidance.\n", worker))
	sb.WriteString(fmt.Sprintf("Worker question: %s\n", question))
	if workerContext != "" {
		sb.WriteString(fmt.Sprintf("What the worker already tried: %s\n", workerContext))
	}
	sb.WriteString("\nThe worker's assigned subtask and original user request:\n")
	sb.WriteString(subtaskPrompt)
	sb.WriteString("\n\nRespond with a revised plan (same TaskPlan JSON schema) that unblocks this worker: " +
		"clarify or correct its current subtask, or add/replace subtasks for the worker(s) that have the needed capability. " +
		"Keep the plan minimal and focused on this blocker.")
	return sb.String()
}

// formatManagerGuidance renders the manager turn's plan JSON as readable tool
// output for the consulting worker; non-JSON responses pass through trimmed.
func formatManagerGuidance(rawAnswer, worker string) string {
	trimmed := strings.TrimSpace(rawAnswer)
	var plan planner.TaskPlan
	if err := json.Unmarshal([]byte(trimmed), &plan); err != nil || len(plan.SubTasks) == 0 {
		return trimmed
	}
	var sb strings.Builder
	sb.WriteString(fmt.Sprintf("Manager guidance for worker %q (follow within your assigned subtask):\n", worker))
	if strings.TrimSpace(plan.PrimaryGoal) != "" {
		sb.WriteString(fmt.Sprintf("Goal: %s\n", plan.PrimaryGoal))
	}
	for _, st := range plan.SubTasks {
		line := fmt.Sprintf("- [%s] @%s", st.ID, st.GetWorker())
		if len(st.DependsOn) > 0 {
			line += fmt.Sprintf(" depends_on=%s", strings.Join(st.DependsOn, ","))
		}
		line += fmt.Sprintf(": %s", st.Description)
		if !strings.EqualFold(st.GetWorker(), worker) {
			line += " (assigned to another worker — do not execute it yourself; if it blocks you, report that this capability is needed)"
		}
		sb.WriteString(line + "\n")
	}
	return strings.TrimSpace(sb.String())
}

func stringArg(args map[string]any, key string) string {
	if v, ok := args[key].(string); ok {
		return v
	}
	return ""
}
