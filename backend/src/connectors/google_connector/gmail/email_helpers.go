package gmail

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"assistant/src/connectors/google_connector"
	"assistant/src/connectors/google_connector/internal/shared"
)

const maxGmailAttachmentTotalBytes = 25 * 1024 * 1024

var htmlTagRegex = regexp.MustCompile(`<[^>]+>`)

// RFC822MessageSpec describes an email message to compose (see BuildRFC822Message).
type RFC822MessageSpec = rfc822MessageSpec

type rfc822MessageSpec struct {
	To              string
	Cc              string
	Bcc             string
	ReplyTo         string
	Subject         string
	Body            string
	HTMLBody        string
	ExtraHeaders    map[string]string
	AttachmentPaths []string
}

type gmailRawPostSpec struct {
	Account      string
	Endpoint     string
	Payload      any
	LongTransfer bool
}

func postGmailRawMessage(ctx context.Context, client *googleconnector.GoogleClient, spec gmailRawPostSpec) ([]byte, error) {
	payloadBytes, err := json.Marshal(spec.Payload)
	if err != nil {
		return nil, fmt.Errorf("failed marshaling Gmail payload: %w", err)
	}

	resp, err := client.DoAuthorizedRawRequest(ctx, spec.Account, http.MethodPost, spec.Endpoint, googleconnector.AuthorizedRequestOptions{
		Headers: map[string]string{
			"Content-Type": "application/json",
			"Accept":       "application/json",
		},
		Body:                  bytes.NewReader(payloadBytes),
		ExplicitContentLength: shared.Int64Ptr(int64(len(payloadBytes))),
		LongTransfer:          spec.LongTransfer,
	})
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	bodyBytes, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return nil, fmt.Errorf("Gmail API error (%d): %s", resp.StatusCode, strings.TrimSpace(string(bodyBytes)))
	}
	return bodyBytes, nil
}

func sanitizeEmailHeaderValue(raw string) string {
	replacer := strings.NewReplacer("\r", " ", "\n", " ")
	return strings.TrimSpace(replacer.Replace(raw))
}

func buildRFC822Message(spec rfc822MessageSpec) ([]byte, error) {
	cleanPaths := shared.FilterNonEmptyStrings(spec.AttachmentPaths)
	htmlBody := strings.TrimSpace(spec.HTMLBody)
	plainBody := spec.Body
	if htmlBody != "" && strings.TrimSpace(plainBody) == "" {
		plainBody = stripHTMLToPlainText(htmlBody)
	}

	var buf bytes.Buffer
	buf.WriteString(fmt.Sprintf("To: %s\r\n", sanitizeEmailHeaderValue(spec.To)))
	if cc := sanitizeEmailHeaderValue(spec.Cc); cc != "" {
		buf.WriteString(fmt.Sprintf("Cc: %s\r\n", cc))
	}
	if bcc := sanitizeEmailHeaderValue(spec.Bcc); bcc != "" {
		buf.WriteString(fmt.Sprintf("Bcc: %s\r\n", bcc))
	}
	if replyTo := sanitizeEmailHeaderValue(spec.ReplyTo); replyTo != "" {
		buf.WriteString(fmt.Sprintf("Reply-To: %s\r\n", replyTo))
	}
	encodedSubject := mime.QEncoding.Encode("utf-8", sanitizeEmailHeaderValue(spec.Subject))
	buf.WriteString(fmt.Sprintf("Subject: %s\r\n", encodedSubject))
	for k, v := range spec.ExtraHeaders {
		cleanKey := sanitizeEmailHeaderValue(k)
		cleanVal := sanitizeEmailHeaderValue(v)
		if cleanKey != "" && cleanVal != "" {
			buf.WriteString(fmt.Sprintf("%s: %s\r\n", cleanKey, cleanVal))
		}
	}
	buf.WriteString("MIME-Version: 1.0\r\n")

	if len(cleanPaths) == 0 && htmlBody == "" {
		buf.WriteString("Content-Type: text/plain; charset=UTF-8\r\n\r\n")
		buf.WriteString(plainBody)
		return buf.Bytes(), nil
	}

	if len(cleanPaths) == 0 {
		return writeAlternativeBodyEmail(&buf, plainBody, htmlBody)
	}

	return writeMultipartEmail(&buf, plainBody, htmlBody, cleanPaths)
}

func stripHTMLToPlainText(rawHTML string) string {
	replacer := strings.NewReplacer(
		"<br>", "\n", "<br/>", "\n", "<br />", "\n",
		"</p>", "\n\n", "</div>", "\n", "</tr>", "\n", "</li>", "\n",
		"</h1>", "\n\n", "</h2>", "\n\n", "</h3>", "\n\n",
	)
	normalized := replacer.Replace(rawHTML)
	stripped := htmlTagRegex.ReplaceAllString(normalized, "")
	return strings.TrimSpace(html.UnescapeString(stripped))
}

func writeAlternativeBodyEmail(buf *bytes.Buffer, plainBody, htmlBody string) ([]byte, error) {
	writer := multipart.NewWriter(buf)
	buf.WriteString(fmt.Sprintf("Content-Type: multipart/alternative; boundary=%q\r\n\r\n", writer.Boundary()))

	if err := writeAlternativeTextAndHTMLParts(writer, plainBody, htmlBody); err != nil {
		return nil, err
	}
	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("failed finalizing multipart/alternative email: %w", err)
	}
	return buf.Bytes(), nil
}

