package context

import (
	stdctx "context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"time"
)

// ParseWorkingState deserializes persisted working-state JSON. Empty or
// corrupt JSON yields the zero WorkingState: persisted state is best-effort
// context, never a reason to fail a turn (documented contract, spec §3.2).
func ParseWorkingState(rawJSON string) WorkingState {
	if strings.TrimSpace(rawJSON) == "" {
		return WorkingState{}
	}
	var ws WorkingState
	if err := json.Unmarshal([]byte(rawJSON), &ws); err != nil {
		return WorkingState{}
	}
	return ws
}

// EncodeWorkingState serializes working state, returning "" when every
// field is empty so unchanged sessions persist no JSON.
func EncodeWorkingState(ws WorkingState) string {
	if ws.WorkingDir == "" && ws.ActiveGoal == "" &&
		len(ws.KeyDecisions) == 0 && len(ws.OpenTasks) == 0 &&
		len(ws.RecentArtifacts) == 0 && len(ws.Metadata) == 0 {
		return ""
	}
	if ws.UpdatedAt.IsZero() {
		ws.UpdatedAt = time.Now().UTC()
	}
	raw, err := json.Marshal(ws)
	if err != nil {
		return ""
	}
	return string(raw)
}

// MergeWorkingState merges non-empty patch fields into existing, applying
// the default caps. The result never aliases existing's slices or metadata.
func MergeWorkingState(existing, patch WorkingState) WorkingState {
	return MergeWorkingStateWithConfig(existing, patch, DefaultConfig().WorkingState)
}

// MergeWorkingStateWithConfig is MergeWorkingState with configured caps.
func MergeWorkingStateWithConfig(existing, patch WorkingState, cfg WorkingStateConfig) WorkingState {
	cfg = cfg.withDefaults()
	merged := WorkingState{
		WorkingDir:      existing.WorkingDir,
		ActiveGoal:      existing.ActiveGoal,
		KeyDecisions:    append([]string(nil), existing.KeyDecisions...),
		OpenTasks:       append([]string(nil), existing.OpenTasks...),
		RecentArtifacts: append([]string(nil), existing.RecentArtifacts...),
		Metadata:        copyMetadata(existing.Metadata),
	}
	if patch.WorkingDir != "" {
		merged.WorkingDir = patch.WorkingDir
	}
	if patch.ActiveGoal != "" {
		merged.ActiveGoal = patch.ActiveGoal
	}
	if len(patch.KeyDecisions) > 0 {
		merged.KeyDecisions = appendUniqueCapped(existing.KeyDecisions, patch.KeyDecisions, cfg.MaxKeyDecisions)
	}
	if patch.OpenTasks != nil {
		merged.OpenTasks = append([]string(nil), patch.OpenTasks...)
	}
	if len(patch.RecentArtifacts) > 0 {
		merged.RecentArtifacts = appendUniqueCapped(existing.RecentArtifacts, patch.RecentArtifacts, cfg.MaxRecentArtifacts)
	}
	if len(patch.Metadata) > 0 {
		if merged.Metadata == nil {
			merged.Metadata = make(map[string]string, len(patch.Metadata))
		}
		for key, value := range patch.Metadata {
			merged.Metadata[key] = value
		}
	}
	merged.UpdatedAt = time.Now().UTC()
	return merged
}

func copyMetadata(metadata map[string]string) map[string]string {
	if len(metadata) == 0 {
		return nil
	}
	out := make(map[string]string, len(metadata))
	for key, value := range metadata {
		out[key] = value
	}
	return out
}

func (cfg WorkingStateConfig) withDefaults() WorkingStateConfig {
	defaults := DefaultConfig().WorkingState
	if cfg.MaxActiveGoalChars <= 0 {
		cfg.MaxActiveGoalChars = defaults.MaxActiveGoalChars
	}
	if cfg.MaxKeyDecisions <= 0 {
		cfg.MaxKeyDecisions = defaults.MaxKeyDecisions
	}
	if cfg.MaxRecentArtifacts <= 0 {
		cfg.MaxRecentArtifacts = defaults.MaxRecentArtifacts
	}
	if strings.TrimSpace(cfg.ArtifactPathPattern) == "" {
		cfg.ArtifactPathPattern = defaults.ArtifactPathPattern
	}
	return cfg
}

// appendUniqueCapped trims, drops empties/duplicates (order-preserving),
// and keeps the tail capLimit items.
func appendUniqueCapped(base, extra []string, capLimit int) []string {
	seen := make(map[string]bool, len(base)+len(extra))
	var out []string
	for _, item := range append(append([]string(nil), base...), extra...) {
		trimmed := strings.TrimSpace(item)
		if trimmed != "" && !seen[trimmed] {
			seen[trimmed] = true
			out = append(out, trimmed)
		}
	}
	if capLimit > 0 && len(out) > capLimit {
		out = out[len(out)-capLimit:]
	}
	return out
}

