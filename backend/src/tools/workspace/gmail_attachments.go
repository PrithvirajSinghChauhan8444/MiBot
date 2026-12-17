package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// GmailDownloadAttachmentArgs is defined by the Google connector.
type GmailDownloadAttachmentArgs = googleconnector.GmailDownloadAttachmentArgs

type GmailDownloadAttachmentTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailDownloadAttachmentTool(client *googleconnector.GoogleClient) *GmailDownloadAttachmentTool {
	return &GmailDownloadAttachmentTool{client: client}
}

func (t *GmailDownloadAttachmentTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "gmail_download_attachment",
		Category:    "workspace",
		Description: "Downloads one or all file attachments from a Gmail message to local disk.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the Google account"},
				"message_id": {"type": "string", "description": "Gmail message ID containing the attachment(s)"},
				"attachment_id": {"type": "string", "description": "Optional specific attachment ID from gmail_read"},
				"filename": {"type": "string", "description": "Optional attachment filename filter"},
				"download_all": {"type": "boolean", "description": "If true (or when no attachment_id/filename is given), downloads all attachments from the message"},
				"destination_path": {"type": "string", "description": "Local file path (for single attachment) or directory path (default: ~/Downloads/Gmail/<message_id>/)"}
			},
			"required": ["message_id"]
		}`,
		PromptUsageTip:     "Use gmail_download_attachment after gmail_read to save email attachments locally.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:read",
	}
}

func (t *GmailDownloadAttachmentTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailDownloadAttachmentArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_download_attachment: %v", err)), nil
	}

	result, err := t.client.DownloadGmailAttachments(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}
