package gmail

import (
	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/internal/shared"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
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

// ListGmailLabels returns one label detail (when label_id/label_name given) or all labels.
func (s *Service) ListGmailLabels(ctx context.Context, args GmailLabelsListArgs) (any, error) {
	if strings.TrimSpace(args.LabelID) != "" || strings.TrimSpace(args.LabelName) != "" {
		resolvedID, err := resolveGmailLabelID(ctx, s.client, args.Account, args.LabelID, args.LabelName)
		if err != nil {
			return nil, err
		}
		detail, err := fetchGmailLabelDetail(ctx, s.client, args.Account, resolvedID)
		if err != nil {
			return nil, err
		}
		return detail, nil
	}

	labels, err := fetchAllGmailLabels(ctx, s.client, args.Account)
	if err != nil {
		return nil, err
	}
	return labels, nil
}

// CreateGmailLabel creates a user label/tag.
func (s *Service) CreateGmailLabel(ctx context.Context, args GmailLabelCreateArgs) (*GmailLabelItem, error) {
	name := strings.TrimSpace(args.Name)
	if name == "" {
		return nil, fmt.Errorf("'name' is required")
	}

	color, err := buildLabelColor(args.BackgroundColor, args.TextColor)
	if err != nil {
		return nil, err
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

	created, err := sendGmailLabelMutation(ctx, s.client, args.Account, http.MethodPost,
		fmt.Sprintf("%s/users/me/labels", s.client.GmailBaseURL()), payload)
	if err != nil {
		return nil, fmt.Errorf("failed to create label: %v", err)
	}
	return created, nil
}

// EditGmailLabel updates a label's name, visibility, or color.
func (s *Service) EditGmailLabel(ctx context.Context, args GmailLabelEditArgs) (*GmailLabelItem, error) {
	resolvedID, err := resolveGmailLabelID(ctx, s.client, args.Account, args.LabelID, args.LabelName)
	if err != nil {
		return nil, err
	}

	patchBody, err := buildLabelPatchPayload(args)
	if err != nil {
		return nil, err
	}
	if len(patchBody) == 0 {
		return nil, fmt.Errorf("at least one field to update (name, visibility, or color) must be provided")
	}

	endpoint := fmt.Sprintf("%s/users/me/labels/%s", s.client.GmailBaseURL(), url.PathEscape(resolvedID))
	updated, err := sendGmailLabelMutation(ctx, s.client, args.Account, http.MethodPatch, endpoint, patchBody)
	if err != nil {
		return nil, fmt.Errorf("failed to update label: %v", err)
	}
	return updated, nil
}

// DeleteGmailLabel deletes a user label (emails are kept).
func (s *Service) DeleteGmailLabel(ctx context.Context, args GmailLabelDeleteArgs) (any, error) {
	resolvedID, err := resolveGmailLabelID(ctx, s.client, args.Account, args.LabelID, args.LabelName)
	if err != nil {
		return nil, err
	}
	if isSystemGmailLabel(resolvedID) {
		return nil, fmt.Errorf("cannot delete system label %q", resolvedID)
	}

	endpoint := fmt.Sprintf("%s/users/me/labels/%s", s.client.GmailBaseURL(), url.PathEscape(resolvedID))
	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodDelete, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to delete label: %v", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		var unused any
		if decErr := shared.DecodeJSONResponse(resp, "Gmail", &unused); decErr != nil {
			return nil, decErr
		}
	}

	return map[string]any{
		"deleted":  true,
		"label_id": resolvedID,
	}, nil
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

func sendGmailLabelMutation(ctx context.Context, client *googleconnector.GoogleClient, account, method, endpoint string, payload map[string]any) (*GmailLabelItem, error) {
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
	if err := shared.DecodeJSONResponse(resp, "Gmail", &item); err != nil {
		return nil, err
	}
	return &item, nil
}