var defaultArtifactPathRegex = regexp.MustCompile(DefaultConfig().WorkingState.ArtifactPathPattern)

func artifactRegexFor(pattern string) *regexp.Regexp {
	compiled, err := regexp.Compile(pattern)
	if err != nil {
		// A malformed configured pattern falls back to the spec default
		// rather than panicking inside a turn.
		return defaultArtifactPathRegex
	}
	return compiled
}

// TruncateLine collapses whitespace and caps at maxChars runes with an
// ellipsis (rune-safe; the old byte slicing could split multi-byte text).
func TruncateLine(s string, maxChars int) string {
	clean := strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
	runes := []rune(clean)
	if len(runes) <= maxChars {
		return clean
	}
	if maxChars <= 3 {
		return string(runes[:maxChars])
	}
	return string(runes[:maxChars-3]) + "..."
}

// SummarizeContext folds uncompacted messages into the rolling summary
// when their count exceeds the trigger threshold, keeping the newest
// raw messages untouched (spec §3.2).
func SummarizeContext(ctx stdctx.Context, store SessionStore, sess *SessionContext, cfg Config) (*SessionContext, error) {
	if sess == nil {
		return nil, nil
	}
	cfg = cfg.withDefaults()
	if !cfg.Compaction.Enabled {
		return sess, nil
	}
	uncompacted, err := store.GetSessionHistoryAfter(ctx, sess.SessionID, sess.SummaryUpToID, cfg.Compaction.FetchUncompactedLimit)
	if err != nil {
		return sess, fmt.Errorf("fetch uncompacted history for context %q: %w", sess.SessionID, err)
	}
	if len(uncompacted) <= cfg.Compaction.TriggerThreshold {
		return sess, nil
	}
	cutoff := len(uncompacted) - cfg.Compaction.KeepRawCount
	if cutoff <= 0 {
		return sess, nil
	}
	toCompact := uncompacted[:cutoff]
	return foldMessagesIntoSummary(ctx, store, sess, toCompact, cfg)
}

func foldMessagesIntoSummary(ctx stdctx.Context, store SessionStore, sess *SessionContext, toCompact []ChatMessage, cfg Config) (*SessionContext, error) {
	newSummary := buildCompactedSummary(sess.Summary, toCompact, cfg.Compaction)
	newUpToID := toCompact[len(toCompact)-1].ID

	ws := workingStateOf(sess)
	artifactPattern := artifactRegexFor(cfg.WorkingState.ArtifactPathPattern)
	for _, msg := range toCompact {
		if msg.Role == "user" && strings.TrimSpace(msg.Content) != "" {
			ws.ActiveGoal = TruncateLine(msg.Content, cfg.WorkingState.MaxActiveGoalChars)
		}
		if matches := artifactPattern.FindAllString(msg.Content, -1); len(matches) > 0 {
			ws.RecentArtifacts = appendUniqueCapped(ws.RecentArtifacts, matches, cfg.WorkingState.MaxRecentArtifacts)
		}
	}
	ws.UpdatedAt = time.Now().UTC()
	wsJSON := EncodeWorkingState(ws)

	updated, err := store.UpdateSession(ctx, sess.SessionID, ContextPatch{
		Summary:          &newSummary,
		SummaryUpToID:    &newUpToID,
		WorkingStateJSON: &wsJSON,
	})
	if err != nil {
		return sess, fmt.Errorf("persist compaction for context %q: %w", sess.SessionID, err)
	}
	return updated, nil
}

func buildCompactedSummary(existing string, msgs []ChatMessage, cfg CompactionConfig) string {
	cfg = cfg.withDefaults()
	var lines []string
	if strings.TrimSpace(existing) != "" {
		lines = append(lines, strings.TrimSpace(existing))
	}
	for _, msg := range msgs {
		content := TruncateLine(msg.Content, cfg.MaxLineChars)
		if content == "" {
			continue
		}
		lines = append(lines, fmt.Sprintf("- [%s] %s", msg.Role, content))
	}
	joined := strings.Join(lines, "\n")
	runes := []rune(joined)
	if len(runes) <= cfg.MaxSummaryChars {
		return joined
	}
	// Keep the most recent summary tail at a clean line boundary.
	tail := string(runes[len(runes)-cfg.MaxSummaryChars:])
	if nl := strings.Index(tail, "\n"); nl >= 0 && nl+1 < len(tail) {
		tail = tail[nl+1:]
	}
	return tail
}

