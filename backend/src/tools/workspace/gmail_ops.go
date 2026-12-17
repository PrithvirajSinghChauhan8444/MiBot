package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// GmailReplyArgs is defined by the Google connector.
type GmailReplyArgs = googleconnector.GmailReplyArgs

type GmailReplyTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailReplyTool(client *googleconnector.GoogleClient) *GmailReplyTool {
	return &GmailReplyTool{client: client}
}

func (t *GmailReplyTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "gmail_reply",
		Category:    "workspace",
		Description: "Replies directly to an existing email thread (with optional file attachments), preserving In-Reply-To, References, and Thread ID.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"message_id": {"type": "string", "description": "Original Gmail message ID to reply to"},
				"cc": {"type": "string", "description": "Optional CC recipient email address(es)"},
				"bcc": {"type": "string", "description": "Optional BCC recipient email address(es)"},
				"body": {"type": "string", "description": "Plain-text reply body content (or fallback when html_body is provided)"},
				"html_body": {"type": "string", "description": "Optional structured HTML reply body"},
				"attachments": {"type": "array", "items": {"type": "string"}, "description": "Optional list of local file paths to attach"}
			},
			"required": ["message_id"]
		}`,
		PromptUsageTip:     "Use gmail_reply when responding to an email thread. Prefer drafting first unless direct reply is instructed.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *GmailReplyTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailReplyArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
	}

	result, err := t.client.ReplyToGmailMessage(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: result}, nil
}

// GmailCheckUnreadArgs is defined by the Google connector.
type GmailCheckUnreadArgs = googleconnector.GmailCheckUnreadArgs

type GmailCheckUnreadTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailCheckUnreadTool(client *googleconnector.GoogleClient) *GmailCheckUnreadTool {
	return &GmailCheckUnreadTool{client: client}
}

func (t *GmailCheckUnreadTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "gmail_check_unread",
		Category:    "workspace",
		Description: "Fetches count and headers of unread emails.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"limit": {"type": "integer", "description": "Maximum unread emails to retrieve (default: 5)"}
			}
		}`,
		PromptUsageTip:     "Use gmail_check_unread during briefings or proactive notifications to triage incoming mail.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *GmailCheckUnreadTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailCheckUnreadArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
		}
	}

	result, err := t.client.CheckUnreadGmailMessages(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}

// GmailSendArgs is defined by the Google connector.
type GmailSendArgs = googleconnector.GmailSendArgs

type GmailSendTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailSendTool(client *googleconnector.GoogleClient) *GmailSendTool {
	return &GmailSendTool{client: client}
}

func (t *GmailSendTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "gmail_send",
		Category:    "workspace",
		Description: "Dispatches an email directly to a recipient (with optional file attachments). Requires high authorization.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account (e.g. 'user@example.com', 'work@company.com')"},
				"to": {"type": "string", "description": "Recipient email address (comma-separated for multiple)"},
				"cc": {"type": "string", "description": "Optional CC recipient email address(es)"},
				"bcc": {"type": "string", "description": "Optional BCC recipient email address(es)"},
				"reply_to": {"type": "string", "description": "Optional Reply-To email address"},
				"subject": {"type": "string", "description": "Email subject"},
				"body": {"type": "string", "description": "Plain-text email body content (or fallback when html_body is provided)"},
				"html_body": {"type": "string", "description": "Optional structured HTML email body (headings, tables, bullet lists, callouts, links). Sent as multipart/alternative alongside plain text."},
				"attachments": {"type": "array", "items": {"type": "string"}, "description": "Optional list of local file paths to attach"}
			},
			"required": ["to", "subject"]
		}`,
		PromptUsageTip:     "Use gmail_send only when direct sending without a draft is explicitly authorized.",
		Risk:               tools.RiskHigh,
		RequiredCapability: "workspace:write",
	}
}

func (t *GmailSendTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailSendArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments: %v", err)), nil
	}

	result, err := t.client.SendGmailMessage(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return &tools.ToolResult{Stdout: result}, nil
}
