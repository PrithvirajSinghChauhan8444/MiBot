package bootstrap

import (
	"context"
	"fmt"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode"

	"assistant/src/adapters/web"
	"assistant/src/gateway"
	"github.com/google/uuid"
)

type webAttachmentsService struct {
	uploadsDir string
}

func newWebAttachmentsService(stack *Stack) *webAttachmentsService {
	workspaceDir := ""
	if stack != nil {
		workspaceDir = strings.TrimSpace(stack.Config.WorkspaceDir)
	}
	if workspaceDir == "" {
		workspaceDir = filepath.Join(".", "workspace")
	}
	dir := filepath.Join(workspaceDir, "uploads")
	if abs, err := filepath.Abs(dir); err == nil {
		dir = abs
	}
	return &webAttachmentsService{uploadsDir: dir}
}

func (s *webAttachmentsService) SaveAttachment(_ context.Context, filename, mimeType string, data []byte) (*gateway.MediaAttachment, error) {
	if s == nil || strings.TrimSpace(s.uploadsDir) == "" {
		return nil, fmt.Errorf("uploads directory is not configured")
	}
	safeName := sanitizeUploadFilename(filename)
	if safeName == "" {
		return nil, web.ErrInvalidAttachmentUpload
	}
	if err := os.MkdirAll(s.uploadsDir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create uploads directory: %w", err)
	}

	targetName := fmt.Sprintf("%s_%s", uuid.NewString()[:8], safeName)
	targetPath := filepath.Join(s.uploadsDir, targetName)
	if !isContainedPath(s.uploadsDir, targetPath) {
		return nil, web.ErrInvalidAttachmentUpload
	}

	if err := os.WriteFile(targetPath, data, 0644); err != nil {
		return nil, fmt.Errorf("failed to write uploaded attachment: %w", err)
	}

	resolvedMime := resolveUploadMimeType(mimeType, safeName, data)
	return &gateway.MediaAttachment{
		Path:     targetPath,
		MimeType: resolvedMime,
		Filename: safeName,
	}, nil
}

func sanitizeUploadFilename(raw string) string {
	cleaned := strings.ReplaceAll(raw, "\x00", "")
	cleaned = strings.ReplaceAll(cleaned, "\\", "/")
	base := strings.TrimSpace(filepath.Base(cleaned))
	if base == "" || base == "." || base == ".." {
		return ""
	}
	var b strings.Builder
	b.Grow(len(base))
	for _, r := range base {
		switch {
		case unicode.IsControl(r), r == '/', r == '\\', r == ':':
			b.WriteRune('_')
		default:
			b.WriteRune(r)
		}
	}
	result := strings.Trim(b.String(), " .")
	if result == "" {
		return "attachment"
	}
	return result
}

func isContainedPath(baseDir, candidate string) bool {
	cleanBase := filepath.Clean(baseDir)
	cleanTarget := filepath.Clean(candidate)
	rel, err := filepath.Rel(cleanBase, cleanTarget)
	if err != nil {
		return false
	}
	return rel != "." && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

func resolveUploadMimeType(explicit, filename string, data []byte) string {
	cleanExplicit := strings.ToLower(strings.TrimSpace(strings.Split(explicit, ";")[0]))
	if cleanExplicit != "" && cleanExplicit != "application/octet-stream" {
		return cleanExplicit
	}
	if ext := strings.ToLower(filepath.Ext(filename)); ext != "" {
		if byExt := mime.TypeByExtension(ext); byExt != "" {
			return strings.ToLower(strings.TrimSpace(strings.Split(byExt, ";")[0]))
		}
	}
	if len(data) > 0 {
		return strings.ToLower(strings.TrimSpace(strings.Split(http.DetectContentType(data), ";")[0]))
	}
	return "application/octet-stream"
}
