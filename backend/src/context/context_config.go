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
			TriggerTokenThreshold: CompactTriggerTokens,
			KeepRawCount:          CompactKeepRawCount,
			KeepRawTokens:         CompactKeepRawTokens,
			FetchUncompactedLimit: DefaultFetchUncompacted,
			MaxLineTokens:         MaxCompactedLineTokens,
			MaxSummaryTokens:      MaxSessionSummaryTokens,
		},
		WorkingState: WorkingStateConfig{
			MaxActiveGoalTokens: MaxActiveGoalTokens,
			MaxKeyDecisions:     MaxKeyDecisions,
			MaxRecentArtifacts:  MaxRecentArtifacts,
			ArtifactPathPattern: `([A-Za-z]:)?(/[A-Za-z0-9_.-]+)*/artifacts/[A-Za-z0-9_./-]+|([A-Za-z0-9_.-]+/)*artifacts/[A-Za-z0-9_./-]+`,
		},
		Planner: PlannerConfig{
			WindowSize:          PlannerWindowSize,
			HistoryBudgetTokens: PlannerHistoryTokens,
			InjectSnapshot:      true,
			InjectLiveTerminals: true,
			InjectCoreProfile:   true,
			InjectRuntimeEnv:    true,
		},
		Worker: WorkerConfig{
			HistoryMaxMessages:       WorkerHistoryMaxMessages,
			HistoryBudgetTokens:      WorkerHistoryTokens,
			RecentTurnCount:          4,
			RecentTurnMaxTokens:      WorkerRecentTurnMaxTokens,
			OlderTurnMaxTokens:       WorkerOlderTurnMaxTokens,
			ReactMessageWindow:       ReActMessageWindow,
			ReactMinMessageWindow:    ReActMinMessageWindow,
			ReactContextBudgetTokens: ReActContextBudgetTokens,
			MaxToolOutputTokens:      MaxToolOutputTokens,
		},
		ProfileGrounding: ProfileGroundingConfig{
			MemorySearchPaths: []string{"{workspace_dir}/Memory", "~/.config/ai_assistant/Memory"},
			ImperativeMarkers: []string{"never", "always", "do not", "don't", "must", "without consent", "strictly"},
			Files: map[string]ProfileFileConfig{
				"core_profile.md": {MaxTokens: 800, RulePriority: true},
				"rules.md":        {MaxTokens: 0, RulePriority: false},
				"profile.md":      {MaxTokens: 800, RulePriority: true},
				"system_info.md":  {MaxTokens: 650, RulePriority: false},
				"directories.md":  {MaxTokens: 650, RulePriority: false},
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
// swallowed). An empty path selects DefaultConfigPath. Legacy character
// keys are converted to token budgets when the token key is absent.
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
	applyLegacyCharFallbacks(raw, &cfg)
	applyConfigDefaults(&cfg)
	return cfg, nil
}

// applyLegacyCharFallbacks maps old *_chars / history_turns keys onto
// token budgets when the modern key is not present in the JSON.
func applyLegacyCharFallbacks(raw []byte, cfg *Config) {
	var root map[string]json.RawMessage
	if json.Unmarshal(raw, &root) != nil {
		return
	}
	sectionMap := func(name string) map[string]json.RawMessage {
		var out map[string]json.RawMessage
		if rawSection, ok := root[name]; ok {
			_ = json.Unmarshal(rawSection, &out)
		}
		return out
	}
	tokenOrLegacy := func(section map[string]json.RawMessage, tokenKey, charKey string) (int, bool) {
		if _, hasNew := section[tokenKey]; hasNew {
			return 0, false
		}
		rawVal, hasOld := section[charKey]
		if !hasOld {
			return 0, false
		}
		var chars int
		if json.Unmarshal(rawVal, &chars) != nil {
			return 0, false
		}
		return CharsToTokenBudget(chars), true
	}

	compaction := sectionMap("compaction")
	if v, ok := tokenOrLegacy(compaction, "max_line_tokens", "max_line_chars"); ok {
		cfg.Compaction.MaxLineTokens = v
	}
	if v, ok := tokenOrLegacy(compaction, "max_summary_tokens", "max_summary_chars"); ok {
		cfg.Compaction.MaxSummaryTokens = v
	}
	workingState := sectionMap("working_state")
	if v, ok := tokenOrLegacy(workingState, "max_active_goal_tokens", "max_active_goal_chars"); ok {
		cfg.WorkingState.MaxActiveGoalTokens = v
	}
	worker := sectionMap("worker")
	if v, ok := tokenOrLegacy(worker, "recent_turn_max_tokens", "recent_turn_max_chars"); ok {
		cfg.Worker.RecentTurnMaxTokens = v
	}
	if v, ok := tokenOrLegacy(worker, "older_turn_max_tokens", "older_turn_max_chars"); ok {
		cfg.Worker.OlderTurnMaxTokens = v
	}
	if v, ok := tokenOrLegacy(worker, "max_tool_output_tokens", "max_tool_output_chars"); ok {
		cfg.Worker.MaxToolOutputTokens = v
	}
	if _, hasNew := worker["history_max_messages"]; !hasNew {
		if rawVal, hasOld := worker["history_turns"]; hasOld {
			var count int
			if json.Unmarshal(rawVal, &count) == nil && count > 0 {
				cfg.Worker.HistoryMaxMessages = count
			}
		}
	}

	profile := sectionMap("profile_grounding")
	if rawFiles, ok := profile["files"]; ok {
		var files map[string]map[string]json.RawMessage
		if json.Unmarshal(rawFiles, &files) == nil {
			for name, fields := range files {
				if _, hasNew := fields["max_tokens"]; hasNew {
					continue
				}
				rawVal, hasOld := fields["max_chars"]
				if !hasOld {
					continue
				}
				var chars int
				if json.Unmarshal(rawVal, &chars) != nil {
					continue
				}
				entry, exists := cfg.ProfileGrounding.Files[name]
				if !exists {
					entry = ProfileFileConfig{}
				}
				entry.MaxTokens = CharsToTokenBudget(chars)
				cfg.ProfileGrounding.Files[name] = entry
			}
		}
	}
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
	if cfg.Compaction.TriggerTokenThreshold <= 0 {
		cfg.Compaction.TriggerTokenThreshold = CompactTriggerTokens
	}
	if cfg.Compaction.KeepRawCount < 0 {
		cfg.Compaction.KeepRawCount = CompactKeepRawCount
	}
	if cfg.Compaction.KeepRawTokens <= 0 {
		cfg.Compaction.KeepRawTokens = CompactKeepRawTokens
	}
	if cfg.Compaction.FetchUncompactedLimit <= 0 {
		cfg.Compaction.FetchUncompactedLimit = DefaultFetchUncompacted
	}
	if cfg.Compaction.MaxLineTokens <= 0 {
		cfg.Compaction.MaxLineTokens = MaxCompactedLineTokens
	}
	if cfg.Compaction.MaxSummaryTokens <= 0 {
		cfg.Compaction.MaxSummaryTokens = MaxSessionSummaryTokens
	}
	if cfg.WorkingState.MaxActiveGoalTokens <= 0 {
		cfg.WorkingState.MaxActiveGoalTokens = MaxActiveGoalTokens
	}
	if cfg.Planner.WindowSize <= 0 {
		cfg.Planner.WindowSize = PlannerWindowSize
	}
	if cfg.Planner.HistoryBudgetTokens <= 0 {
		cfg.Planner.HistoryBudgetTokens = PlannerHistoryTokens
	}
	if cfg.Worker.HistoryMaxMessages <= 0 {
		cfg.Worker.HistoryMaxMessages = WorkerHistoryMaxMessages
	}
	if cfg.Worker.HistoryBudgetTokens <= 0 {
		cfg.Worker.HistoryBudgetTokens = WorkerHistoryTokens
	}
	if cfg.Worker.RecentTurnCount <= 0 {
		cfg.Worker.RecentTurnCount = 4
	}
	if cfg.Worker.RecentTurnMaxTokens <= 0 {
		cfg.Worker.RecentTurnMaxTokens = WorkerRecentTurnMaxTokens
	}
	if cfg.Worker.OlderTurnMaxTokens <= 0 {
		cfg.Worker.OlderTurnMaxTokens = WorkerOlderTurnMaxTokens
	}
	if cfg.Worker.ReactMessageWindow <= 0 {
		cfg.Worker.ReactMessageWindow = ReActMessageWindow
	}
	if cfg.Worker.ReactMinMessageWindow <= 0 {
		cfg.Worker.ReactMinMessageWindow = ReActMinMessageWindow
	}
	if cfg.Worker.ReactContextBudgetTokens <= 0 {
		cfg.Worker.ReactContextBudgetTokens = ReActContextBudgetTokens
	}
	if cfg.Worker.MaxToolOutputTokens <= 0 {
		cfg.Worker.MaxToolOutputTokens = MaxToolOutputTokens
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
