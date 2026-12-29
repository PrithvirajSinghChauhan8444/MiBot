package sessiontitle

import (
	"fmt"
	"strings"

	appctx "assistant/src/context"
)

// DeriveTitle is the canonical instant-title rule: collapse whitespace,
// truncate cleanly to maxRunes, and fall back to "New Session" when empty.
func DeriveTitle(prompt string, maxRunes int) string {
	if maxRunes <= 0 {
		maxRunes = DefaultMaxTitleRunes
	}
	return appctx.DeriveTitleWithLimit(prompt, maxRunes)
}

// CleanGeneratedTitle normalizes an LLM-produced title without inventing one
// when the generator returned nothing.
func CleanGeneratedTitle(raw string, maxRunes int) string {
	cleaned := strings.TrimSpace(raw)
	cleaned = strings.Trim(cleaned, "\"'`")
	if cleaned == "" {
		return ""
	}
	return DeriveTitle(cleaned, maxRunes)
}

// TitleKey compares titles case-insensitively while ignoring extra whitespace.
func TitleKey(title string) string {
	return strings.ToLower(strings.Join(strings.Fields(strings.TrimSpace(title)), " "))
}

func uniqueTitleCandidate(base string, existing []string, maxRunes int) string {
	if maxRunes <= 0 {
		maxRunes = DefaultMaxTitleRunes
	}
	taken := make(map[string]bool, len(existing))
	for _, title := range existing {
		if key := TitleKey(title); key != "" {
			taken[key] = true
		}
	}
	if !taken[TitleKey(base)] {
		return base
	}
	for suffixNum := 2; ; suffixNum++ {
		candidate := withNumericSuffix(base, suffixNum, maxRunes)
		if !taken[TitleKey(candidate)] {
			return candidate
		}
	}
}

func withNumericSuffix(base string, suffixNum, maxRunes int) string {
	suffix := fmt.Sprintf(" (%d)", suffixNum)
	baseRunes := []rune(base)
	suffixRunes := []rune(suffix)
	if len(suffixRunes) >= maxRunes {
		return strings.TrimSpace(string(suffixRunes[:maxRunes]))
	}
	maxBase := maxRunes - len(suffixRunes)
	if len(baseRunes) > maxBase {
		baseRunes = baseRunes[:maxBase]
	}
	return strings.TrimRight(string(baseRunes), " ") + suffix
}
