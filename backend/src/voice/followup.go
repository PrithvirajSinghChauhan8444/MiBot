package voice

import "strings"

// FollowUpKind categorizes a spoken utterance received during an active turn.
type FollowUpKind string

const (
	// FollowUpIndependent is a new unrelated request that can be queued.
	FollowUpIndependent FollowUpKind = "independent"
	// FollowUpContradictory conflicts with the active request and needs confirmation.
	FollowUpContradictory FollowUpKind = "contradictory"
	// FollowUpClarification answers a pending approval or clarification prompt.
	FollowUpClarification FollowUpKind = "clarification"
	// FollowUpStatus asks about current progress without changing the plan.
	FollowUpStatus FollowUpKind = "status"
)

// FollowUpDecision is the supervisor classification for a live utterance.
type FollowUpDecision struct {
	Kind   FollowUpKind
	Reason string
}

var statusPhrases = []string{
	"status", "progress", "what are you doing", "what're you doing",
	"whats happening", "what's happening", "where are you", "how far",
	"are you done", "how long", "update me", "current task",
}

var contradictionPhrases = []string{
	"stop", "cancel", "abort", "never mind", "nevermind", "forget it",
	"scratch that", "don't do", "do not do", "actually no", "no wait",
	"wait no", "change of plan", "halt", "quit", "don't",
}

var correctionPhrases = []string{
	"instead", "i meant", "change that", "not that", "actually do",
}

var approvalPhrases = map[string]bool{
	"yes": true, "yeah": true, "yep": true, "y": true,
	"approve": true, "approved": true, "allow": true, "ok": true, "okay": true,
	"go ahead": true, "do it": true, "confirm": true, "confirmed": true,
	"no": true, "nope": true, "n": true, "deny": true, "denied": true,
	"reject": true, "rejected": true, "deny it": true, "cancel it": true,
}

// ClassifyFollowUp applies fast deterministic rules to route a live utterance
// while an assistant turn is active without blocking on an LLM round-trip.
func ClassifyFollowUp(activePrompt, transcript string, pendingHITL bool) FollowUpDecision {
	clean := normalizeUtterance(transcript)
	if clean == "" {
		return FollowUpDecision{Kind: FollowUpIndependent, Reason: "empty transcript"}
	}

	for _, phrase := range statusPhrases {
		if containsPhrase(clean, phrase) {
			return FollowUpDecision{Kind: FollowUpStatus, Reason: "status query"}
		}
	}

	if pendingHITL && isApprovalResponse(clean) {
		return FollowUpDecision{Kind: FollowUpClarification, Reason: "pending approval response"}
	}

	for _, phrase := range contradictionPhrases {
		if containsPhrase(clean, phrase) {
			return FollowUpDecision{Kind: FollowUpContradictory, Reason: "cancellation/conflict keyword: " + phrase}
		}
	}

	if strings.TrimSpace(activePrompt) != "" {
		for _, phrase := range correctionPhrases {
			if containsPhrase(clean, phrase) {
				return FollowUpDecision{Kind: FollowUpContradictory, Reason: "correction keyword: " + phrase}
			}
		}
	}

	return FollowUpDecision{Kind: FollowUpIndependent, Reason: "new independent request"}
}

func normalizeUtterance(text string) string {
	clean := strings.ToLower(strings.TrimSpace(text))
	clean = strings.Trim(clean, " \t\r\n.,!?;:\"'")
	for strings.Contains(clean, "  ") {
		clean = strings.ReplaceAll(clean, "  ", " ")
	}
	return clean
}

func isApprovalResponse(clean string) bool {
	if approvalPhrases[clean] {
		return true
	}
	fields := strings.Fields(clean)
	if len(fields) <= 3 && approvalPhrases[fields[0]] {
		return true
	}
	return false
}

func containsPhrase(clean, phrase string) bool {
	if !strings.Contains(clean, phrase) {
		return false
	}
	idx := strings.Index(clean, phrase)
	beforeOK := idx == 0 || !isWordByte(clean[idx-1])
	end := idx + len(phrase)
	afterOK := end >= len(clean) || !isWordByte(clean[end])
	return beforeOK && afterOK
}

func isWordByte(b byte) bool {
	return (b >= 'a' && b <= 'z') || (b >= '0' && b <= '9')
}
