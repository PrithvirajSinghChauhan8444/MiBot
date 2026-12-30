package context

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
)

// DefaultSpilloverThresholdBytes is the 100KB limit beyond which payloads
// are offloaded to disk ("Pointers, Not Payloads").
const DefaultSpilloverThresholdBytes = SpilloverThresholdBytes

// Spiller offloads oversized payloads to artifact files, returning a
// bounded inline preview plus a pointer to the full payload.
type Spiller struct {
	artifactsDir   string
	thresholdBytes int
	previewLines   int
}

// NewSpiller constructs a Spiller; empty dir falls back to
// ~/.config/ai_assistant/artifacts, non-positive limits use defaults.
func NewSpiller(artifactsDir string, thresholdBytes, previewLines int) *Spiller {
	if strings.TrimSpace(artifactsDir) == "" {
		artifactsDir = fallbackArtifactsDir()
	}
	if thresholdBytes <= 0 {
		thresholdBytes = SpilloverThresholdBytes
	}
	if previewLines <= 0 {
		previewLines = SpilloverPreviewLines
	}
	return &Spiller{
		artifactsDir:   artifactsDir,
		thresholdBytes: thresholdBytes,
		previewLines:   previewLines,
	}
}

func fallbackArtifactsDir() string {
	if home, err := os.UserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
		return filepath.Join(home, ".config", "ai_assistant", "artifacts")
	}
	return filepath.Join(".config", "ai_assistant", "artifacts")
}

// Process evaluates content against the threshold: at or under it the
// content is returned unchanged; over it the full payload is written to
// art_<id>.txt and a preview plus pointer message is returned instead.
// The signature structurally satisfies controller.OutputSpillover.
func (s *Spiller) Process(content string) (output string, artifactPath string, spilled bool, err error) {
	result, err := s.spill(content)
	if err != nil {
		return content, "", false, err
	}
	return result.Content, result.Path, result.Spilled, nil
}

func (s *Spiller) spill(content string) (SpilloverResult, error) {
	if len(content) <= s.thresholdBytes {
		return SpilloverResult{Content: content, OriginalBytes: len(content)}, nil
	}
	if err := os.MkdirAll(s.artifactsDir, 0755); err != nil {
		return SpilloverResult{}, fmt.Errorf("create artifacts directory %q: %w", s.artifactsDir, err)
	}
	filePath := filepath.Join(s.artifactsDir, fmt.Sprintf("art_%s.txt", uuid.New().String()[:12]))
	if err := os.WriteFile(filePath, []byte(content), 0644); err != nil {
		return SpilloverResult{}, fmt.Errorf("write artifact file %q: %w", filePath, err)
	}
	preview := GeneratePreview(content, s.previewLines)
	spilledContent := fmt.Sprintf("%s\n\n[Output truncated (%d bytes). Full payload preserved at: %s]", preview, len(content), filePath)
	return SpilloverResult{
		Content:       spilledContent,
		Spilled:       true,
		Path:          filePath,
		OriginalBytes: len(content),
	}, nil
}

// SpillPayload is the spec-shaped free function: spill with an explicit
// directory/threshold, reporting the outcome as a SpilloverResult.
func SpillPayload(content, artifactsDir string, thresholdBytes int) (SpilloverResult, error) {
	return NewSpiller(artifactsDir, thresholdBytes, SpilloverPreviewLines).spill(content)
}

// GeneratePreview returns a bounded preview of content: at most maxLines
// lines and at most SpilloverPreviewBytes raw bytes. The byte cap prevents
// a few giant lines from producing a preview that exceeds the bridge frame
// limit once serialized as JSON.
func GeneratePreview(content string, maxLines int) string {
	preview := content
	if maxLines > 0 {
		lines := strings.Split(content, "\n")
		if len(lines) > maxLines {
			preview = strings.Join(lines[:maxLines], "\n")
		}
	}
	if len(preview) > SpilloverPreviewBytes {
		preview = truncateUTF8Bytes(preview, SpilloverPreviewBytes)
	}
	return preview
}

func truncateUTF8Bytes(value string, maxBytes int) string {
	if maxBytes <= 0 {
		return ""
	}
	if len(value) <= maxBytes {
		return value
	}
	cut := maxBytes
	for cut > 0 && !utf8.RuneStart(value[cut]) {
		cut--
	}
	return value[:cut]
}
