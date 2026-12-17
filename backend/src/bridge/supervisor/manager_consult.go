package supervisor

import (
	"context"
	"fmt"
	"strings"

	"assistant/src/bridge/protocol"
	"assistant/src/tools"
)

// ManagerConsultToolName is the worker tool intercepted by the supervisor and
// answered by the manager instead of the native tool registry. It travels over
// the existing tool_call/tool_result frames — no new frame types are needed.
const ManagerConsultToolName = "ask_manager"

// ManagerConsultRequest describes a worker asking the manager for guidance mid-turn.
type ManagerConsultRequest struct {
	SessionID string
	TurnID    string
	CallID    string
	Arguments map[string]any
}

// ManagerConsultHandler answers a worker's question via the manager (Layer 2).
type ManagerConsultHandler func(ctx context.Context, req ManagerConsultRequest) (string, error)

func (s *Supervisor) executeManagerConsult(handle *TurnHandle, sessionID, turnID string, call protocol.ToolCallPayload) (*tools.ToolResult, error) {
	hook := handle.ManagerConsultHandler()
	if hook == nil {
		return failedToolResult(call.CallID, "manager consultation unavailable for this turn; proceed with best effort or report the blocker concisely"), nil
	}
	answer, err := hook(handle.Context(), ManagerConsultRequest{
		SessionID: sessionID,
		TurnID:    turnID,
		CallID:    call.CallID,
		Arguments: call.Arguments,
	})
	if err != nil {
		return failedToolResult(call.CallID, fmt.Sprintf("manager consultation failed: %v", err)), nil
	}
	if strings.TrimSpace(answer) == "" {
		return failedToolResult(call.CallID, "manager returned empty guidance; proceed with best effort or report the blocker concisely"), nil
	}
	return &tools.ToolResult{CallID: call.CallID, Stdout: answer}, nil
}
