package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// CalendarListColorsArgs is defined by the Google connector.
type CalendarListColorsArgs = googleconnector.CalendarListColorsArgs

type CalendarListColorsTool struct {
	client *googleconnector.GoogleClient
}

func NewCalendarListColorsTool(client *googleconnector.GoogleClient) *CalendarListColorsTool {
	return &CalendarListColorsTool{client: client}
}

func (t *CalendarListColorsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "calendar_list_colors",
		Category:           "workspace",
		Description:        "Lists the available Google Calendar event colors, their color IDs (1-11), friendly names, and hex codes.",
		ParameterSchema:    `{"type":"object","properties":{"account":{"type":"string","description":"Complete email address of the account (e.g. 'user@example.com')"}}}`,
		PromptUsageTip:     "Use calendar_list_colors to inspect valid Google Calendar event color names, IDs, and hex values before calling calendar_set_event_color.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *CalendarListColorsTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.CalendarListColorsArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments for calendar_list_colors: %v", err)), nil
		}
	}

	result, err := t.client.ListCalendarColors(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}

// CalendarSetEventColorArgs is defined by the Google connector.
type CalendarSetEventColorArgs = googleconnector.CalendarSetEventColorArgs

type CalendarSetEventColorTool struct {
	client *googleconnector.GoogleClient
}

func NewCalendarSetEventColorTool(client *googleconnector.GoogleClient) *CalendarSetEventColorTool {
	return &CalendarSetEventColorTool{client: client}
}

func (t *CalendarSetEventColorTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "calendar_set_event_color",
		Category:    "workspace",
		Description: "Changes or clears the color of one or more Google Calendar events without modifying other event details.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com')"},
				"calendar_id": {"type": "string", "description": "Calendar ID (default: 'primary')"},
				"event_id": {"type": "string", "description": "Single Google Calendar event ID to recolor"},
				"event_ids": {"type": "array", "items": {"type": "string"}, "description": "Multiple Google Calendar event IDs to recolor in one call"},
				"color": {"type": "string", "description": "Color name ('blue', 'green', 'purple', 'red', 'yellow', 'orange', 'turquoise', 'gray', 'bold_blue', 'bold_green', 'bold_red', or Google names like 'tomato', 'peacock'), color ID ('1'-'11'), or 'default'/'clear' to reset"}
			},
			"required": ["color"]
		}`,
		PromptUsageTip:     "Use calendar_set_event_color to color-code one or more calendar events (e.g. mark deadlines red or study blocks blue) after obtaining event IDs from calendar_list.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *CalendarSetEventColorTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.CalendarSetEventColorArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for calendar_set_event_color: %v", err)), nil
	}

	result, err := t.client.SetCalendarEventColor(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}
