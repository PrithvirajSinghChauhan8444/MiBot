package gmail

import (
	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/internal/shared"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
)

const (
	defaultUnreadLimit = 5
	maxUnreadLimit     = 25
)

// GmailReplyArgs defines parameters to reply to an email thread.
type GmailReplyArgs struct {
	Account     string   `json:"account,omitempty"`
	MessageID   string   `json:"message_id"`
	Cc          string   `json:"cc,omitempty"`
	Bcc         string   `json:"bcc,omitempty"`
	Body        string   `json:"body,omitempty"`
	HTMLBody    string   `json:"html_body,omitempty"`
	Attachments []string `json:"attachments,omitempty"`
}

// GmailCheckUnreadArgs defines parameters to query unread emails.
type GmailCheckUnreadArgs struct {
	Account string `json:"account,omitempty"`
	Limit   int    `json:"limit,omitempty"`
}

// GmailSendArgs defines parameters to dispatch an email immediately.
type GmailSendArgs struct {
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

type originalEmailMeta struct {
	ThreadID  string
	From      string
	Subject   string
	MessageID string
}

// ReplyToGmailMessage sends a reply in an existing thread, preserving threading headers.
func (s *Service) ReplyToGmailMessage(ctx context.Context, args GmailReplyArgs) (string, error) {
	if strings.TrimSpace(args.MessageID) == "" || (strings.TrimSpace(args.Body) == "" && strings.TrimSpace(args.HTMLBody) == "") {
		return "", fmt.Errorf("'message_id' and either 'body' or 'html_body' are required")
	}

	origMeta, err := fetchOriginalEmailMeta(ctx, s.client, args.Account, args.MessageID)
	if err != nil {
		return "", err
	}

	rawMsg, err := buildReplyRFC822(origMeta, args)
	if err != nil {
		return "", fmt.Errorf("failed building reply email: %v", err)
	}

	respBody, err := postGmailRawMessage(ctx, s.client, gmailRawPostSpec{
		Account:  args.Account,
		Endpoint: fmt.Sprintf("%s/users/me/messages/send", s.client.GmailBaseURL()),
		Payload: map[string]string{
			"raw":      base64.URLEncoding.EncodeToString(rawMsg),
			"threadId": origMeta.ThreadID,
		},
		LongTransfer: len(args.Attachments) > 0,
	})
	if err != nil {
		return "", fmt.Errorf("failed to send reply: %v", err)
	}
	return fmt.Sprintf("Successfully replied to thread %s: %s", origMeta.ThreadID, string(respBody)), nil
}

// CheckUnreadGmailMessages returns unread summaries, or a message string when inbox is clear.
func (s *Service) CheckUnreadGmailMessages(ctx context.Context, args GmailCheckUnreadArgs) (any, error) {
	limit := shared.ClampPageLimit(args.Limit, defaultUnreadLimit, maxUnreadLimit)
	listURL := fmt.Sprintf("%s/users/me/messages?q=is:unread&maxResults=%d", s.client.GmailBaseURL(), limit)
	resp, err := s.client.DoAuthorizedRequest(ctx, args.Account, http.MethodGet, listURL, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to check unread emails: %v", err)
	}
	defer resp.Body.Close()

	var listData struct {
		ResultSizeEstimate int `json:"resultSizeEstimate"`
		Messages           []struct {
			ID string `json:"id"`
		} `json:"messages"`
	}
	if err := shared.DecodeJSONResponse(resp, "Gmail", &listData); err != nil {
		return nil, err
	}

	if len(listData.Messages) == 0 {
		return "No unread emails found.", nil
	}

	summaries := fetchGmailMetadataSummaries(ctx, s.client, args.Account, listData.Messages)
	return map[string]any{
		"unread_count": len(listData.Messages),
		"messages":     summaries,
	}, nil
}

// SendGmailMessage composes and sends an email immediately.
func (s *Service) SendGmailMessage(ctx context.Context, args GmailSendArgs) (string, error) {
	if strings.TrimSpace(args.To) == "" || strings.TrimSpace(args.Subject) == "" || (strings.TrimSpace(args.Body) == "" && strings.TrimSpace(args.HTMLBody) == "") {
		return "", fmt.Errorf("'to', 'subject', and either 'body' or 'html_body' are required")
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
		return "", fmt.Errorf("failed building email: %v", err)
	}

	respBody, err := postGmailRawMessage(ctx, s.client, gmailRawPostSpec{
		Account:  args.Account,
		Endpoint: fmt.Sprintf("%s/users/me/messages/send", s.client.GmailBaseURL()),
		Payload: map[string]string{
			"raw": base64.URLEncoding.EncodeToString(rawMsg),
		},
		LongTransfer: len(args.Attachments) > 0,
	})
	if err != nil {
		return "", fmt.Errorf("failed to send email: %v", err)
	}
	return fmt.Sprintf("Email sent successfully: %s", string(respBody)), nil
}

func fetchOriginalEmailMeta(ctx context.Context, client *googleconnector.GoogleClient, account, messageID string) (*originalEmailMeta, error) {
	metaEndpoint := fmt.Sprintf(
		"%s/users/me/messages/%s?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Message-ID",
		client.GmailBaseURL(),
		url.PathEscape(strings.TrimSpace(messageID)),
	)
	metaResp, err := client.DoAuthorizedRequest(ctx, account, http.MethodGet, metaEndpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch original email metadata: %w", err)
	}
	defer metaResp.Body.Close()

	var origMsg struct {
		ThreadID string `json:"threadId"`
		Payload  struct {
			Headers []struct {
				Name  string `json:"name"`
				Value string `json:"value"`
			} `json:"headers"`
		} `json:"payload"`
	}
	if err := shared.DecodeJSONResponse(metaResp, "Gmail", &origMsg); err != nil {
		return nil, err
	}

	meta := &originalEmailMeta{ThreadID: origMsg.ThreadID}
	for _, h := range origMsg.Payload.Headers {
		switch strings.ToLower(h.Name) {
		case "from":
			meta.From = h.Value
		case "subject":
			meta.Subject = h.Value
		case "message-id":
			meta.MessageID = h.Value
		}
	}
	if strings.TrimSpace(meta.From) == "" {
		return nil, fmt.Errorf("unable to determine sender from original message")
	}
	return meta, nil
}

func buildReplyRFC822(orig *originalEmailMeta, args GmailReplyArgs) ([]byte, error) {
	subject := strings.TrimSpace(orig.Subject)
	if !strings.HasPrefix(strings.ToLower(subject), "re:") {
		subject = "Re: " + subject
	}
	extraHeaders := map[string]string{}
	if orig.MessageID != "" {
		extraHeaders["In-Reply-To"] = orig.MessageID
		extraHeaders["References"] = orig.MessageID
	}
	return buildRFC822Message(rfc822MessageSpec{
		To:              orig.From,
		Cc:              args.Cc,
		Bcc:             args.Bcc,
		Subject:         subject,
		Body:            args.Body,
		HTMLBody:        args.HTMLBody,
		ExtraHeaders:    extraHeaders,
		AttachmentPaths: args.Attachments,
	})
}

func fetchGmailMetadataSummaries(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account string,
	msgs []struct {
		ID string `json:"id"`
	},
) []GmailMessageItem {
	summaries := make([]GmailMessageItem, 0, len(msgs))
	for _, m := range msgs {
		msgURL := fmt.Sprintf(
			"%s/users/me/messages/%s?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date",
			client.GmailBaseURL(),
			url.PathEscape(m.ID),
		)
		resp, err := client.DoAuthorizedRequest(ctx, account, http.MethodGet, msgURL, nil)
		if err != nil {
			continue
		}

		var detail struct {
			ID       string   `json:"id"`
			Snippet  string   `json:"snippet"`
			LabelIDs []string `json:"labelIds"`
			Payload  struct {
				Headers []struct {
					Name  string `json:"name"`
					Value string `json:"value"`
				} `json:"headers"`
			} `json:"payload"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&detail); err == nil {
			item := GmailMessageItem{
				ID:       detail.ID,
				Snippet:  detail.Snippet,
				LabelIDs: detail.LabelIDs,
			}
			for _, h := range detail.Payload.Headers {
				switch strings.ToLower(h.Name) {
				case "subject":
					item.Subject = h.Value
				case "from":
					item.From = h.Value
				case "date":
					item.Date = h.Value
				}
			}
			summaries = append(summaries, item)
		}
		resp.Body.Close()
	}
	return summaries
}
