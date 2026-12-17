package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// GmailMessageLabelsArgs is defined by the Google connector.
type GmailMessageLabelsArgs = googleconnector.GmailMessageLabelsArgs

type GmailMessageLabelsTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailMessageLabelsTool(client *googleconnector.GoogleClient) *GmailMessageLabelsTool {
	return &GmailMessageLabelsTool{client: client}
}

func (t *GmailMessageLabelsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "gmail_message_labels",
		Category:    "workspace",
		Description: "Adds or removes Gmail labels/tags (including INBOX, UNREAD, STARRED, IMPORTANT, TRASH, or custom user labels) on one or more messages or an entire thread.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"account": {"type": "string", "description": "Complete email address of the account"},
				"message_id": {"type": "string", "description": "Single Gmail message ID to modify"},
				"message_ids": {"type": "array", "items": {"type": "string"}, "description": "Multiple Gmail message IDs to batch-modify"},
				"thread_id": {"type": "string", "description": "Gmail thread ID to modify (cannot be combined with message_id/message_ids)"},
				"add_labels": {"type": "array", "items": {"type": "string"}, "description": "Label IDs or label names to add (e.g. ['Work', 'STARRED'])"},
				"remove_labels": {"type": "array", "items": {"type": "string"}, "description": "Label IDs or label names to remove (e.g. ['UNREAD', 'INBOX'])"}
			}
		}`,
		PromptUsageTip:     "Use gmail_message_labels to tag/untag, star/unstar, mark read/unread, or archive (remove 'INBOX') emails or threads. Accepts either label IDs or human-readable label names.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *GmailMessageLabelsTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailMessageLabelsArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_message_labels: %v", err)), nil
	}

	result, err := t.client.ModifyGmailMessageLabels(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}
