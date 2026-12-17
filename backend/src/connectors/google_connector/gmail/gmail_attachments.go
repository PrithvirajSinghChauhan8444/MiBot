package gmail

import (
	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/internal/shared"
	"bytes"
	"context"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

var defaultGmailDownloadDir = func() string {
	if home, err := os.UserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
		return filepath.Join(home, ".config", "ai_assistant", "downloads", "gmail")
	}
	return filepath.Join(".config", "ai_assistant", "downloads", "gmail")
}()

// GmailDownloadAttachmentArgs defines parameters for gmail_download_attachment.
type GmailDownloadAttachmentArgs struct {
	Account         string `json:"account,omitempty"`
	MessageID       string `json:"message_id"`
	AttachmentID    string `json:"attachment_id,omitempty"`
	Filename        string `json:"filename,omitempty"`
	DownloadAll     bool   `json:"download_all,omitempty"`
	DestinationPath string `json:"destination_path,omitempty"`
}

// GmailDownloadedAttachment describes a saved Gmail attachment.
type GmailDownloadedAttachment struct {
	AttachmentID   string `json:"attachment_id"`
	Filename       string `json:"filename"`
	MimeType       string `json:"mime_type"`
	SavedPath      string `json:"saved_path"`
	BytesWritten   int64  `json:"bytes_written"`
	SizeHuman      string `json:"size_human"`
	VaultIndexPath string `json:"vault_index_path,omitempty"`
}

// DownloadGmailAttachments saves selected attachments from a message to disk.
func (s *Service) DownloadGmailAttachments(ctx context.Context, args GmailDownloadAttachmentArgs) (any, error) {
	msgID := strings.TrimSpace(args.MessageID)
	if msgID == "" {
		return nil, fmt.Errorf("'message_id' is required")
	}

	detail, err := fetchGmailMessageDetail(ctx, s.client, args.Account, msgID)
	if err != nil {
		return nil, err
	}

	_, _, allAttachments := walkGmailPayload(detail.Payload)
	if len(allAttachments) == 0 {
		return nil, fmt.Errorf("message %q has no attachments", msgID)
	}

	targets := selectGmailAttachments(allAttachments, args)
	if len(targets) == 0 {
		return nil, fmt.Errorf("no matching attachment found in message %q", msgID)
	}

	destHint, err := normalizeAttachmentDestHint(args.DestinationPath, len(targets) > 1)
	if err != nil {
		return nil, err
	}

	saved, err := downloadSelectedAttachments(ctx, s.client, args.Account, msgID, detail.Payload, targets, destHint)
	if err != nil {
		return nil, err
	}

	vaultIndexPath := ""
	for _, item := range saved {
		if item.VaultIndexPath != "" {
			vaultIndexPath = item.VaultIndexPath
		}
	}

	return map[string]any{
		"message_id":       msgID,
		"count":            len(saved),
		"downloaded":       saved,
		"vault_index_path": vaultIndexPath,
	}, nil
}

func normalizeAttachmentDestHint(rawDest string, multipleTargets bool) (string, error) {
	trimmed := strings.TrimSpace(rawDest)
	if !multipleTargets || trimmed == "" {
		return trimmed, nil
	}

	expanded, err := shared.ExpandLocalPath(trimmed)
	if err != nil {
		return "", err
	}
	if info, err := os.Stat(expanded); err == nil && !info.IsDir() {
		return "", fmt.Errorf("destination_path %q is a file; specify a directory when downloading multiple attachments", rawDest)
	}
	if !strings.HasSuffix(trimmed, "/") && !strings.HasSuffix(trimmed, string(filepath.Separator)) {
		return trimmed + string(filepath.Separator), nil
	}
	return trimmed, nil
}