func writeAlternativeTextAndHTMLParts(writer *multipart.Writer, plainBody, htmlBody string) error {
	textHeader := make(textproto.MIMEHeader)
	textHeader.Set("Content-Type", "text/plain; charset=UTF-8")
	textPart, err := writer.CreatePart(textHeader)
	if err != nil {
		return fmt.Errorf("failed to create text MIME part: %w", err)
	}
	if _, err := textPart.Write([]byte(plainBody)); err != nil {
		return fmt.Errorf("failed writing text MIME part: %w", err)
	}

	htmlHeader := make(textproto.MIMEHeader)
	htmlHeader.Set("Content-Type", "text/html; charset=UTF-8")
	htmlPart, err := writer.CreatePart(htmlHeader)
	if err != nil {
		return fmt.Errorf("failed to create HTML MIME part: %w", err)
	}
	if _, err := htmlPart.Write([]byte(htmlBody)); err != nil {
		return fmt.Errorf("failed writing HTML MIME part: %w", err)
	}
	return nil
}

func writeMultipartEmail(buf *bytes.Buffer, plainBody, htmlBody string, attachmentPaths []string) ([]byte, error) {
	writer := multipart.NewWriter(buf)
	buf.WriteString(fmt.Sprintf("Content-Type: multipart/mixed; boundary=%q\r\n\r\n", writer.Boundary()))

	if htmlBody == "" {
		textHeader := make(textproto.MIMEHeader)
		textHeader.Set("Content-Type", "text/plain; charset=UTF-8")
		textPart, err := writer.CreatePart(textHeader)
		if err != nil {
			return nil, fmt.Errorf("failed to create text MIME part: %w", err)
		}
		if _, err := textPart.Write([]byte(plainBody)); err != nil {
			return nil, fmt.Errorf("failed writing email body MIME part: %w", err)
		}
	} else {
		var altBuf bytes.Buffer
		altWriter := multipart.NewWriter(&altBuf)
		if err := writeAlternativeTextAndHTMLParts(altWriter, plainBody, htmlBody); err != nil {
			return nil, err
		}
		if err := altWriter.Close(); err != nil {
			return nil, fmt.Errorf("failed finalizing nested alternative body: %w", err)
		}
		altHeader := make(textproto.MIMEHeader)
		altHeader.Set("Content-Type", fmt.Sprintf("multipart/alternative; boundary=%q", altWriter.Boundary()))
		altPart, err := writer.CreatePart(altHeader)
		if err != nil {
			return nil, fmt.Errorf("failed creating nested alternative part: %w", err)
		}
		if _, err := altPart.Write(altBuf.Bytes()); err != nil {
			return nil, fmt.Errorf("failed writing nested alternative part: %w", err)
		}
	}

	var totalSize int64
	for _, rawPath := range attachmentPaths {
		resolved, info, err := validateLocalAttachmentFile(rawPath)
		if err != nil {
			return nil, err
		}
		totalSize += info.Size()
		if totalSize > maxGmailAttachmentTotalBytes {
			return nil, fmt.Errorf("total attachment size exceeds Gmail 25 MB limit")
		}

		fileBytes, err := os.ReadFile(resolved)
		if err != nil {
			return nil, fmt.Errorf("failed reading attachment %q: %w", rawPath, err)
		}
		if err := writeBase64AttachmentPart(writer, filepath.Base(resolved), fileBytes); err != nil {
			return nil, err
		}
	}

	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("failed finalizing multipart email: %w", err)
	}
	return buf.Bytes(), nil
}

func validateLocalAttachmentFile(rawPath string) (string, os.FileInfo, error) {
	resolved, err := shared.ExpandLocalPath(rawPath)
	if err != nil {
		return "", nil, err
	}
	info, err := os.Stat(resolved)
	if err != nil {
		return "", nil, fmt.Errorf("attachment %q not accessible: %w", rawPath, err)
	}
	if info.IsDir() {
		return "", nil, fmt.Errorf("attachment %q is a directory, not a file", rawPath)
	}
	return resolved, info, nil
}

func writeBase64AttachmentPart(writer *multipart.Writer, filename string, data []byte) error {
	safeName := shared.SanitizeDownloadFilename(filename, "attachment.bin")
	sample := data
	if len(sample) > 512 {
		sample = sample[:512]
	}
	mimeType := shared.DetectFileMimeType(safeName, sample)

	header := make(textproto.MIMEHeader)
	header.Set("Content-Type", fmt.Sprintf("%s; name=%q", mimeType, safeName))
	header.Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", safeName))
	header.Set("Content-Transfer-Encoding", "base64")

	part, err := writer.CreatePart(header)
	if err != nil {
		return fmt.Errorf("failed creating attachment part for %q: %w", safeName, err)
	}

	encoded := base64.StdEncoding.EncodeToString(data)
	for i := 0; i < len(encoded); i += 76 {
		end := i + 76
		if end > len(encoded) {
			end = len(encoded)
		}
		if _, err := part.Write([]byte(encoded[i:end] + "\r\n")); err != nil {
			return fmt.Errorf("failed writing attachment %q: %w", safeName, err)
		}
	}
	return nil
}

// BuildRFC822Message composes a sanitized RFC822 email message.

func BuildRFC822Message(spec RFC822MessageSpec) ([]byte, error) {
	return buildRFC822Message(spec)
}
