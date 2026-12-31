package context

import (
	"strings"
	"unicode"
)

// EstimateTokens approximates the cl100k_base BPE token count without a
// tokenizer dependency: word runs of ~4 runes cost one token, symbols cost
// one token each, and CJK runes cost one token each. It tracks the Python
// tiktoken-based counting closely enough for budget enforcement.
func EstimateTokens(text string) int {
	if text == "" {
		return 0
	}
	tokens := 0
	wordRunes := 0
	flushWord := func() {
		if wordRunes > 0 {
			tokens += (wordRunes + 3) / 4
			wordRunes = 0
		}
	}
	for _, r := range text {
		switch {
		case unicode.IsSpace(r):
			flushWord()
		case r >= 0x2E80 && r <= 0x9FFF || r >= 0xAC00 && r <= 0xD7AF || r >= 0xF900 && r <= 0xFAFF:
			flushWord()
			tokens++
		case unicode.IsLetter(r) || unicode.IsDigit(r) || r == '_':
			wordRunes++
		default:
			flushWord()
			tokens++
		}
	}
	flushWord()
	if tokens == 0 {
		return 1
	}
	return tokens
}

// CharsToTokenBudget converts a legacy character cap into an approximate
// token budget (~4 characters per token).
func CharsToTokenBudget(chars int) int {
	if chars <= 0 {
		return 0
	}
	budget := (chars + 3) / 4
	if budget < 1 {
		budget = 1
	}
	return budget
}

// TruncateToTokens keeps the head of s within maxTokens, appending an
// ellipsis marker when truncated.
func TruncateToTokens(s string, maxTokens int) string {
	return TruncateToTokensMode(s, maxTokens, false)
}

// TruncateToTokensMode truncates s to maxTokens. keepTail preserves the end
// instead of the start; mid preserves both ends.
func TruncateToTokensMode(s string, maxTokens int, keepTail bool) string {
	return TruncateToTokensWithSuffix(s, maxTokens, keepTail, false, "...")
}

// TruncateMiddleToTokens keeps both head and tail of s within maxTokens.
func TruncateMiddleToTokens(s string, maxTokens int) string {
	return TruncateToTokensWithSuffix(s, maxTokens, false, true, "...")
}

// TruncateToTokensWithSuffix is the shared token-budget truncation helper.
func TruncateToTokensWithSuffix(s string, maxTokens int, keepTail, keepMiddle bool, suffix string) string {
	if maxTokens <= 0 || s == "" {
		return ""
	}
	if EstimateTokens(s) <= maxTokens {
		return s
	}
	runes := []rune(s)
	marker := ""
	if suffix != "" && EstimateTokens(suffix) < maxTokens {
		marker = suffix
	}
	budget := maxTokens - EstimateTokens(marker)
	if budget < 1 {
		budget = maxTokens
		marker = ""
	}
	if keepMiddle && budget >= 2 {
		headBudget := budget / 2
		tailBudget := budget - headBudget
		head := largestRunePrefix(runes, headBudget)
		tail := largestRuneSuffix(runes, tailBudget)
		head = strings.TrimRight(head, " \t\n")
		tail = strings.TrimLeft(tail, " \t\n")
		if head == "" {
			return strings.TrimLeft(largestRuneSuffix(runes, budget), " \t\n") + marker
		}
		if tail == "" {
			return head + marker
		}
		return head + marker + tail
	}
	if keepTail {
		return strings.TrimLeft(largestRuneSuffix(runes, budget), " \t\n") + marker
	}
	return strings.TrimRight(largestRunePrefix(runes, budget), " \t\n") + marker
}

func largestRunePrefix(runes []rune, maxTokens int) string {
	if maxTokens <= 0 || len(runes) == 0 {
		return ""
	}
	if EstimateTokens(string(runes)) <= maxTokens {
		return string(runes)
	}
	low, high := 0, len(runes)
	for low < high {
		mid := (low + high + 1) / 2
		if EstimateTokens(string(runes[:mid])) <= maxTokens {
			low = mid
		} else {
			high = mid - 1
		}
	}
	return string(runes[:low])
}

func largestRuneSuffix(runes []rune, maxTokens int) string {
	if maxTokens <= 0 || len(runes) == 0 {
		return ""
	}
	if EstimateTokens(string(runes)) <= maxTokens {
		return string(runes)
	}
	low, high := 0, len(runes)
	for low < high {
		mid := (low + high + 1) / 2
		if EstimateTokens(string(runes[len(runes)-mid:])) <= maxTokens {
			low = mid
		} else {
			high = mid - 1
		}
	}
	if low == 0 {
		return ""
	}
	return string(runes[len(runes)-low:])
}
