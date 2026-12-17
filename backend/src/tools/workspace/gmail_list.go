package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// GmailListArgs is defined by the Google connector.
type GmailListArgs = googleconnector.GmailListArgs

type GmailListTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailListTool(client *googleconnector.GoogleClient) *GmailListTool {
	return &GmailListTool{client: client}
}

func (t *GmailListTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "gmail_list",
		Category:           "workspace",
		Description:        "Lists recent emails matching query via Google Workspace OAuth client.",
		ParameterSchema:    `{"type":"object","properties":{"account":{"type":"string","description":"Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},"query":{"type":"string","description":"Gmail search query (e.g. 'is:unread', 'from:github', default: 'in:inbox')"},"limit":{"type":"integer","description":"Maximum emails to retrieve (default: 10)"}}}`,
		PromptUsageTip:     "Use gmail_list to check incoming mail, search for notifications, or locate message IDs for gmail_read.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *GmailListTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailListArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments for gmail_list: %v", err)), nil
		}
	}

	result, err := t.client.ListGmailMessages(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}
