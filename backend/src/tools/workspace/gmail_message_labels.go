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

// GmailMessageLabelsArgs defines input parameters for gmail_message_labels.
type GmailMessageLabelsArgs struct {
	Account      string   `json:"account,omitempty"`
	MessageID    string   `json:"message_id,omitempty"`
	MessageIDs   []string `json:"message_ids,omitempty"`
	ThreadID     string   `json:"thread_id,omitempty"`
	AddLabels    []string `json:"add_labels,omitempty"`
	RemoveLabels []string `json:"remove_labels,omitempty"`
}

// GmailMessageLabelsTool applies or removes Gmail labels/tags on messages or threads.
type GmailMessageLabelsTool struct {
	client *GoogleClient
}

func NewGmailMessageLabelsTool(client *GoogleClient) *GmailMessageLabelsTool {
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
	var args GmailMessageLabelsArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return errorToolResult(fmt.Sprintf("invalid arguments for gmail_message_labels: %v", err)), nil
	}

	msgIDs := collectMessageIDs(args.MessageID, args.MessageIDs)
	threadID := strings.TrimSpace(args.ThreadID)

	if threadID != "" && len(msgIDs) > 0 {
		return errorToolResult("specify either 'thread_id' or 'message_id'/'message_ids', not both"), nil
	}
	if threadID == "" && len(msgIDs) == 0 {
		return errorToolResult("one of 'message_id', 'message_ids', or 'thread_id' is required"), nil
	}
	if len(args.AddLabels) == 0 && len(args.RemoveLabels) == 0 {
		return errorToolResult("at least one of 'add_labels' or 'remove_labels' must be non-empty"), nil
	}

	labels, err := fetchAllGmailLabels(ctx, t.client, args.Account)
	if err != nil {
		return errorToolResult(fmt.Sprintf("failed to resolve Gmail labels: %v", err)), nil
	}

	addIDs, err := resolveGmailLabelList(labels, args.AddLabels)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}
	removeIDs, err := resolveGmailLabelList(labels, args.RemoveLabels)
	if err != nil {
		return errorToolResult(err.Error()), nil
	}

	if threadID != "" {
		return t.modifyThreadLabels(ctx, args.Account, threadID, addIDs, removeIDs)
	}
	if len(msgIDs) == 1 {
		return t.modifySingleMessageLabels(ctx, args.Account, msgIDs[0], addIDs, removeIDs)
	}
	return t.batchModifyMessageLabels(ctx, args.Account, msgIDs, addIDs, removeIDs)
}

func (t *GmailMessageLabelsTool) modifySingleMessageLabels(
	ctx context.Context, account, messageID string, addIDs, removeIDs []string,
) (*tools.ToolResult, error) {
	endpoint := fmt.Sprintf("%s/users/me/messages/%s/modify", t.client.gmailBaseURL(), url.PathEscape(messageID))
	payload := buildModifyLabelsPayload(addIDs, removeIDs)

	resp, err := postJSONAuthorized(ctx, t.client, account, endpoint, payload)
	if err != nil {
		return errorToolResult(fmt.Sprintf("failed to modify message labels: %v", err)), nil
	}
	defer resp.Body.Close()

	var result struct {
		ID       string   `json:"id"`
		ThreadID string   `json:"threadId"`
		LabelIDs []string `json:"labelIds"`
	}
	if err := decodeJSONResponse(resp, "Gmail", &result); err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(result)
}

func (t *GmailMessageLabelsTool) batchModifyMessageLabels(
	ctx context.Context, account string, messageIDs, addIDs, removeIDs []string,
) (*tools.ToolResult, error) {
	endpoint := fmt.Sprintf("%s/users/me/messages/batchModify", t.client.gmailBaseURL())
	payload := buildModifyLabelsPayload(addIDs, removeIDs)
	payload["ids"] = messageIDs

	resp, err := postJSONAuthorized(ctx, t.client, account, endpoint, payload)
	if err != nil {
		return errorToolResult(fmt.Sprintf("failed to batch-modify message labels: %v", err)), nil
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var unused any
		if decErr := decodeJSONResponse(resp, "Gmail", &unused); decErr != nil {
			return errorToolResult(decErr.Error()), nil
		}
	}
	return jsonToolResult(map[string]any{
		"modified_count": len(messageIDs),
		"message_ids":    messageIDs,
		"added_labels":   addIDs,
		"removed_labels": removeIDs,
	})
}

