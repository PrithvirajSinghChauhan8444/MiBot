package workspace

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"

	"assistant/src/tools"
)

// GmailLabelColor represents the background and text hex colors of a Gmail label.
type GmailLabelColor struct {
	BackgroundColor string `json:"backgroundColor,omitempty"`
	TextColor       string `json:"textColor,omitempty"`
}

// GmailLabelItem represents a Gmail label/tag returned by the Gmail API.
type GmailLabelItem struct {
	ID                    string           `json:"id"`
	Name                  string           `json:"name"`
	Type                  string           `json:"type,omitempty"`
	LabelListVisibility   string           `json:"labelListVisibility,omitempty"`
	MessageListVisibility string           `json:"messageListVisibility,omitempty"`
	MessagesTotal         *int             `json:"messagesTotal,omitempty"`
	MessagesUnread        *int             `json:"messagesUnread,omitempty"`
	ThreadsTotal          *int             `json:"threadsTotal,omitempty"`
	ThreadsUnread         *int             `json:"threadsUnread,omitempty"`
	Color                 *GmailLabelColor `json:"color,omitempty"`
}

// GmailLabelsListArgs defines input parameters for gmail_labels_list.
type GmailLabelsListArgs struct {
	Account   string `json:"account,omitempty"`
	LabelID   string `json:"label_id,omitempty"`
	LabelName string `json:"label_name,omitempty"`
}

// GmailLabelCreateArgs defines input parameters for gmail_label_create.
type GmailLabelCreateArgs struct {
	Account               string `json:"account,omitempty"`
	Name                  string `json:"name"`
	LabelListVisibility   string `json:"label_list_visibility,omitempty"`
	MessageListVisibility string `json:"message_list_visibility,omitempty"`
	BackgroundColor       string `json:"background_color,omitempty"`
	TextColor             string `json:"text_color,omitempty"`
}

// GmailLabelEditArgs defines input parameters for gmail_label_edit.
type GmailLabelEditArgs struct {
	Account               string  `json:"account,omitempty"`
	LabelID               string  `json:"label_id,omitempty"`
	LabelName             string  `json:"label_name,omitempty"`
	Name                  *string `json:"name,omitempty"`
	LabelListVisibility   *string `json:"label_list_visibility,omitempty"`
	MessageListVisibility *string `json:"message_list_visibility,omitempty"`
	BackgroundColor       *string `json:"background_color,omitempty"`
	TextColor             *string `json:"text_color,omitempty"`
}

// GmailLabelDeleteArgs defines input parameters for gmail_label_delete.
type GmailLabelDeleteArgs struct {
	Account   string `json:"account,omitempty"`
	LabelID   string `json:"label_id,omitempty"`
	LabelName string `json:"label_name,omitempty"`
}

// GmailLabelsListTool lists all Gmail labels/tags or fetches details for a specific label.
type GmailLabelsListTool struct {
	client *GoogleClient
}

func NewGmailLabelsListTool(client *GoogleClient) *GmailLabelsListTool {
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
	var args GmailLabelsListArgs
	if argsJSON != "" {
		if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
			return errorToolResult(fmt.Sprintf("invalid arguments for gmail_labels_list: %v", err)), nil
		}
	}

	if strings.TrimSpace(args.LabelID) != "" || strings.TrimSpace(args.LabelName) != "" {
		resolvedID, err := resolveGmailLabelID(ctx, t.client, args.Account, args.LabelID, args.LabelName)
		if err != nil {
			return errorToolResult(err.Error()), nil
		}
		detail, err := fetchGmailLabelDetail(ctx, t.client, args.Account, resolvedID)
		if err != nil {
			return errorToolResult(err.Error()), nil
		}
		return jsonToolResult(detail)
	}

	labels, err := fetchAllGmailLabels(ctx, t.client, args.Account)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(labels)
}

// GmailLabelCreateTool creates a new Gmail label/tag.
type GmailLabelCreateTool struct {
	client *GoogleClient
}

func NewGmailLabelCreateTool(client *GoogleClient) *GmailLabelCreateTool {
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
	var args GmailLabelCreateArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_label_create: %v", err)), nil
	}

	name := strings.TrimSpace(args.Name)
	if name == "" {
		return errorToolResult("'name' is required"), nil
	}

	color, err := buildLabelColor(args.BackgroundColor, args.TextColor)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}

	payload := map[string]any{"name": name}
	if v := strings.TrimSpace(args.LabelListVisibility); v != "" {
		payload["labelListVisibility"] = v
	}
	if v := strings.TrimSpace(args.MessageListVisibility); v != "" {
		payload["messageListVisibility"] = v
	}
	if color != nil {
		payload["color"] = color
	}

	created, err := sendGmailLabelMutation(ctx, t.client, args.Account, http.MethodPost,
		fmt.Sprintf("%s/users/me/labels", t.client.gmailBaseURL()), payload)
	if err != nil {
		return errorToolResult(fmt.Sprintf("failed to create label: %v", err)), nil
	}
	return jsonToolResult(created)
}