func downloadSelectedAttachments(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account, msgID string,
	root gmailMessagePart,
	targets []GmailAttachmentInfo,
	destHint string,
) ([]GmailDownloadedAttachment, error) {
	defaultDir, err := shared.ResolveSystemDownloadsDir(client.DownloadsBase(), "Gmail", shared.SanitizeDownloadFilename(msgID, "message"))
	if err != nil {
		return nil, err
	}
	saved := make([]GmailDownloadedAttachment, 0, len(targets))

	for _, att := range targets {
		rawBytes, err := fetchAttachmentBytes(ctx, client, account, msgID, root, att.AttachmentID)
		if err != nil {
			return nil, err
		}

		targetPath, err := shared.ResolveDestinationFilePath(destHint, defaultDir, att.Filename)
		if err != nil {
			return nil, err
		}

		written, err := shared.AtomicWriteFromReader(targetPath, bytes.NewReader(rawBytes))
		if err != nil {
			return nil, err
		}

		entry := GmailDownloadedAttachment{
			AttachmentID: att.AttachmentID,
			Filename:     att.Filename,
			MimeType:     att.MimeType,
			SavedPath:    targetPath,
			BytesWritten: written,
			SizeHuman:    shared.FormatByteSize(written),
		}
		if idxPath, idxErr := shared.RecordDownloadedFileInVault(client.VaultDir(), shared.DownloadIndexRecord{
			Section:   "Gmail Attachments",
			Filename:  filepath.Base(targetPath),
			SavedPath: targetPath,
			SizeHuman: entry.SizeHuman,
			Account:   account,
			Reference: "message_id: " + msgID,
		}); idxErr == nil {
			entry.VaultIndexPath = idxPath
		}
		saved = append(saved, entry)
	}
	return saved, nil
}

func selectGmailAttachments(all []GmailAttachmentInfo, args GmailDownloadAttachmentArgs) []GmailAttachmentInfo {
	wantID := strings.TrimSpace(args.AttachmentID)
	wantName := strings.TrimSpace(args.Filename)
	if args.DownloadAll || (wantID == "" && wantName == "") {
		return all
	}

	var matched []GmailAttachmentInfo
	for _, att := range all {
		if wantID != "" {
			if att.AttachmentID == wantID && (wantName == "" || strings.EqualFold(att.Filename, wantName)) {
				matched = append(matched, att)
			}
			continue
		}
		if wantName != "" && strings.EqualFold(att.Filename, wantName) {
			matched = append(matched, att)
		}
	}
	return matched
}

func fetchAttachmentBytes(
	ctx context.Context,
	client *googleconnector.GoogleClient,
	account, messageID string,
	root gmailMessagePart,
	attachmentID string,
) ([]byte, error) {
	if strings.HasPrefix(attachmentID, "inline:") {
		partKey := strings.TrimPrefix(attachmentID, "inline:")
		if inlineData, ok := findInlinePartData(root, partKey, "root"); ok {
			return decodeBase64URL(inlineData)
		}
		return nil, fmt.Errorf("inline attachment part %q not found", partKey)
	}

	endpoint := fmt.Sprintf("%s/users/me/messages/%s/attachments/%s",
		client.GmailBaseURL(),
		url.PathEscape(messageID),
		url.PathEscape(attachmentID),
	)
	resp, err := client.DoAuthorizedRawRequest(ctx, account, http.MethodGet, endpoint, googleconnector.AuthorizedRequestOptions{
		Headers:      map[string]string{"Accept": "application/json"},
		LongTransfer: true,
	})
	if err != nil {
		return nil, fmt.Errorf("failed fetching attachment %q: %w", attachmentID, err)
	}
	defer resp.Body.Close()

	var payload struct {
		Data string `json:"data"`
	}
	if err := shared.DecodeJSONResponse(resp, "Gmail attachment", &payload); err != nil {
		return nil, err
	}
	decoded, err := decodeBase64URL(payload.Data)
	if err != nil {
		return nil, fmt.Errorf("failed decoding attachment base64url payload: %w", err)
	}
	return decoded, nil
}

func findInlinePartData(part gmailMessagePart, targetKey, fallbackPath string) (string, bool) {
	if resolvePartKey(part, fallbackPath) == targetKey && part.Body.Data != "" {
		return part.Body.Data, true
	}
	for idx, child := range part.Parts {
		childPath := fmt.Sprintf("%s.%d", fallbackPath, idx)
		if data, ok := findInlinePartData(child, targetKey, childPath); ok {
			return data, true
		}
	}
	return "", false
}
