package googleconnector

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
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

// ModifyGmailMessageLabels adds/removes labels on messages or a thread.
func (gc *GoogleClient) ModifyGmailMessageLabels(ctx context.Context, args GmailMessageLabelsArgs) (any, error) {
	msgIDs := collectMessageIDs(args.MessageID, args.MessageIDs)
	threadID := strings.TrimSpace(args.ThreadID)

	if threadID != "" && len(msgIDs) > 0 {
		return nil, fmt.Errorf("specify either 'thread_id' or 'message_id'/'message_ids', not both")
	}
	if threadID == "" && len(msgIDs) == 0 {
		return nil, fmt.Errorf("one of 'message_id', 'message_ids', or 'thread_id' is required")
	}
	if len(args.AddLabels) == 0 && len(args.RemoveLabels) == 0 {
		return nil, fmt.Errorf("at least one of 'add_labels' or 'remove_labels' must be non-empty")
	}

	labels, err := fetchAllGmailLabels(ctx, gc, args.Account)
	if err != nil {
		return nil, fmt.Errorf("failed to resolve Gmail labels: %v", err)
	}

	addIDs, err := resolveGmailLabelList(labels, args.AddLabels)
	if err != nil {
		return nil, err
	}
	removeIDs, err := resolveGmailLabelList(labels, args.RemoveLabels)
	if err != nil {
		return nil, err
	}

	if threadID != "" {
		return gc.modifyThreadLabels(ctx, args.Account, threadID, addIDs, removeIDs)
	}
	if len(msgIDs) == 1 {
		return gc.modifySingleMessageLabels(ctx, args.Account, msgIDs[0], addIDs, removeIDs)
	}
	return gc.batchModifyMessageLabels(ctx, args.Account, msgIDs, addIDs, removeIDs)
}

func (gc *GoogleClient) modifySingleMessageLabels(
	ctx context.Context, account, messageID string, addIDs, removeIDs []string,
) (any, error) {
	endpoint := fmt.Sprintf("%s/users/me/messages/%s/modify", gc.gmailBaseURL(), url.PathEscape(messageID))
	payload := buildModifyLabelsPayload(addIDs, removeIDs)

	resp, err := postJSONAuthorized(ctx, gc, account, endpoint, payload)
	if err != nil {
		return nil, fmt.Errorf("failed to modify message labels: %v", err)
	}
	defer resp.Body.Close()

	var result struct {
		ID       string   `json:"id"`
		ThreadID string   `json:"threadId"`
		LabelIDs []string `json:"labelIds"`
	}
	if err := decodeJSONResponse(resp, "Gmail", &result); err != nil {
		return nil, err
	}
	return result, nil
}

func (gc *GoogleClient) batchModifyMessageLabels(
	ctx context.Context, account string, messageIDs, addIDs, removeIDs []string,
) (any, error) {
	endpoint := fmt.Sprintf("%s/users/me/messages/batchModify", gc.gmailBaseURL())
	payload := buildModifyLabelsPayload(addIDs, removeIDs)
	payload["ids"] = messageIDs

	resp, err := postJSONAuthorized(ctx, gc, account, endpoint, payload)
	if err != nil {
		return nil, fmt.Errorf("failed to batch-modify message labels: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var unused any
		if decErr := decodeJSONResponse(resp, "Gmail", &unused); decErr != nil {
			return nil, decErr
		}
	}
	return map[string]any{
		"modified_count": len(messageIDs),
		"message_ids":    messageIDs,
		"added_labels":   addIDs,
		"removed_labels": removeIDs,
	}, nil
}

func (gc *GoogleClient) modifyThreadLabels(
	ctx context.Context, account, threadID string, addIDs, removeIDs []string,
) (any, error) {
	endpoint := fmt.Sprintf("%s/users/me/threads/%s/modify", gc.gmailBaseURL(), url.PathEscape(threadID))
	payload := buildModifyLabelsPayload(addIDs, removeIDs)

	resp, err := postJSONAuthorized(ctx, gc, account, endpoint, payload)
	if err != nil {
		return nil, fmt.Errorf("failed to modify thread labels: %v", err)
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
		return nil, err
	}
	return map[string]any{
		"thread_id":      result.ID,
		"message_count":  len(result.Messages),
		"added_labels":   addIDs,
		"removed_labels": removeIDs,
	}, nil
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