// GmailLabelEditTool updates an existing Gmail label/tag.
type GmailLabelEditTool struct {
	client *GoogleClient
}

func NewGmailLabelEditTool(client *GoogleClient) *GmailLabelEditTool {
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
	var args GmailLabelEditArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_label_edit: %v", err)), nil
	}

	resolvedID, err := resolveGmailLabelID(ctx, t.client, args.Account, args.LabelID, args.LabelName)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}

	patchBody, err := buildLabelPatchPayload(args)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if len(patchBody) == 0 {
		return errorToolResult("at least one field to update (name, visibility, or color) must be provided"), nil
	}

	endpoint := fmt.Sprintf("%s/users/me/labels/%s", t.client.gmailBaseURL(), url.PathEscape(resolvedID))
	updated, err := sendGmailLabelMutation(ctx, t.client, args.Account, http.MethodPatch, endpoint, patchBody)
	if err != nil {
		return errorToolResult(fmt.Sprintf("failed to update label: %v", err)), nil
	}
	return jsonToolResult(updated)
}

// GmailLabelDeleteTool deletes a user-created Gmail label/tag.
type GmailLabelDeleteTool struct {
	client *GoogleClient
}

func NewGmailLabelDeleteTool(client *GoogleClient) *GmailLabelDeleteTool {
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
	var args GmailLabelDeleteArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_label_delete: %v", err)), nil
	}

	resolvedID, err := resolveGmailLabelID(ctx, t.client, args.Account, args.LabelID, args.LabelName)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	if isSystemGmailLabel(resolvedID) {
		return errorToolResult(fmt.Sprintf("cannot delete system label %q", resolvedID)), nil
	}

	endpoint := fmt.Sprintf("%s/users/me/labels/%s", t.client.gmailBaseURL(), url.PathEscape(resolvedID))
	resp, err := t.client.DoAuthorizedRequest(ctx, args.Account, http.MethodDelete, endpoint, nil)
	if err != nil {
		return errorToolResult(fmt.Sprintf("failed to delete label: %v", err)), nil
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var unused any
		if decErr := decodeJSONResponse(resp, "Gmail", &unused); decErr != nil {
			return errorToolResult(decErr.Error()), nil
		}
	}

	return jsonToolResult(map[string]any{
		"deleted":  true,
		"label_id": resolvedID,
	})
}

func buildLabelColor(bg, text string) (*GmailLabelColor, error) {
	bgTrim := strings.TrimSpace(bg)
	textTrim := strings.TrimSpace(text)
	if bgTrim == "" && textTrim == "" {
		return nil, nil
	}
	if bgTrim == "" || textTrim == "" {
		return nil, fmt.Errorf("both 'background_color' and 'text_color' must be provided together")
	}
	return &GmailLabelColor{BackgroundColor: bgTrim, TextColor: textTrim}, nil
}

func buildLabelPatchPayload(args GmailLabelEditArgs) (map[string]any, error) {
	patch := make(map[string]any)
	if args.Name != nil && strings.TrimSpace(*args.Name) != "" {
		patch["name"] = strings.TrimSpace(*args.Name)
	}
	if args.LabelListVisibility != nil && strings.TrimSpace(*args.LabelListVisibility) != "" {
		patch["labelListVisibility"] = strings.TrimSpace(*args.LabelListVisibility)
	}
	if args.MessageListVisibility != nil && strings.TrimSpace(*args.MessageListVisibility) != "" {
		patch["messageListVisibility"] = strings.TrimSpace(*args.MessageListVisibility)
	}
	if args.BackgroundColor != nil || args.TextColor != nil {
		var bg, txt string
		if args.BackgroundColor != nil {
			bg = *args.BackgroundColor
		}
		if args.TextColor != nil {
			txt = *args.TextColor
		}
		color, err := buildLabelColor(bg, txt)
		if err != nil {
			return nil, err
		}
		if color != nil {
			patch["color"] = color
		}
	}
	return patch, nil
}

func sendGmailLabelMutation(ctx context.Context, client *GoogleClient, account, method, endpoint string, payload map[string]any) (*GmailLabelItem, error) {
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	resp, err := client.DoAuthorizedRequest(ctx, account, method, endpoint, bytes.NewReader(bodyBytes))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	var item GmailLabelItem
	if err := decodeJSONResponse(resp, "Gmail", &item); err != nil {
		return nil, err
	}
	return &item, nil
}
