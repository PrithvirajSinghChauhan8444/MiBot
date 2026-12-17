package tools

import (
	"os"
	"path/filepath"
	"strings"

	appctx "assistant/src/context"
)

// DefaultSpilloverThresholdBytes is the 100KB boundary where outputs spill to disk.
const DefaultSpilloverThresholdBytes = appctx.SpilloverThresholdBytes

// DefaultArtifactsDirectory returns the default folder for spilled payloads under ~/.config/ai_assistant/artifacts.
func DefaultArtifactsDirectory() string {
	if home, err := os.UserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
		return filepath.Join(home, ".config", "ai_assistant", "artifacts")
	}
	return filepath.Join(".config", "ai_assistant", "artifacts")
}

// SpilloverManager enforces the "Pointers, Not Payloads" architecture invariant.
// It delegates to the unified context-layer spiller (src/context) so the
// tool-registry and controller spillover paths share one implementation;
// callers still supply any system.json-derived threshold at construction.
type SpilloverManager struct {
	spiller *appctx.Spiller
}

// NewSpilloverManager constructs a SpilloverManager with explicit directory and threshold.
func NewSpilloverManager(artifactsDir string, thresholdBytes int) *SpilloverManager {
	return &SpilloverManager{
		spiller: appctx.NewSpiller(artifactsDir, thresholdBytes, appctx.SpilloverPreviewLines),
	}
}

// Process checks content length and writes to disk if exceeding the threshold.
func (sm *SpilloverManager) Process(content string) (string, string, bool, error) {
	return sm.spiller.Process(content)
}
