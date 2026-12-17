package context

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// DefaultConfigPath is the standard location of the context configuration.
const DefaultConfigPath = "config/context.json"

// DefaultConfig returns the spec defaults (docs/CONTEXT_LAYER_API.md §2),
// identical in value to a complete config/context.json.
func DefaultConfig() Config {
	return Config{
		Session: SessionConfig{
			DefaultHistoryWindow:     DefaultHistoryWindow,
			MaxTitleRunes:            MaxSessionTitleRunes,
			DeduplicateCurrentPrompt: true,
		},
		Compaction: CompactionConfig{
			Enabled:               true,
			TriggerThreshold:      CompactTriggerThreshold,
			KeepRawCount:          CompactKeepRawCount,
			FetchUncompactedLimit: DefaultFetchUncompacted,
			MaxLineChars:          MaxCompactedLineChars,
			MaxSummaryChars:       MaxSessionSummaryChars,
		},
		WorkingState: WorkingStateConfig{
			MaxActiveGoalChars:  MaxActiveGoalChars,
			MaxKeyDecisions:     MaxKeyDecisions,
			MaxRecentArtifacts:  MaxRecentArtifacts,
			ArtifactPathPattern: `workspace/artifacts/[a-zA-Z0-9_.\-/]+`,
		},
		Planner: PlannerConfig{
			WindowSize:          PlannerWindowSize,
			InjectSnapshot:      true,
			InjectLiveTerminals: true,
			InjectCoreProfile:   true,
			InjectRuntimeEnv:    true,
		},
		Worker: WorkerConfig{
			HistoryTurns:          WorkerHistoryTurns,
			RecentTurnCount:       2,
			RecentTurnMaxChars:    1500,
			OlderTurnMaxChars:     600,
			ReactMessageWindow:    ReActMessageWindow,
			ReactMinMessageWindow: ReActMinMessageWindow,
			MaxToolOutputChars:    MaxToolOutputChars,
		},
		ProfileGrounding: ProfileGroundingConfig{
			MemorySearchPaths: []string{"{workspace_dir}/Memory", "~/.config/ai_assistant/Memory"},
			ImperativeMarkers: []string{"never", "always", "do not", "don't", "must", "without consent", "strictly"},
			Files: map[string]ProfileFileConfig{
				"core_profile.md": {MaxChars: 3000, RulePriority: true},
				"rules.md":        {MaxChars: 0, RulePriority: false},
				"profile.md":      {MaxChars: 3000, RulePriority: true},
				"system_info.md":  {MaxChars: 2500, RulePriority: false},
				"directories.md":  {MaxChars: 2500, RulePriority: false},
			},
		},
		Spillover: SpilloverConfig{
			Enabled:              true,
			ArtifactsDir:         "{workspace_dir}/artifacts",
			FallbackArtifactsDir: "~/.config/ai_assistant/artifacts",
			ThresholdBytes:       SpilloverThresholdBytes,
			PreviewLines:         SpilloverPreviewLines,
		},
	}
}

// LoadConfig loads config/context.json over DefaultConfig. A missing file
// yields the defaults; a malformed file is a wrapped error (never silently
// swallowed). An empty path selects DefaultConfigPath.
func LoadConfig(path string) (Config, error) {
	cfg := DefaultConfig()
	target := strings.TrimSpace(path)
	if target == "" {
		target = DefaultConfigPath
	}
	raw, err := os.ReadFile(target)
	if os.IsNotExist(err) {
		return cfg, nil
	}
	if err != nil {
		return cfg, fmt.Errorf("read context config %s: %w", target, err)
	}
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return DefaultConfig(), fmt.Errorf("parse context config %s: %w", target, err)
	}
	applyConfigDefaults(&cfg)
	return cfg, nil
}

