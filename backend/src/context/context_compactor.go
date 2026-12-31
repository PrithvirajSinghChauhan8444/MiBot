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
	if cfg.MaxActiveGoalTokens <= 0 {
		cfg.MaxActiveGoalTokens = defaults.MaxActiveGoalTokens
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

// TruncateLine collapses whitespace and caps at maxTokens tokens with an
// ellipsis (rune-safe; the old byte slicing could split multi-byte text).
func TruncateLine(s string, maxTokens int) string {
	clean := strings.Join(strings.Fields(strings.TrimSpace(s)), " ")
	return TruncateToTokens(clean, maxTokens)
}

// SummarizeContext folds uncompacted messages into the rolling summary when
// their count exceeds the message threshold or their estimated token total
// exceeds the token threshold, keeping the newest raw messages/tokens
// untouched (spec §3.2).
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
	totalTokens := 0
	for _, msg := range uncompacted {
		totalTokens += EstimateTokens(msg.Content)
	}
	countExceeded := len(uncompacted) > cfg.Compaction.TriggerThreshold
	tokenExceeded := cfg.Compaction.TriggerTokenThreshold > 0 && totalTokens > cfg.Compaction.TriggerTokenThreshold
	if !countExceeded && !tokenExceeded {
		return sess, nil
	}
	cutoff := selectCompactionCutoff(uncompacted, cfg.Compaction)
	if cutoff <= 0 {
		return sess, nil
	}
	toCompact := uncompacted[:cutoff]
	return foldMessagesIntoSummary(ctx, store, sess, toCompact, cfg)
}

// selectCompactionCutoff returns how many leading messages to fold. It honors
// the KeepRawCount and KeepRawTokens budgets, always keeping at least one raw
// message when possible so the active turn remains verbatim.
func selectCompactionCutoff(uncompacted []ChatMessage, cfg CompactionConfig) int {
	keep := 0
	keptTokens := 0
	for i := len(uncompacted) - 1; i >= 0; i-- {
		if keep >= cfg.KeepRawCount && cfg.KeepRawCount > 0 {
			break
		}
		msgTokens := EstimateTokens(uncompacted[i].Content)
		if keep > 0 && cfg.KeepRawTokens > 0 && keptTokens+msgTokens > cfg.KeepRawTokens {
			break
		}
		keep++
		keptTokens += msgTokens
	}
	return len(uncompacted) - keep
}

func foldMessagesIntoSummary(ctx stdctx.Context, store SessionStore, sess *SessionContext, toCompact []ChatMessage, cfg Config) (*SessionContext, error) {
	newSummary := buildCompactedSummary(sess.Summary, toCompact, cfg.Compaction)
	newUpToID := toCompact[len(toCompact)-1].ID

	ws := workingStateOf(sess)
	artifactPattern := artifactRegexFor(cfg.WorkingState.ArtifactPathPattern)
	for _, msg := range toCompact {
		if msg.Role == "user" && strings.TrimSpace(msg.Content) != "" {
			ws.ActiveGoal = TruncateLine(msg.Content, cfg.WorkingState.MaxActiveGoalTokens)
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

var trivialAssistantReplies = map[string]bool{
	"completed successfully": true,
	"done":                   true,
	"ok":                     true,
	"okay":                   true,
	"success":                true,
}

func buildCompactedSummary(existing string, msgs []ChatMessage, cfg CompactionConfig) string {
	cfg = cfg.withDefaults()
	var lines []string
	if strings.TrimSpace(existing) != "" {
		lines = append(lines, strings.TrimSpace(existing))
	}
	seen := make(map[string]bool)
	for _, msg := range msgs {
		content := TruncateLine(msg.Content, cfg.MaxLineTokens)
		if content == "" {
			continue
		}
		if msg.Role == "assistant" && trivialAssistantReplies[strings.ToLower(strings.TrimSpace(content))] {
			continue
		}
		line := fmt.Sprintf("- [%s] %s", msg.Role, content)
		key := strings.ToLower(line)
		if seen[key] {
			continue
		}
		seen[key] = true
		lines = append(lines, line)
	}
	if len(lines) == 0 {
		return ""
	}
	// Keep the most recent whole lines that fit the token budget (tail-preserving).
	keptRev := make([]string, 0, len(lines))
	used := 0
	for i := len(lines) - 1; i >= 0; i-- {
		cost := EstimateTokens(lines[i]) + 1
		if len(keptRev) > 0 && used+cost > cfg.MaxSummaryTokens {
			break
		}
		if len(keptRev) == 0 && cost > cfg.MaxSummaryTokens {
			keptRev = append(keptRev, TruncateToTokens(lines[i], cfg.MaxSummaryTokens))
			used = cfg.MaxSummaryTokens
			break
		}
		keptRev = append(keptRev, lines[i])
		used += cost
		if used >= cfg.MaxSummaryTokens {
			break
		}
	}
	for i, j := 0, len(keptRev)-1; i < j; i, j = i+1, j-1 {
		keptRev[i], keptRev[j] = keptRev[j], keptRev[i]
	}
	return strings.Join(keptRev, "\n")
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
		ws.ActiveGoal = TruncateLine(prompt, cfg.WorkingState.MaxActiveGoalTokens)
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

// CompactProfileWithRulePriority compacts oversized profile markdown within a
// token budget by preserving headings and imperative rule lines ahead of
// normal lines.
func CompactProfileWithRulePriority(text string, maxTokens int) string {
	return compactProfileWithRulePriority(text, maxTokens, DefaultConfig().ProfileGrounding.ImperativeMarkers)
}

func compactProfileWithRulePriority(text string, maxTokens int, markers []string) string {
	if maxTokens <= 0 {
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
	budget := maxTokens - EstimateTokens(truncNote)
	if budget < 32 {
		budget = maxTokens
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
		cost := EstimateTokens(strings.Join(chunkLines, "\n"))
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
		return TruncateToTokens(text, maxTokens) + truncNote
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
