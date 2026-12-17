package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// GmailSendDraftArgs is defined by the Google connector.
type GmailSendDraftArgs = googleconnector.GmailSendDraftArgs

type GmailSendDraftTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailSendDraftTool(client *googleconnector.GoogleClient) *GmailSendDraftTool {
	return &GmailSendDraftTool{client: client}
}

func (t *GmailSendDraftTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "gmail_send_draft",
		Category:           "workspace",
		Description:        "Creates a new email draft in Gmail (plain text or structured HTML via html_body, with optional Cc/Bcc/Reply-To and file attachments) without sending it immediately.",
		ParameterSchema:    `{"type":"object","properties":{"account":{"type":"string","description":"Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},"to":{"type":"string","description":"Recipient email address (comma-separated for multiple)"},"cc":{"type":"string","description":"Optional CC recipient email address(es)"},"bcc":{"type":"string","description":"Optional BCC recipient email address(es)"},"reply_to":{"type":"string","description":"Optional Reply-To email address"},"subject":{"type":"string","description":"Email subject line"},"body":{"type":"string","description":"Plain-text email message body (also used as fallback when html_body is provided)"},"html_body":{"type":"string","description":"Optional structured HTML email body (headings, tables, bullet lists, callouts, links). Sent as multipart/alternative alongside plain text."},"attachments":{"type":"array","items":{"type":"string"},"description":"Optional list of local file paths to attach to the draft"}},"required":["to","subject"]}`,
		PromptUsageTip:     "Use gmail_send_draft to prepare email communications (plain text or structured HTML via html_body, with optional Cc/Bcc and local file attachments). Drafts allow user review before dispatch.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *GmailSendDraftTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailSendDraftArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_send_draft: %v", err)), nil
	}

	result, err := t.client.CreateGmailDraft(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: result}, nil
}
