package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// CalendarCreateEventArgs is defined by the Google connector.
type CalendarCreateEventArgs = googleconnector.CalendarCreateEventArgs

type CalendarCreateEventTool struct {
	client *googleconnector.GoogleClient
}

func NewCalendarCreateEventTool(client *googleconnector.GoogleClient) *CalendarCreateEventTool {
	return &CalendarCreateEventTool{client: client}
}

func (t *CalendarCreateEventTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "calendar_create_event",
		Category:    "workspace",
		Description: "Creates a new event on Google Calendar with start time, duration, and details.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"summary": {"type": "string", "description": "Title or summary of the event"},
				"start_time": {"type": "string", "description": "ISO/RFC3339 timestamp (e.g. '2026-11-14T10:00:00Z')"},
				"duration_hours": {"type": "number", "description": "Duration in hours (default: 1.0)"},
				"description": {"type": "string", "description": "Optional notes or meeting agenda"},
				"color": {"type": "string", "description": "Optional color name (blue, green, orange, red, purple)"}
			},
			"required": ["summary", "start_time"]
		}`,
		PromptUsageTip:     "Use calendar_create_event to schedule meetings and deadlines. Verify conflict with calendar_list first.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *CalendarCreateEventTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.CalendarCreateEventArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
	}

	result, err := t.client.CreateCalendarEvent(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: result}, nil
}

// CalendarEditEventArgs is defined by the Google connector.
type CalendarEditEventArgs = googleconnector.CalendarEditEventArgs

type CalendarEditEventTool struct {
	client *googleconnector.GoogleClient
}

func NewCalendarEditEventTool(client *googleconnector.GoogleClient) *CalendarEditEventTool {
	return &CalendarEditEventTool{client: client}
}

func (t *CalendarEditEventTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "calendar_edit_event",
		Category:    "workspace",
		Description: "Edits an existing event on Google Calendar by event ID.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"event_id": {"type": "string", "description": "Google Calendar event ID to modify"},
				"summary": {"type": "string", "description": "Updated event summary/title"},
				"start_time": {"type": "string", "description": "Updated ISO/RFC3339 start timestamp"},
				"duration_hours": {"type": "number", "description": "Updated duration in hours"},
				"description": {"type": "string", "description": "Updated notes or agenda"},
				"color": {"type": "string", "description": "Updated color name"}
			},
			"required": ["event_id"]
		}`,
		PromptUsageTip:     "Use calendar_edit_event to reschedule or update meetings.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *CalendarEditEventTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.CalendarEditEventArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
	}

	result, err := t.client.EditCalendarEvent(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: result}, nil
}

// CalendarDeleteEventArgs is defined by the Google connector.
type CalendarDeleteEventArgs = googleconnector.CalendarDeleteEventArgs

type CalendarDeleteEventTool struct {
	client *googleconnector.GoogleClient
}

func NewCalendarDeleteEventTool(client *googleconnector.GoogleClient) *CalendarDeleteEventTool {
	return &CalendarDeleteEventTool{client: client}
}

func (t *CalendarDeleteEventTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "calendar_delete_event",
		Category:    "workspace",
		Description: "Permanently deletes an event from Google Calendar by event ID.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"event_id": {"type": "string", "description": "Google Calendar event ID to delete"}
			},
			"required": ["event_id"]
		}`,
		PromptUsageTip:     "Use calendar_delete_event when meetings or reminders are cancelled.",
		Risk:               tools.RiskHigh,
		RequiredCapability: "workspace:write",
	}
}

func (t *CalendarDeleteEventTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.CalendarDeleteEventArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
	}

	result, err := t.client.DeleteCalendarEvent(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: result}, nil
}
