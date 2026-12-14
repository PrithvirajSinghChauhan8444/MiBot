package signaltools

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"assistant/src/signals"
	"assistant/src/tools"
)

// SignalService abstracts SignalDispatcher operations for native agent tools.
type SignalService interface {
	State(ctx context.Context) signals.AssistantState
	CreateTask(ctx context.Context, input signals.CreateTaskInput) (*signals.SignalTask, error)
	GetTask(ctx context.Context, id string) (*signals.SignalTask, error)
	ListTasks(ctx context.Context, signalName string) ([]signals.SignalTask, error)
	UpdateTask(ctx context.Context, id string, patch signals.UpdateTaskInput) (*signals.SignalTask, error)
	DeleteTask(ctx context.Context, id string) error
	Emit(ctx context.Context, signalName, source string, payload map[string]string) ([]signals.SignalRunRecord, error)
}

func decodeArgs(argsJSON string, target interface{}) *tools.ToolResult {
	trimmed := strings.TrimSpace(argsJSON)
	if trimmed == "" {
		trimmed = "{}"
	}
	if err := json.Unmarshal([]byte(trimmed), target); err != nil {
		return toolError(fmt.Sprintf("invalid JSON arguments: %v", err))
	}
	return nil
}

func toolJSON(payload interface{}) (*tools.ToolResult, error) {
	raw, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return toolError(fmt.Sprintf("failed to encode tool response: %v", err)), nil
	}
	return &tools.ToolResult{Stdout: string(raw), ExitCode: 0}, nil
}

func toolError(msg string) *tools.ToolResult {
	return &tools.ToolResult{
		IsError:  true,
		ExitCode: 1,
		Stderr:   msg,
	}
}