// applyConfigDefaults fills zero-valued numeric caps left by partial JSON
// (0 means "unset" for limits; uncapped profile files legitimately stay 0
// and are handled by their own per-file config).
func applyConfigDefaults(cfg *Config) {
	if cfg.Session.DefaultHistoryWindow <= 0 {
		cfg.Session.DefaultHistoryWindow = DefaultHistoryWindow
	}
	if cfg.Session.MaxTitleRunes <= 0 {
		cfg.Session.MaxTitleRunes = MaxSessionTitleRunes
	}
	if cfg.Compaction.TriggerThreshold <= 0 {
		cfg.Compaction.TriggerThreshold = CompactTriggerThreshold
	}
	if cfg.Compaction.KeepRawCount < 0 {
		cfg.Compaction.KeepRawCount = CompactKeepRawCount
	}
	if cfg.Compaction.FetchUncompactedLimit <= 0 {
		cfg.Compaction.FetchUncompactedLimit = DefaultFetchUncompacted
	}
	if cfg.Compaction.MaxLineChars <= 0 {
		cfg.Compaction.MaxLineChars = MaxCompactedLineChars
	}
	if cfg.Compaction.MaxSummaryChars <= 0 {
		cfg.Compaction.MaxSummaryChars = MaxSessionSummaryChars
	}
	if cfg.Planner.WindowSize <= 0 {
		cfg.Planner.WindowSize = PlannerWindowSize
	}
	if cfg.Worker.HistoryTurns <= 0 {
		cfg.Worker.HistoryTurns = WorkerHistoryTurns
	}
	if cfg.Worker.ReactMessageWindow <= 0 {
		cfg.Worker.ReactMessageWindow = ReActMessageWindow
	}
	if cfg.Worker.ReactMinMessageWindow <= 0 {
		cfg.Worker.ReactMinMessageWindow = ReActMinMessageWindow
	}
	if cfg.Worker.MaxToolOutputChars <= 0 {
		cfg.Worker.MaxToolOutputChars = MaxToolOutputChars
	}
	if cfg.Spillover.ThresholdBytes <= 0 {
		cfg.Spillover.ThresholdBytes = SpilloverThresholdBytes
	}
	if cfg.Spillover.PreviewLines <= 0 {
		cfg.Spillover.PreviewLines = SpilloverPreviewLines
	}
}

// withDefaults returns cfg with zero-valued limits and profile sections
// refilled from DefaultConfig, so callers may pass a partial Config{}.
func (c Config) withDefaults() Config {
	// An all-zero compaction section means "unset" (e.g. Config{} passed
	// directly); a loaded config that disables compaction still has its
	// numeric fields populated by LoadConfig, so explicit false survives.
	if c.Compaction == (CompactionConfig{}) {
		c.Compaction = DefaultConfig().Compaction
	}
	applyConfigDefaults(&c)
	defaults := DefaultConfig()
	if len(c.ProfileGrounding.MemorySearchPaths) == 0 {
		c.ProfileGrounding.MemorySearchPaths = defaults.ProfileGrounding.MemorySearchPaths
	}
	if len(c.ProfileGrounding.ImperativeMarkers) == 0 {
		c.ProfileGrounding.ImperativeMarkers = defaults.ProfileGrounding.ImperativeMarkers
	}
	if len(c.ProfileGrounding.Files) == 0 {
		c.ProfileGrounding.Files = defaults.ProfileGrounding.Files
	}
	if strings.TrimSpace(c.WorkingState.ArtifactPathPattern) == "" {
		c.WorkingState.ArtifactPathPattern = defaults.WorkingState.ArtifactPathPattern
	}
	if strings.TrimSpace(c.Spillover.ArtifactsDir) == "" {
		c.Spillover.ArtifactsDir = defaults.Spillover.ArtifactsDir
	}
	if strings.TrimSpace(c.Spillover.FallbackArtifactsDir) == "" {
		c.Spillover.FallbackArtifactsDir = defaults.Spillover.FallbackArtifactsDir
	}
	return c
}

// ResolveTemplatePath expands {workspace_dir}, env vars, and ~ in a raw
// config path. Relative results are anchored at workspaceDir when given.
// No host paths are ever hardcoded here.
func ResolveTemplatePath(rawPath, workspaceDir string) string {
	p := strings.TrimSpace(rawPath)
	if p == "" {
		return ""
	}
	p = strings.ReplaceAll(p, "{workspace_dir}", workspaceDir)
	p = os.ExpandEnv(p)
	p = expandTilde(p)
	if !filepath.IsAbs(p) && strings.TrimSpace(workspaceDir) != "" && !strings.HasPrefix(p, workspaceDir) {
		p = filepath.Join(workspaceDir, p)
	}
	if abs, err := filepath.Abs(p); err == nil {
		return abs
	}
	return p
}

func expandTilde(p string) string {
	if p != "~" && !strings.HasPrefix(p, "~/") {
		return p
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return p
	}
	if p == "~" {
		return home
	}
	return filepath.Join(home, p[2:])
}
