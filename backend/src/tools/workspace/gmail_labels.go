package workspace

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/connectors/google_connector"
	"assistant/src/tools"
)

// GmailLabelsListArgs is defined by the Google connector.
type GmailLabelsListArgs = googleconnector.GmailLabelsListArgs

type GmailLabelsListTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailLabelsListTool(client *googleconnector.GoogleClient) *GmailLabelsListTool {
	return &GmailLabelsListTool{client: client}
}

func (t *GmailLabelsListTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "gmail_labels_list",
		Category:           "workspace",
		Description:        "Lists all Gmail labels/tags (system and user-created) or fetches detailed counts and settings for a specific label.",
		ParameterSchema:    `{"type":"object","properties":{"account":{"type":"string","description":"Complete email address of the account (e.g. 'user@example.com')"},"label_id":{"type":"string","description":"Optional specific label ID to inspect (includes message/thread counts)"},"label_name":{"type":"string","description":"Optional label name to inspect (resolved to label_id automatically)"}}}`,
		PromptUsageTip:     "Use gmail_labels_list to discover existing Gmail tags/labels, inspect unread counts for a tag, or obtain label IDs before editing/deleting/applying tags.",
		Risk:               tools.RiskLow,
		RequiredCapability: "workspace:read",
	}
}

func (t *GmailLabelsListTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailLabelsListArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments for gmail_labels_list: %v", err)), nil
		}
	}

	result, err := t.client.ListGmailLabels(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}

// GmailLabelCreateArgs is defined by the Google connector.
type GmailLabelCreateArgs = googleconnector.GmailLabelCreateArgs

type GmailLabelCreateTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailLabelCreateTool(client *googleconnector.GoogleClient) *GmailLabelCreateTool {
	return &GmailLabelCreateTool{client: client}
}

func (t *GmailLabelCreateTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "gmail_label_create",
		Category:           "workspace",
		Description:        "Creates a new user label/tag in Gmail with optional visibility and color settings.",
		ParameterSchema:    `{"type":"object","properties":{"account":{"type":"string","description":"Complete email address of the account"},"name":{"type":"string","description":"Display name of the new label/tag (supports nested paths like 'Projects/Alpha')"},"label_list_visibility":{"type":"string","enum":["labelShow","labelShowIfUnread","labelHide"],"description":"Visibility in Gmail label list"},"message_list_visibility":{"type":"string","enum":["show","hide"],"description":"Visibility in Gmail message list"},"background_color":{"type":"string","description":"Optional hex background color from Gmail palette (must pair with text_color)"},"text_color":{"type":"string","description":"Optional hex text color from Gmail palette (must pair with background_color)"}},"required":["name"]}`,
		PromptUsageTip:     "Use gmail_label_create to create a new Gmail tag/label before applying it to emails.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *GmailLabelCreateTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailLabelCreateArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_label_create: %v", err)), nil
	}

	result, err := t.client.CreateGmailLabel(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}

// GmailLabelEditArgs is defined by the Google connector.
type GmailLabelEditArgs = googleconnector.GmailLabelEditArgs

type GmailLabelEditTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailLabelEditTool(client *googleconnector.GoogleClient) *GmailLabelEditTool {
	return &GmailLabelEditTool{client: client}
}

func (t *GmailLabelEditTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "gmail_label_edit",
		Category:           "workspace",
		Description:        "Edits an existing Gmail label/tag's name, visibility, or colors.",
		ParameterSchema:    `{"type":"object","properties":{"account":{"type":"string","description":"Complete email address of the account"},"label_id":{"type":"string","description":"ID of the label to edit"},"label_name":{"type":"string","description":"Current name of the label to edit (used if label_id is omitted)"},"name":{"type":"string","description":"New display name for the label"},"label_list_visibility":{"type":"string","enum":["labelShow","labelShowIfUnread","labelHide"]},"message_list_visibility":{"type":"string","enum":["show","hide"]},"background_color":{"type":"string","description":"New hex background color (must pair with text_color)"},"text_color":{"type":"string","description":"New hex text color (must pair with background_color)"}}}`,
		PromptUsageTip:     "Use gmail_label_edit to rename a Gmail tag or change its visibility or color.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "workspace:write",
	}
}

func (t *GmailLabelEditTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailLabelEditArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_label_edit: %v", err)), nil
	}

	result, err := t.client.EditGmailLabel(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}

// GmailLabelDeleteArgs is defined by the Google connector.
type GmailLabelDeleteArgs = googleconnector.GmailLabelDeleteArgs

type GmailLabelDeleteTool struct {
	client *googleconnector.GoogleClient
}

func NewGmailLabelDeleteTool(client *googleconnector.GoogleClient) *GmailLabelDeleteTool {
	return &GmailLabelDeleteTool{client: client}
}

func (t *GmailLabelDeleteTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "gmail_label_delete",
		Category:           "workspace",
		Description:        "Deletes a user-created Gmail label/tag (emails with the label are kept, only the tag is removed).",
		ParameterSchema:    `{"type":"object","properties":{"account":{"type":"string","description":"Complete email address of the account"},"label_id":{"type":"string","description":"ID of the user label to delete"},"label_name":{"type":"string","description":"Name of the user label to delete (used if label_id is omitted)"}}}`,
		PromptUsageTip:     "Use gmail_label_delete only when explicitly asked to delete a user-created Gmail tag. System labels cannot be deleted.",
		Risk:               tools.RiskHigh,
		RequiredCapability: "workspace:write",
	}
}

func (t *GmailLabelDeleteTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args googleconnector.GmailLabelDeleteArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_label_delete: %v", err)), nil
	}

	result, err := t.client.DeleteGmailLabel(ctx, args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if text, ok := result.(string); ok {
		return &tools.ToolResult{Stdout: text}, nil
	}
	return jsonToolResult(result)
}
