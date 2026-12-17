package workspace

import (
	"context"
	"encoding/json"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// CalendarListArgs is defined by the Google connector.
type CalendarListArgs = googleconnector.CalendarListArgs

type CalendarListTool struct {
	client *googleconnector.GoogleClient
}

func NewCalendarListTool(client *googleconnector.GoogleClient) *CalendarListTool {
	return &CalendarListTool{client: client}
}

func (t *CalendarListTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "calendar_list",
		Category:           "workspace",
		Description:        "Lists scheduled Google Calendar events within a specified time window.",
		ParameterSchema:    `{"type":"object","properties":{"account":{"type":"string","description":"Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},"time_min":{"type":"string","description":"RFC3339 timestamp filter start (default: start of today)"},"time_max":{"type":"string","description":"RFC3339 timestamp filter end (default: 7 days ahead)"},"limit":{"type":"integer","description":"Maximum events to return (default: 10)"}}}`,
		PromptUsageTip:     "Use calendar_list to check schedules, meetings, and upcoming deadlines.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *CalendarListTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.CalendarListArgs
	if argsJSON != "" {
		_ = json.Unmarshal([]byte(argsJSON), &args)
	}

	result, err := t.client.ListCalendarEvents(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}
