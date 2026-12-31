package context

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

// profileFileOrder is the canonical load order for profile markdown files.
// Files present in config but not listed here are appended alphabetically.
var profileFileOrder = []string{
	"core_profile.md",
	"rules.md",
	"profile.md",
	"system_info.md",
	"directories.md",
}

// MemorySearchDirs resolves vault directories in priority order: the
// AI_ASSISTANT_MEMORY_DIR env override, config/system.json memory/workspace
// settings, configured profile_grounding search paths, then the default
// ~/.config/ai_assistant/Memory. Duplicates are dropped, order preserved.
func MemorySearchDirs(cfg Config, workspaceDir string) []string {
	cfg = cfg.withDefaults()
	var dirs []string
	seen := make(map[string]bool)
	addDir := func(dir string) {
		trimmed := strings.TrimSpace(dir)
		if trimmed == "" {
			return
		}
		// An unresolved {workspace_dir} template must not become "/...".
		if strings.Contains(trimmed, "{workspace_dir}") && strings.TrimSpace(workspaceDir) == "" {
			return
		}
		resolved := ResolveTemplatePath(trimmed, workspaceDir)
		if resolved == "" || seen[resolved] {
			return
		}
		seen[resolved] = true
		dirs = append(dirs, resolved)
	}

	addDir(os.Getenv("AI_ASSISTANT_MEMORY_DIR"))
	addSystemConfigMemoryDir(addDir)
	for _, rawPath := range cfg.ProfileGrounding.MemorySearchPaths {
		addDir(rawPath)
	}
	if home, err := os.UserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
		addDir(filepath.Join(home, ".config", "ai_assistant", "Memory"))
	}
	return dirs
}

func addSystemConfigMemoryDir(addDir func(string)) {
	configPath := filepath.Join("config", "system.json")
	if cfgDir := strings.TrimSpace(os.Getenv("AI_ASSISTANT_CONFIG_DIR")); cfgDir != "" {
		configPath = filepath.Join(cfgDir, "system.json")
	}
	raw, err := os.ReadFile(configPath)
	if err != nil {
		return
	}
	var sysCfg struct {
		MemoryDir    string `json:"memory_dir"`
		WorkspaceDir string `json:"workspace_dir"`
	}
	if json.Unmarshal(raw, &sysCfg) != nil {
		return
	}
	if strings.TrimSpace(sysCfg.MemoryDir) != "" {
		addDir(sysCfg.MemoryDir)
	} else if strings.TrimSpace(sysCfg.WorkspaceDir) != "" {
		addDir(filepath.Join(sysCfg.WorkspaceDir, "Memory"))
	}
}

// LoadCoreProfile loads the Memory Vault grounding documents from the
// first search directory that yields any non-empty file, applying the
// per-file caps (3000/2500 chars, rule-priority where configured).
func LoadCoreProfile(cfg Config, workspaceDir string) string {
	cfg = cfg.withDefaults()
	for _, dir := range MemorySearchDirs(cfg, workspaceDir) {
		if content := loadProfileFromDir(dir, cfg.ProfileGrounding); content != "" {
			return content
		}
	}
	return ""
}

func loadProfileFromDir(dir string, pcfg ProfileGroundingConfig) string {
	var parts []string
	for _, fileName := range orderedProfileFiles(pcfg.Files) {
		fileCfg := pcfg.Files[fileName]
		raw, err := os.ReadFile(filepath.Join(dir, fileName))
		if err != nil {
			continue
		}
		text := strings.TrimSpace(string(raw))
		if text == "" {
			continue
		}
		if fileCfg.MaxTokens > 0 && EstimateTokens(text) > fileCfg.MaxTokens {
			if fileCfg.RulePriority {
				text = compactProfileWithRulePriority(text, fileCfg.MaxTokens, pcfg.ImperativeMarkers)
			} else {
				text = TruncateToTokens(text, fileCfg.MaxTokens) + "\n... [truncated]"
			}
		}
		parts = append(parts, text)
	}
	return strings.Join(parts, "\n\n")
}

func orderedProfileFiles(files map[string]ProfileFileConfig) []string {
	ordered := make([]string, 0, len(files))
	seen := make(map[string]bool, len(files))
	for _, name := range profileFileOrder {
		if _, ok := files[name]; ok {
			ordered = append(ordered, name)
			seen[name] = true
		}
	}
	var extra []string
	for name := range files {
		if !seen[name] {
			extra = append(extra, name)
		}
	}
	sort.Strings(extra)
	return append(ordered, extra...)
}

