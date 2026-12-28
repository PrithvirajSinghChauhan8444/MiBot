package controller

import (
	"encoding/json"

	"assistant/src/orchestrator/planner"
)

// storeRetryState snapshots the recoverable turn state after a failed or cancelled DAG run.
func (c *Controller) storeRetryState(turn TurnContext, plan *planner.TaskPlan, completedOutputs map[string]string) {
	if c == nil || turn.SessionID == "" {
		return
	}
	planCopy := cloneTaskPlan(plan)
	turnCopy := turn
	outputsCopy := make(map[string]string, len(completedOutputs))
	for id, output := range completedOutputs {
		outputsCopy[id] = output
	}
	state := &CheckpointTurnState{
		SessionID:        turn.SessionID,
		TurnID:           turn.TurnID,
		Plan:             planCopy,
		CompletedOutputs: outputsCopy,
		TurnContext:      &turnCopy,
	}
	c.retryStates.Store(turn.SessionID, state)
}

// storePlanningRetryState keeps the turn context after a planner API failure so retry can
// reissue only that failed planning call without repeating session setup.
func (c *Controller) storePlanningRetryState(turn TurnContext) {
	if c == nil || turn.SessionID == "" {
		return
	}
	turnCopy := turn
	state := &CheckpointTurnState{
		SessionID:   turn.SessionID,
		TurnID:      turn.TurnID,
		TurnContext: &turnCopy,
	}
	c.retryStates.Store(turn.SessionID, state)
}

func (c *Controller) clearRetryState(sessionID string) {
	if c == nil || sessionID == "" {
		return
	}
	c.retryStates.Delete(sessionID)
}

// CanRetry reports whether the session has a failed or cancelled turn ready to retry.
func (c *Controller) CanRetry(sessionID string) bool {
	if c == nil || sessionID == "" {
		return false
	}
	_, ok := c.retryStates.Load(sessionID)
	return ok
}

// PrepareRetry returns a detached copy of the stored retry state.
func (c *Controller) PrepareRetry(sessionID string) (CheckpointTurnState, bool) {
	if c == nil || sessionID == "" {
		return CheckpointTurnState{}, false
	}
	raw, ok := c.retryStates.Load(sessionID)
	if !ok {
		return CheckpointTurnState{}, false
	}
	state, ok := raw.(*CheckpointTurnState)
	if !ok || state == nil {
		return CheckpointTurnState{}, false
	}
	cloned, ok := cloneCheckpointState(state)
	if !ok {
		return CheckpointTurnState{}, false
	}
	c.retryStates.Delete(sessionID)
	return cloned, true
}

func cloneCheckpointState(state *CheckpointTurnState) (CheckpointTurnState, bool) {
	raw, err := json.Marshal(state)
	if err != nil {
		return CheckpointTurnState{}, false
	}
	var cloned CheckpointTurnState
	if err := json.Unmarshal(raw, &cloned); err != nil {
		return CheckpointTurnState{}, false
	}
	if state.Plan != nil && cloned.Plan == nil {
		cloned.Plan = cloneTaskPlan(state.Plan)
	}
	if state.TurnContext != nil && cloned.TurnContext == nil {
		turnCopy := *state.TurnContext
		cloned.TurnContext = &turnCopy
	}
	return cloned, true
}

func cloneTaskPlan(plan *planner.TaskPlan) *planner.TaskPlan {
	if plan == nil {
		return nil
	}
	raw, err := json.Marshal(plan)
	if err != nil {
		return nil
	}
	var cloned planner.TaskPlan
	if err := json.Unmarshal(raw, &cloned); err != nil {
		return nil
	}
	return &cloned
}

func collectCompletedOutputs(plan *planner.TaskPlan) map[string]string {
	outputs := make(map[string]string)
	if plan == nil {
		return outputs
	}
	for _, st := range plan.SubTasks {
		if st.Status == planner.StatusCompleted {
			outputs[st.ID] = st.Output
		}
	}
	return outputs
}

func planNeedsRetry(plan *planner.TaskPlan) bool {
	if plan == nil {
		return false
	}
	for _, st := range plan.SubTasks {
		if st.Status != planner.StatusCompleted {
			return true
		}
	}
	return false
}
