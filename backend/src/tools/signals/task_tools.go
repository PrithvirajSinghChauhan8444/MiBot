package signaltools

import (
	"context"
	"fmt"
	"strings"

	"assistant/src/signals"
	"assistant/src/tools"
)

// SignalTaskCreateTool registers a custom assistant task bound to a system or custom signal.
type SignalTaskCreateTool struct{ svc SignalService }

func NewSignalTaskCreateTool(svc SignalService) *SignalTaskCreateTool {
	return &SignalTaskCreateTool{svc: svc}
}

func (t *SignalTaskCreateTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "signal_task_create",
		Category:    "signals",
		Description: "Subscribes a custom autonomous assistant task to a system lifecycle signal (e.g. 'assistant.startup', 'desktop.screen_unlock', 'mail.received') or any custom signal.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"name": {"type": "string", "description": "Short task name (e.g. 'Startup Volume 50%')"},
				"description": {"type": "string", "description": "Optional details"},
				"signal": {"type": "string", "description": "Signal name (e.g. 'assistant.startup', 'assistant.shutdown', 'desktop.screen_unlock', 'mail.received', or any custom signal)"},
				"filter": {"type": "object", "description": "Optional key-value filter matched against signal payload", "additionalProperties": {"type": "string"}},
				"task_prompt": {"type": "string", "description": "Natural-language task assigned to the assistant when the signal fires (e.g. 'Set system volume to 50%')"},
				"target_agent": {"type": "string", "description": "Optional target worker ('system', 'productivity', 'research', or 'auto')"},
				"notify_mode": {"type": "string", "enum": ["always", "on_error", "never"], "default": "on_error"},
				"one_shot": {"type": "boolean", "default": false}
			},
			"required": ["name", "signal", "task_prompt"]
		}`,
		PromptUsageTip:     "Use signal_task_create when the user wants the assistant to automatically perform any task on startup or on a system/custom signal (e.g. setting volume on startup, checking mail, etc.).",
		Risk:               tools.RiskMedium,
		RequiredCapability: "scheduler",
	}
}

func (t *SignalTaskCreateTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	if t.svc == nil {
		return toolError("signal service is not initialized"), nil
	}
	var args signals.CreateTaskInput
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	created, err := t.svc.CreateTask(ctx, args)
	if err != nil {
		return toolError(fmt.Sprintf("signal_task_create failed: %v", err)), nil
	}
	return toolJSON(created)
}

// SignalTaskListTool lists signal-triggered tasks and current assistant runtime state.
type SignalTaskListTool struct{ svc SignalService }

func NewSignalTaskListTool(svc SignalService) *SignalTaskListTool {
	return &SignalTaskListTool{svc: svc}
}

func (t *SignalTaskListTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "signal_task_list",
		Category:    "signals",
		Description: "Lists registered signal-triggered assistant tasks along with the assistant's live runtime state.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"signal": {"type": "string", "description": "Optional signal name filter"}
			}
		}`,
		PromptUsageTip:     "Call signal_task_list to inspect existing signal-driven tasks and assistant state before updating or deleting.",
		Risk:               tools.RiskLow,
		RequiredCapability: "scheduler",
	}
}

func (t *SignalTaskListTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	if t.svc == nil {
		return toolError("signal service is not initialized"), nil
	}
	var args struct {
		Signal string `json:"signal"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	tasks, err := t.svc.ListTasks(ctx, args.Signal)
	if err != nil {
		return toolError(fmt.Sprintf("signal_task_list failed: %v", err)), nil
	}
	return toolJSON(map[string]interface{}{
		"state": t.svc.State(ctx),
		"count": len(tasks),
		"tasks": tasks,
	})
}

// SignalTaskUpdateTool updates an existing signal task.
type SignalTaskUpdateTool struct{ svc SignalService }

func NewSignalTaskUpdateTool(svc SignalService) *SignalTaskUpdateTool {
	return &SignalTaskUpdateTool{svc: svc}
}

func (t *SignalTaskUpdateTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "signal_task_update",
		Category:    "signals",
		Description: "Updates an existing signal task (enable/disable, change signal, filter, or task_prompt).",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"id": {"type": "string"},
				"name": {"type": "string"},
				"description": {"type": "string"},
				"signal": {"type": "string"},
				"filter": {"type": "object", "additionalProperties": {"type": "string"}},
				"task_prompt": {"type": "string"},
				"target_agent": {"type": "string"},
				"notify_mode": {"type": "string", "enum": ["always", "on_error", "never"]},
				"enabled": {"type": "boolean"},
				"one_shot": {"type": "boolean"}
			},
			"required": ["id"]
		}`,
		Risk:               tools.RiskMedium,
		RequiredCapability: "scheduler",
	}
}

func (t *SignalTaskUpdateTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	if t.svc == nil {
		return toolError("signal service is not initialized"), nil
	}
	var args struct {
		ID string `json:"id"`
		signals.UpdateTaskInput
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	if strings.TrimSpace(args.ID) == "" {
		return toolError("id is required"), nil
	}
	updated, err := t.svc.UpdateTask(ctx, args.ID, args.UpdateTaskInput)
	if err != nil {
		return toolError(fmt.Sprintf("signal_task_update failed: %v", err)), nil
	}
	return toolJSON(updated)
}

// SignalTaskDeleteTool removes a signal task by ID.
type SignalTaskDeleteTool struct{ svc SignalService }

func NewSignalTaskDeleteTool(svc SignalService) *SignalTaskDeleteTool {
	return &SignalTaskDeleteTool{svc: svc}
}

func (t *SignalTaskDeleteTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "signal_task_delete",
		Category:    "signals",
		Description: "Deletes a signal-triggered assistant task by ID.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"id": {"type": "string"}
			},
			"required": ["id"]
		}`,
		Risk:               tools.RiskMedium,
		RequiredCapability: "scheduler",
	}
}

func (t *SignalTaskDeleteTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	if t.svc == nil {
		return toolError("signal service is not initialized"), nil
	}
	var args struct {
		ID string `json:"id"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	if strings.TrimSpace(args.ID) == "" {
		return toolError("id is required"), nil
	}
	if err := t.svc.DeleteTask(ctx, args.ID); err != nil {
		return toolError(fmt.Sprintf("signal_task_delete failed: %v", err)), nil
	}
	return toolJSON(map[string]interface{}{"deleted": args.ID})
}