// FormatSessionSnapshot renders the [PRESERVED SESSION CONTEXT] block from
// a session's title, working state, and rolling summary. Empty when the
// session carries nothing worth preserving.
func FormatSessionSnapshot(sess *SessionContext) string {
	if sess == nil {
		return ""
	}
	ws := workingStateOf(sess)
	var parts []string
	if sess.Title != "" {
		parts = append(parts, fmt.Sprintf("Title: %s", sess.Title))
	}
	if ws.WorkingDir != "" {
		parts = append(parts, fmt.Sprintf("Working Directory: %s", ws.WorkingDir))
	}
	if ws.ActiveGoal != "" {
		parts = append(parts, fmt.Sprintf("Active Goal: %s", ws.ActiveGoal))
	}
	if len(ws.KeyDecisions) > 0 {
		parts = append(parts, "Key Decisions: "+strings.Join(ws.KeyDecisions, "; "))
	}
	if len(ws.OpenTasks) > 0 {
		parts = append(parts, "Open Tasks: "+strings.Join(ws.OpenTasks, "; "))
	}
	if len(ws.RecentArtifacts) > 0 {
		parts = append(parts, "Recent Artifacts: "+strings.Join(ws.RecentArtifacts, ", "))
	}
	if strings.TrimSpace(sess.Summary) != "" {
		parts = append(parts, "Earlier Context Summary:\n"+strings.TrimSpace(sess.Summary))
	}
	if len(parts) == 0 {
		return ""
	}
	return "[PRESERVED SESSION CONTEXT]\n" + strings.Join(parts, "\n")
}

// HydrateOptions controls HydrateHistory. Deduplicate drops the trailing
// current-prompt message (matched by turn ID and/or exact content) so it
// is not presented twice — once in history and again as the request.
type HydrateOptions struct {
	CurrentPrompt     string
	CurrentTurnID     string
	Deduplicate       bool
	PlannerWindowSize int
}

// HydrateHistory inserts the preserved-context snapshot right before the
// trailing (window-1) raw messages, so both the planner window and full
// history consumers receive it. Without a snapshot, history is unchanged
// (aside from optional current-prompt deduplication).
func HydrateHistory(sess *SessionContext, rawHistory []ChatMessage, opts HydrateOptions) []ChatMessage {
	history := rawHistory
	if opts.Deduplicate {
		history = dropCurrentPromptMessage(history, opts)
	}
	snapshot := FormatSessionSnapshot(sess)
	if snapshot == "" {
		return history
	}
	windowSize := opts.PlannerWindowSize
	if windowSize <= 0 {
		windowSize = PlannerWindowSize
	}
	snapshotMsg := ChatMessage{
		SessionID: sess.SessionID,
		Role:      "system",
		AgentName: "SessionContext",
		Content:   snapshot,
		CreatedAt: time.Now().UTC(),
	}
	if len(history) < windowSize {
		out := make([]ChatMessage, 0, len(history)+1)
		out = append(out, snapshotMsg)
		out = append(out, history...)
		return out
	}
	splitIdx := len(history) - (windowSize - 1)
	out := make([]ChatMessage, 0, len(history)+1)
	out = append(out, history[:splitIdx]...)
	out = append(out, snapshotMsg)
	out = append(out, history[splitIdx:]...)
	return out
}

func dropCurrentPromptMessage(history []ChatMessage, opts HydrateOptions) []ChatMessage {
	if len(history) == 0 || (opts.CurrentPrompt == "" && opts.CurrentTurnID == "") {
		return history
	}
	last := history[len(history)-1]
	promptMatches := opts.CurrentPrompt == "" || last.Content == opts.CurrentPrompt
	turnMatches := opts.CurrentTurnID == "" || last.TurnID == opts.CurrentTurnID
	if last.Role == "user" && promptMatches && turnMatches {
		return history[:len(history)-1]
	}
	return history
}

// SlicePlannerWindow returns the trailing windowSize messages (the whole
// slice when shorter), for planner prompt assembly.
func SlicePlannerWindow(messages []ChatMessage, windowSize int) []ChatMessage {
	if windowSize <= 0 {
		windowSize = PlannerWindowSize
	}
	if len(messages) <= windowSize {
		return messages
	}
	return messages[len(messages)-windowSize:]
}