// CapturePostTurnState records the turn's goal/artifacts, persists working
// state, updates sess in place, then triggers rolling compaction.
func CapturePostTurnState(ctx stdctx.Context, store SessionStore, sess *SessionContext, turnID, prompt, reply string, cfg Config) error {
	if sess == nil {
		return nil
	}
	cfg = cfg.withDefaults()
	ws := workingStateOf(sess)
	if strings.TrimSpace(prompt) != "" {
		ws.ActiveGoal = TruncateLine(prompt, cfg.WorkingState.MaxActiveGoalChars)
	}
	artifactPattern := artifactRegexFor(cfg.WorkingState.ArtifactPathPattern)
	if artifacts := artifactPattern.FindAllString(reply, -1); len(artifacts) > 0 {
		ws.RecentArtifacts = appendUniqueCapped(ws.RecentArtifacts, artifacts, cfg.WorkingState.MaxRecentArtifacts)
	}
	ws.UpdatedAt = time.Now().UTC()
	wsJSON := EncodeWorkingState(ws)

	updated, err := store.UpdateSession(ctx, sess.SessionID, ContextPatch{
		LastTurnID:       &turnID,
		WorkingStateJSON: &wsJSON,
	})
	if err != nil {
		return fmt.Errorf("capture post-turn state for context %q: %w", sess.SessionID, err)
	}
	if updated != nil {
		*sess = *updated
	}
	if _, err := SummarizeContext(ctx, store, sess, cfg); err != nil {
		return fmt.Errorf("summarize context %q after turn: %w", sess.SessionID, err)
	}
	return nil
}

// workingStateOf prefers the already-parsed field, falling back to JSON.
func workingStateOf(sess *SessionContext) WorkingState {
	if sess.WorkingStateJSON == "" {
		return sess.WorkingState
	}
	parsed := ParseWorkingState(sess.WorkingStateJSON)
	if isZeroWorkingState(parsed) {
		return sess.WorkingState
	}
	return parsed
}

func isZeroWorkingState(ws WorkingState) bool {
	return ws.WorkingDir == "" && ws.ActiveGoal == "" &&
		len(ws.KeyDecisions) == 0 && len(ws.OpenTasks) == 0 &&
		len(ws.RecentArtifacts) == 0 && len(ws.Metadata) == 0
}

func (cfg CompactionConfig) withDefaults() CompactionConfig {
	return Config{Compaction: cfg}.withDefaults().Compaction
}

// CompactProfileWithRulePriority compacts oversized profile markdown by
// preserving headings and imperative rule lines ahead of normal lines.
func CompactProfileWithRulePriority(text string, maxChars int) string {
	return compactProfileWithRulePriority(text, maxChars, DefaultConfig().ProfileGrounding.ImperativeMarkers)
}

func compactProfileWithRulePriority(text string, maxChars int, markers []string) string {
	if maxChars <= 0 {
		return text
	}
	type profileEntry struct {
		heading string
		line    string
	}
	var priority, normal []profileEntry
	currentHeading := ""
	for _, rawLine := range strings.Split(text, "\n") {
		trimmed := strings.TrimSpace(rawLine)
		if trimmed == "" {
			continue
		}
		if strings.HasPrefix(trimmed, "#") {
			currentHeading = trimmed
			continue
		}
		entry := profileEntry{heading: currentHeading, line: trimmed}
		if IsImperativeProfileLine(trimmed, markers) {
			priority = append(priority, entry)
		} else {
			normal = append(normal, entry)
		}
	}

	const truncNote = "\n... [truncated]"
	budget := maxChars - len(truncNote)
	if budget < 120 {
		budget = maxChars
	}

	var out []string
	used := 0
	seen := make(map[string]bool)
	lastHeading := ""
	omitted := false
	for _, item := range append(priority, normal...) {
		key := strings.ToLower(item.line)
		if seen[key] {
			continue
		}
		var chunkLines []string
		if item.heading != "" && item.heading != lastHeading {
			chunkLines = append(chunkLines, item.heading)
		}
		chunkLines = append(chunkLines, item.line)
		cost := len(strings.Join(chunkLines, "\n"))
		if len(out) > 0 {
			cost++
		}
		if used+cost > budget {
			omitted = true
			continue
		}
		out = append(out, chunkLines...)
		used += cost
		seen[key] = true
		if item.heading != "" {
			lastHeading = item.heading
		}
	}

	if len(out) == 0 {
		return truncateRunes(text, maxChars) + truncNote
	}
	res := strings.Join(out, "\n")
	if omitted {
		res += truncNote
	}
	return res
}

// IsImperativeProfileLine reports whether a line carries a rule marker.
func IsImperativeProfileLine(line string, markers []string) bool {
	lower := strings.ToLower(line)
	for _, marker := range markers {
		if strings.Contains(lower, strings.ToLower(strings.TrimSpace(marker))) {
			return true
		}
	}
	return false
}

func truncateRunes(text string, maxRunes int) string {
	runes := []rune(text)
	if len(runes) <= maxRunes {
		return text
	}
	return string(runes[:maxRunes])
}