func (t *GmailMessageLabelsTool) modifyThreadLabels(
	ctx context.Context, account, threadID string, addIDs, removeIDs []string,
) (*tools.ToolResult, error) {
	endpoint := fmt.Sprintf("%s/users/me/threads/%s/modify", t.client.gmailBaseURL(), url.PathEscape(threadID))
	payload := buildModifyLabelsPayload(addIDs, removeIDs)

	resp, err := postJSONAuthorized(ctx, t.client, account, endpoint, payload)
	if err != nil {
		return errorToolResult(fmt.Sprintf("failed to modify thread labels: %v", err)), nil
	}
	defer resp.Body.Close()

	var result struct {
		ID       string `json:"id"`
		Messages []struct {
			ID       string   `json:"id"`
			LabelIDs []string `json:"labelIds"`
		} `json:"messages"`
	}
	if err := decodeJSONResponse(resp, "Gmail", &result); err != nil {
		return errorToolResult(err.Error()), nil
	}
	return jsonToolResult(map[string]any{
		"thread_id":      result.ID,
		"message_count":  len(result.Messages),
		"added_labels":   addIDs,
		"removed_labels": removeIDs,
	})
}

func postJSONAuthorized(ctx context.Context, client *GoogleClient, account, endpoint string, payload map[string]any) (*http.Response, error) {
	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	return client.DoAuthorizedRequest(ctx, account, http.MethodPost, endpoint, bytes.NewReader(bodyBytes))
}

func buildModifyLabelsPayload(addIDs, removeIDs []string) map[string]any {
	payload := make(map[string]any)
	if len(addIDs) > 0 {
		payload["addLabelIds"] = addIDs
	}
	if len(removeIDs) > 0 {
		payload["removeLabelIds"] = removeIDs
	}
	return payload
}

func collectMessageIDs(single string, many []string) []string {
	seen := make(map[string]bool)
	var ids []string
	add := func(raw string) {
		trimmed := strings.TrimSpace(raw)
		if trimmed != "" && !seen[trimmed] {
			seen[trimmed] = true
			ids = append(ids, trimmed)
		}
	}
	add(single)
	for _, id := range many {
		add(id)
	}
	return ids
}

func fetchAllGmailLabels(ctx context.Context, client *GoogleClient, account string) ([]GmailLabelItem, error) {
	endpoint := fmt.Sprintf("%s/users/me/labels", client.gmailBaseURL())
	resp, err := client.DoAuthorizedRequest(ctx, account, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to list Gmail labels: %w", err)
	}
	defer resp.Body.Close()

	var listResp struct {
		Labels []GmailLabelItem `json:"labels"`
	}
	if err := decodeJSONResponse(resp, "Gmail", &listResp); err != nil {
		return nil, err
	}
	return listResp.Labels, nil
}

func fetchGmailLabelDetail(ctx context.Context, client *GoogleClient, account, labelID string) (*GmailLabelItem, error) {
	endpoint := fmt.Sprintf("%s/users/me/labels/%s", client.gmailBaseURL(), url.PathEscape(labelID))
	resp, err := client.DoAuthorizedRequest(ctx, account, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch Gmail label %q: %w", labelID, err)
	}
	defer resp.Body.Close()

	var item GmailLabelItem
	if err := decodeJSONResponse(resp, "Gmail", &item); err != nil {
		return nil, err
	}
	return &item, nil
}

func resolveGmailLabelID(ctx context.Context, client *GoogleClient, account, labelID, labelName string) (string, error) {
	if id := strings.TrimSpace(labelID); id != "" {
		return id, nil
	}
	name := strings.TrimSpace(labelName)
	if name == "" {
		return "", fmt.Errorf("either 'label_id' or 'label_name' is required")
	}
	labels, err := fetchAllGmailLabels(ctx, client, account)
	if err != nil {
		return "", err
	}
	for _, lbl := range labels {
		if strings.EqualFold(lbl.Name, name) || strings.EqualFold(lbl.ID, name) {
			return lbl.ID, nil
		}
	}
	return "", fmt.Errorf("Gmail label %q not found", name)
}

func resolveGmailLabelList(labels []GmailLabelItem, requested []string) ([]string, error) {
	if len(requested) == 0 {
		return nil, nil
	}
	byID := make(map[string]string, len(labels))
	byName := make(map[string]string, len(labels))
	for _, lbl := range labels {
		byID[strings.ToLower(lbl.ID)] = lbl.ID
		byName[strings.ToLower(lbl.Name)] = lbl.ID
	}

	resolved := make([]string, 0, len(requested))
	for _, raw := range requested {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		key := strings.ToLower(trimmed)
		if id, ok := byID[key]; ok {
			resolved = append(resolved, id)
			continue
		}
		if id, ok := byName[key]; ok {
			resolved = append(resolved, id)
			continue
		}
		return nil, fmt.Errorf("Gmail label %q not found; use gmail_labels_list to see available labels or gmail_label_create to create it", trimmed)
	}
	return resolved, nil
}

func isSystemGmailLabel(labelID string) bool {
	switch strings.ToUpper(strings.TrimSpace(labelID)) {
	case "INBOX", "SPAM", "TRASH", "UNREAD", "STARRED", "IMPORTANT",
		"SENT", "DRAFT", "CHAT", "CATEGORY_PERSONAL", "CATEGORY_SOCIAL",
		"CATEGORY_PROMOTIONS", "CATEGORY_UPDATES", "CATEGORY_FORUMS":
		return true
	default:
		return false
	}
}
