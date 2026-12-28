package orchestrator

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"assistant/src/gateway"

	"github.com/google/uuid"
)

// CanRetryTurn reports whether the session has failed or cancelled work that can be replayed.
func (h *Host) CanRetryTurn(sessionID string) bool {
	if h == nil || h.controller == nil {
		return false
	}
	return h.controller.CanRetry(sessionID)
}

// RetryTurn replays only failed/pending DAG subtasks (or a failed planner call),
// preserving completed outputs and skipping session setup and manager replanning.
func (h *Host) RetryTurn(
	ctx context.Context,
	sessionID string,
	eventCh chan<- gateway.OutboundEvent,
) error {
	if h == nil || h.controller == nil {
		return errors.New("orchestrator controller is not configured")
	}
	state, ok := h.controller.PrepareRetry(sessionID)
	if !ok || state.TurnContext == nil {
		return gateway.ErrNoRetryableTurn
	}

	turnID := fmt.Sprintf("turn_%d_%s", time.Now().UnixMilli(), uuid.New().String()[:6])
	state.TurnID = turnID
	state.TurnContext.SessionID = sessionID
	state.TurnContext.TurnID = turnID

	if h.store != nil {
		if sess, err := h.store.GetSession(ctx, sessionID); err == nil && sess != nil {
			_ = h.prepareSessionForTurn(ctx, sess, turnID, state.TurnContext.Prompt)
		}
	}

	var reply string
	var err error
	if state.Plan == nil {
		reply, err = h.controller.Orchestrate(ctx, *state.TurnContext, eventCh)
	} else {
		reply, err = h.controller.ResumeDAG(ctx, state, eventCh)
	}
	if err != nil {
		return err
	}

	if strings.TrimSpace(reply) != "" {
		if persistErr := h.persistAssistantResponse(ctx, sessionID, turnID, reply); persistErr != nil {
			return persistErr
		}
	}
	return nil
}
