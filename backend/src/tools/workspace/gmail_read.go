package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// GmailReadArgs is defined by the Google connector.
type GmailReadArgs = googleconnector.GmailReadArgs

type GmailReadTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailReadTool(client *googleconnector.GoogleClient) *GmailReadTool {
	return &GmailReadTool{client: client}
}

func (t *GmailReadTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "gmail_read",
		Category:           "workspace",
		Description:        "Reads full email headers, decoded body content, and attachment metadata for a specific message ID.",
		ParameterSchema:    `{"type":"object","properties":{"account":{"type":"string","description":"Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},"message_id":{"type":"string","description":"Gmail message ID returned from gmail_list"}},"required":["message_id"]}`,
		PromptUsageTip:     "Use gmail_read after obtaining message IDs from gmail_list to review full email content and discover attachment_id values for gmail_download_attachment.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *GmailReadTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailReadArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_read: %v", err)), nil
	}

	result, err := t.client.ReadGmailMessage(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}
