package googleconnector

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"
)

type GmailSendDraftArgs struct {
	Account     string   `json:"account,omitempty"`
	To          string   `json:"to"`
	Cc          string   `json:"cc,omitempty"`
	Bcc         string   `json:"bcc,omitempty"`
	ReplyTo     string   `json:"reply_to,omitempty"`
	Subject     string   `json:"subject"`
	Body        string   `json:"body,omitempty"`
	HTMLBody    string   `json:"html_body,omitempty"`
	Attachments []string `json:"attachments,omitempty"`
}

// CreateGmailDraft creates a Gmail draft (not sent) and returns a confirmation string.
func (gc *GoogleClient) CreateGmailDraft(ctx context.Context, args GmailSendDraftArgs) (string, error) {
	if strings.TrimSpace(args.To) == "" || strings.TrimSpace(args.Subject) == "" {
		return "", fmt.Errorf("'to' and 'subject' cannot be empty")
	}
	if strings.TrimSpace(args.Body) == "" && strings.TrimSpace(args.HTMLBody) == "" {
		return "", fmt.Errorf("either 'body' or 'html_body' must be provided")
	}

	rawMsg, err := buildRFC822Message(rfc822MessageSpec{
		To:              args.To,
		Cc:              args.Cc,
		Bcc:             args.Bcc,
		ReplyTo:         args.ReplyTo,
		Subject:         args.Subject,
		Body:            args.Body,
		HTMLBody:        args.HTMLBody,
		AttachmentPaths: args.Attachments,
	})
	if err != nil {
		return "", fmt.Errorf("failed building email draft: %v", err)
	}

	respBytes, err := postGmailRawMessage(ctx, gc, gmailRawPostSpec{
		Account:  args.Account,
		Endpoint: fmt.Sprintf("%s/users/me/drafts", gc.gmailBaseURL()),
		Payload: map[string]any{
			"message": map[string]string{
				"raw": base64.URLEncoding.EncodeToString(rawMsg),
			},
		},
		LongTransfer: len(args.Attachments) > 0,
	})
	if err != nil {
		return "", fmt.Errorf("failed to create draft: %v", err)
	}

	var draftResp struct {
		ID      string `json:"id"`
		Message struct {
			ID string `json:"id"`
		} `json:"message"`
	}
	_ = json.Unmarshal(respBytes, &draftResp)
	return fmt.Sprintf("Draft created successfully. Draft ID: %s, Message ID: %s", draftResp.ID, draftResp.Message.ID), nil
}
