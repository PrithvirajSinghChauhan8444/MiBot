package mcp

import (
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"assistant/src/tools"
)

const maxMCPMediaBytes = 25 * 1024 * 1024

// decodeMCPMediaAttachments converts MCP image content blocks into local media
// attachments the multimodal model layer can read. Unsupported content blocks
// are ignored; malformed image blocks are reported as warnings so the text
// tool output is still returned.
func decodeMCPMediaAttachments(items []ContentItem) ([]tools.MediaAttachment, []string) {
	var attachments []tools.MediaAttachment
	var warnings []string

	for idx, item := range items {
		mimeType := strings.TrimSpace(item.MimeType)
		isImage := strings.EqualFold(item.Type, "image") || strings.HasPrefix(strings.ToLower(mimeType), "image/")
		if !isImage {
			continue
		}
		if mimeType == "" {
			mimeType = "image/jpeg"
		}
		raw, warning := decodeImageBlock(idx, item.Data, mimeType)
		if warning != "" {
			warnings = append(warnings, warning)
			continue
		}
		savedPath, err := saveMCPMediaTempFile(raw, mimeType)
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("[mcp media] failed to save image content block %d: %v", idx, err))
			continue
		}
		attachments = append(attachments, tools.MediaAttachment{
			Path:     savedPath,
			MimeType: mimeType,
			Filename: filepath.Base(savedPath),
		})
	}

	return attachments, warnings
}

func decodeImageBlock(index int, encoded, mimeType string) ([]byte, string) {
	if strings.TrimSpace(encoded) == "" {
		return nil, fmt.Sprintf("[mcp media] image content block %d (%s) had no base64 data", index, mimeType)
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(encoded))
	if err != nil {
		return nil, fmt.Sprintf("[mcp media] image content block %d (%s) had invalid base64 data: %v", index, mimeType, err)
	}
	if len(raw) == 0 {
		return nil, fmt.Sprintf("[mcp media] image content block %d (%s) decoded to empty data", index, mimeType)
	}
	if len(raw) > maxMCPMediaBytes {
		return nil, fmt.Sprintf("[mcp media] image content block %d exceeds %d bytes", index, maxMCPMediaBytes)
	}
	return raw, ""
}

func saveMCPMediaTempFile(data []byte, mimeType string) (string, error) {
	file, err := os.CreateTemp("", "mcp_media_*"+mimeExtension(mimeType))
	if err != nil {
		return "", err
	}
	path := file.Name()
	if _, err := file.Write(data); err != nil {
		_ = file.Close()
		_ = os.Remove(path)
		return "", err
	}
	if err := file.Close(); err != nil {
		_ = os.Remove(path)
		return "", err
	}
	return path, nil
}

func mimeExtension(mimeType string) string {
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "image/png":
		return ".png"
	case "image/jpeg", "image/jpg":
		return ".jpg"
	case "image/webp":
		return ".webp"
	case "image/gif":
		return ".gif"
	default:
		return ".bin"
	}
}
