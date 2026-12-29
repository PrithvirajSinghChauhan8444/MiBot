package browser

import (
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"assistant/src/tools"
)

const maxMCPImageBytes = 25 * 1024 * 1024

type mcpContentBlock struct {
	Type     string `json:"type"`
	Text     string `json:"text"`
	MimeType string `json:"mimeType"`
	Data     string `json:"data"`
}

type mcpToolCallResult struct {
	IsError bool              `json:"isError"`
	Content []mcpContentBlock `json:"content"`
}

func toolCallTimeout(toolName string) time.Duration {
	switch toolName {
	case "browser_wait_for":
		return 75 * time.Second
	case "browser_navigate":
		return 90 * time.Second
	default:
		return defaultCommandTimeout
	}
}

func toolError(start time.Time, message string) *tools.ToolResult {
	return &tools.ToolResult{
		IsError:    true,
		ExitCode:   1,
		Stdout:     message,
		Stderr:     message,
		DurationMs: time.Since(start).Milliseconds(),
	}
}

func boolToExitCode(isError bool) int {
	if isError {
		return 1
	}
	return 0
}

var markdownImageLinkPattern = regexp.MustCompile(`\]\(([^)]+\.(?:png|jpe?g|webp|gif))\)`)

func (c *PlaywrightMCPClient) collectImageAttachments(text string, blocks []mcpContentBlock) ([]tools.MediaAttachment, []string) {
	var attachments []tools.MediaAttachment
	var warnings []string
	for idx, block := range blocks {
		mimeType := strings.TrimSpace(block.MimeType)
		isImage := strings.EqualFold(block.Type, "image") || strings.HasPrefix(strings.ToLower(mimeType), "image/")
		if !isImage {
			continue
		}
		if mimeType == "" {
			mimeType = "image/png"
		}
		raw, warning := decodeImageBlock(idx, block.Data, mimeType)
		if warning != "" {
			warnings = append(warnings, warning)
			continue
		}
		path, err := c.resolveSavedImagePath(text)
		if err != nil || path == "" {
			path, err = c.saveImageFile(raw, mimeType)
		}
		if err != nil {
			warnings = append(warnings, fmt.Sprintf("[browser media] failed to save image block %d: %v", idx, err))
			continue
		}
		attachments = append(attachments, tools.MediaAttachment{
			Path:     path,
			MimeType: mimeType,
			Filename: filepath.Base(path),
		})
	}
	return attachments, warnings
}

func decodeImageBlock(index int, encoded, mimeType string) ([]byte, string) {
	encoded = strings.TrimSpace(encoded)
	if encoded == "" {
		return nil, fmt.Sprintf("[browser media] image block %d (%s) had no data", index, mimeType)
	}
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		return nil, fmt.Sprintf("[browser media] image block %d (%s) invalid base64: %v", index, mimeType, err)
	}
	if len(raw) == 0 {
		return nil, fmt.Sprintf("[browser media] image block %d (%s) decoded empty", index, mimeType)
	}
	if len(raw) > maxMCPImageBytes {
		return nil, fmt.Sprintf("[browser media] image block %d exceeds %d bytes", index, maxMCPImageBytes)
	}
	return raw, ""
}

func (c *PlaywrightMCPClient) resolveSavedImagePath(text string) (string, error) {
	match := markdownImageLinkPattern.FindStringSubmatch(text)
	if len(match) < 2 {
		return "", nil
	}
	path := strings.TrimSpace(match[1])
	if !filepath.IsAbs(path) && c.outputDir != "" {
		path = filepath.Join(c.outputDir, path)
	}
	info, err := os.Stat(path)
	if err != nil || info.IsDir() {
		return "", err
	}
	return path, nil
}

func (c *PlaywrightMCPClient) saveImageFile(raw []byte, mimeType string) (string, error) {
	dir := c.outputDir
	if dir == "" {
		dir = filepath.Join(os.TempDir(), "ai_assistant_browser")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	filename := fmt.Sprintf("browser-%d%s", time.Now().UnixNano(), mimeExt(mimeType))
	path := filepath.Join(dir, filename)
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		return "", err
	}
	return path, nil
}

func mimeExt(mimeType string) string {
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
		return ".png"
	}
}

type boundedBuffer struct {
	mu      sync.Mutex
	builder strings.Builder
	limit   int
}

func newBoundedBuffer(limit int) *boundedBuffer {
	return &boundedBuffer{limit: limit}
}

func (b *boundedBuffer) Write(data []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	original := len(data)
	if b.limit <= 0 {
		return original, nil
	}
	if b.builder.Len() >= b.limit {
		existing := b.builder.String()
		b.builder.Reset()
		keep := b.limit / 2
		if len(existing) > keep {
			existing = existing[len(existing)-keep:]
		}
		b.builder.WriteString(existing)
	}
	remaining := b.limit - b.builder.Len()
	if remaining > 0 {
		if len(data) > remaining {
			data = data[:remaining]
		}
		_, _ = b.builder.Write(data)
	}
	return original, nil
}

func (b *boundedBuffer) String() string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.builder.String()
}
