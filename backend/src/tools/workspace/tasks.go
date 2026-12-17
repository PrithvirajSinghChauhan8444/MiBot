package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// TasksListArgs is defined by the Google connector.
type TasksListArgs = googleconnector.TasksListArgs

type TasksListTool struct {
	client *googleconnector.GoogleClient
}

func NewTasksListTool(client *googleconnector.GoogleClient) *TasksListTool {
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
	var args googleconnector.TasksListArgs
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
type TasksCreateArgs = googleconnector.TasksCreateArgs

type TasksCreateTool struct {
	client *googleconnector.GoogleClient
}

func NewTasksCreateTool(client *googleconnector.GoogleClient) *TasksCreateTool {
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
	var args googleconnector.TasksCreateArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
	}

	result, err := t.client.CreateGoogleTask(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: result}, nil
}
