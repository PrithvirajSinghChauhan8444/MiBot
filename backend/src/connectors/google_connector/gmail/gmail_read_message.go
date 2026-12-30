package gmail

import (
	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/internal/shared"
	"context"
	"encoding/base64"
	"fmt"
	"net/http"
	"net/url"
	"strings"
)

// GmailReadArgs defines input parameters for gmail_read.
type GmailReadArgs struct {
	Account   string `json:"account,omitempty"`
	MessageID string `json:"message_id"`
}

// GmailAttachmentInfo describes an attachment discovered inside a Gmail message.
type GmailAttachmentInfo struct {
	AttachmentID string `json:"attachment_id"`
	Filename     string `json:"filename"`
	MimeType     string `json:"mime_type"`
	Size         int64  `json:"size"`
	SizeHuman    string `json:"size_human"`
}

// GmailReadResult represents parsed headers, body, and attachments of an email.
type GmailReadResult struct {
	ID          string                `json:"id"`
	ThreadID    string                `json:"thread_id,omitempty"`
	LabelIDs    []string              `json:"label_ids,omitempty"`
	Subject     string                `json:"subject"`
	From        string                `json:"from"`
	To          string                `json:"to"`
	Date        string                `json:"date"`
	Body        string                `json:"body"`
	Attachments []GmailAttachmentInfo `json:"attachments,omitempty"`
}

type gmailMessagePart struct {
	PartID   string `json:"partId"`
	MimeType string `json:"mimeType"`
	Filename string `json:"filename"`
	Headers  []struct {
		Name  string `json:"name"`
		Value string `json:"value"`
	} `json:"headers"`
	Body struct {
		AttachmentID string `json:"attachmentId"`
		Size         int64  `json:"size"`
		Data         string `json:"data"`
	} `json:"body"`
	Parts []gmailMessagePart `json:"parts"`
}

type gmailMessageDetail struct {
	ID       string           `json:"id"`
	ThreadID string           `json:"threadId"`
	LabelIDs []string         `json:"labelIds"`
	Snippet  string           `json:"snippet"`
	Payload  gmailMessagePart `json:"payload"`
}

// ReadGmailMessage fetches and parses one Gmail message (headers, body, attachments).
func (s *Service) ReadGmailMessage(ctx context.Context, args GmailReadArgs) (GmailReadResult, error) {
	if strings.TrimSpace(args.MessageID) == "" {
		return GmailReadResult{}, fmt.Errorf("message_id cannot be empty")
	}

	detail, err := fetchGmailMessageDetail(ctx, s.client, args.Account, args.MessageID)
	if err != nil {
		return GmailReadResult{}, err
	}

	result := buildGmailReadResult(detail)
	return result, nil
}

func buildGmailReadResult(detail *gmailMessageDetail) GmailReadResult {
	result := GmailReadResult{
		ID:       detail.ID,
		ThreadID: detail.ThreadID,
		LabelIDs: detail.LabelIDs,
	}
	for _, h := range detail.Payload.Headers {
		switch strings.ToLower(h.Name) {
		case "subject":
			result.Subject = h.Value
		case "from":
			result.From = h.Value
		case "to":
			result.To = h.Value
		case "date":
			result.Date = h.Value
		}
	}

	plainBody, htmlBody, attachments := walkGmailPayload(detail.Payload)
	if plainBody != "" {
		result.Body = plainBody
	} else if htmlBody != "" {
		result.Body = htmlBody
	} else {
		result.Body = "(empty message body)"
	}
	result.Attachments = attachments
	return result
}

func fetchGmailMessageDetail(ctx context.Context, client *googleconnector.GoogleClient, account, messageID string) (*gmailMessageDetail, error) {
	endpoint := fmt.Sprintf("%s/users/me/messages/%s?format=full", client.GmailBaseURL(), url.PathEscape(strings.TrimSpace(messageID)))
	resp, err := client.DoAuthorizedRequest(ctx, account, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch message: %w", err)
	}
	defer resp.Body.Close()

	var detail gmailMessageDetail
	if err := shared.DecodeJSONResponse(resp, "Gmail", &detail); err != nil {
		return nil, err
	}
	return &detail, nil
}

func walkGmailPayload(part gmailMessagePart) (plainBody string, htmlBody string, attachments []GmailAttachmentInfo) {
	return walkGmailPayloadNode(part, "root")
}

func resolvePartKey(part gmailMessagePart, fallbackPath string) string {
	if part.PartID != "" {
		return part.PartID
	}
	return fallbackPath
}

func walkGmailPayloadNode(part gmailMessagePart, fallbackPath string) (plainBody string, htmlBody string, attachments []GmailAttachmentInfo) {
	partKey := resolvePartKey(part, fallbackPath)
	if part.Body.AttachmentID != "" || (part.Filename != "" && part.Body.Data != "") {
		name := part.Filename
		if name == "" {
			name = fmt.Sprintf("attachment_%s", partKey)
		}
		attID := part.Body.AttachmentID
		if attID == "" {
			attID = "inline:" + partKey
		}
		attachments = append(attachments, GmailAttachmentInfo{
			AttachmentID: attID,
			Filename:     name,
			MimeType:     part.MimeType,
			Size:         part.Body.Size,
			SizeHuman:    shared.FormatByteSize(part.Body.Size),
		})
	}

	// Only treat inline data as the email body when the MIME part is not a named attachment.
	if part.Body.Data != "" && part.Body.AttachmentID == "" && part.Filename == "" {
		mimeLower := strings.ToLower(part.MimeType)
		if decoded, err := decodeBase64URL(part.Body.Data); err == nil {
			switch {
			case mimeLower == "text/plain" || mimeLower == "":
				if plainBody == "" {
					plainBody = string(decoded)
				}
			case mimeLower == "text/html":
				if htmlBody == "" {
					htmlBody = string(decoded)
				}
			}
		}
	}

	for idx, child := range part.Parts {
		childPath := fmt.Sprintf("%s.%d", fallbackPath, idx)
		cp, ch, ca := walkGmailPayloadNode(child, childPath)
		if plainBody == "" && cp != "" {
			plainBody = cp
		}
		if htmlBody == "" && ch != "" {
			htmlBody = ch
		}
		attachments = append(attachments, ca...)
	}
	return plainBody, htmlBody, attachments
}

func decodeBase64URL(encoded string) ([]byte, error) {
	s := strings.ReplaceAll(encoded, "-", "+")
	s = strings.ReplaceAll(s, "_", "/")
	switch len(s) % 4 {
	case 2:
		s += "=="
	case 3:
		s += "="
	}
	return base64.StdEncoding.DecodeString(s)
}

// DecodeBase64URL decodes a base64url-encoded Gmail payload segment.
func DecodeBase64URL(encoded string) ([]byte, error) {
	return decodeBase64URL(encoded)
}
