package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector/tasks"
	"assistant/src/tools"
)

// TasksListArgs is defined by the Google connector.
type TasksListArgs = tasks.TasksListArgs

type TasksListTool struct {
	client *tasks.Service
}

func NewTasksListTool(client *tasks.Service) *TasksListTool {
	return &TasksListTool{client: client}
}

func (t *TasksListTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "tasks_list",
		Category:    "workspace",
		Description: "Lists pending items from the user's Google Tasks.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"task_list_id": {"type": "string", "description": "Optional task list ID (defaults to '@default')"},
				"limit": {"type": "integer", "description": "Maximum tasks to return (default: 10)"}
			}
		}`,
		PromptUsageTip:     "Use tasks_list to check pending to-dos and action items.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *TasksListTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args tasks.TasksListArgs
	if argsJSON != "" {
		_ = json.Unmarshal([]byte(argsJSON), &args)
	}

	result, err := t.client.ListGoogleTasks(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}

// TasksCreateArgs is defined by the Google connector.
type TasksCreateArgs = tasks.TasksCreateArgs

type TasksCreateTool struct {
	client *tasks.Service
}

func NewTasksCreateTool(client *tasks.Service) *TasksCreateTool {
	return &TasksCreateTool{client: client}
}

func (t *TasksCreateTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "tasks_create",
		Category:    "workspace",
		Description: "Creates a new to-do task item in Google Tasks.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"task_list_id": {"type": "string", "description": "Optional task list ID (defaults to '@default')"},
				"title": {"type": "string", "description": "Title of the task"},
				"notes": {"type": "string", "description": "Optional task description or notes"},
				"due": {"type": "string", "description": "Optional RFC3339 due timestamp"}
			},
			"required": ["title"]
		}`,
		PromptUsageTip:     "Use tasks_create to record reminders, homework, and to-do items.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *TasksCreateTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args tasks.TasksCreateArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
	}

	result, err := t.client.CreateGoogleTask(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: result}, nil
}

// TasksUpdateArgs is defined by the Google connector.
type TasksUpdateArgs = tasks.TasksUpdateArgs

type TasksUpdateTool struct {
	client *tasks.Service
}

func NewTasksUpdateTool(client *tasks.Service) *TasksUpdateTool {
	return &TasksUpdateTool{client: client}
}

func (t *TasksUpdateTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "tasks_update",
		Category:    "workspace",
		Description: "Updates an existing Google Task: mark it complete or reopen it, change its title, notes or due date.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com')"},
				"task_list_id": {"type": "string", "description": "Optional task list ID (defaults to '@default')"},
				"task_id": {"type": "string", "description": "ID of the task to update (from tasks_list)"},
				"completed": {"type": "boolean", "description": "true marks the task done, false reopens it"},
				"title": {"type": "string", "description": "New task title"},
				"notes": {"type": "string", "description": "New task notes"},
				"due": {"type": "string", "description": "New RFC3339 due timestamp"}
			},
			"required": ["task_id"]
		}`,
		PromptUsageTip:     "Use tasks_update to mark a Google Task complete/incomplete or to edit it after tasks_list.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *TasksUpdateTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args tasks.TasksUpdateArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
	}

	result, err := t.client.UpdateGoogleTask(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: result}, nil
}

// TasksDeleteArgs is defined by the Google connector.
type TasksDeleteArgs = tasks.TasksDeleteArgs

type TasksDeleteTool struct {
	client *tasks.Service
}

func NewTasksDeleteTool(client *tasks.Service) *TasksDeleteTool {
	return &TasksDeleteTool{client: client}
}

func (t *TasksDeleteTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "tasks_delete",
		Category:    "workspace",
		Description: "Permanently deletes a task from Google Tasks by task ID.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com')"},
				"task_list_id": {"type": "string", "description": "Optional task list ID (defaults to '@default')"},
				"task_id": {"type": "string", "description": "ID of the task to delete (from tasks_list)"}
			},
			"required": ["task_id"]
		}`,
		PromptUsageTip:     "Use tasks_delete only when explicitly asked to remove a Google Task after finding its task_id with tasks_list.",
		Risk:               tools.RiskHigh,
		RequiredCapability: "workspace:write",
	}
}

func (t *TasksDeleteTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args tasks.TasksDeleteArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
	}

	result, err := t.client.DeleteGoogleTask(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: result}, nil
}
