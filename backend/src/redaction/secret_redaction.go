// Package redaction removes credential-shaped values from logs and telemetry.
package redaction

import "regexp"

const replacement = "[REDACTED]"

var patterns = []*regexp.Regexp{
	regexp.MustCompile(`(?i)\bbearer\s+[A-Za-z0-9._~+/=-]{6,}`),
	regexp.MustCompile(`\bsk-[A-Za-z0-9_-]{10,}`),
	regexp.MustCompile(`\bAIza[0-9A-Za-z_-]{20,}`),
	regexp.MustCompile(`\bgh[pousr]_[A-Za-z0-9]{20,}`),
	regexp.MustCompile(`\bgithub_pat_[A-Za-z0-9_]{20,}`),
	regexp.MustCompile(`\bxox[baprs]-[A-Za-z0-9-]{10,}`),
	regexp.MustCompile(`\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}`),
	regexp.MustCompile(`(?i)\b((?:api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|password|secret|token)\b\s*[=:]\s*["']?)([^\s"',;&]+)`),
	regexp.MustCompile(`(?i)([?&](?:access_token|refresh_token|id_token|api_key|key)=)([^&\s]+)`),
}

var keyValuePattern = patterns[len(patterns)-2]

// RedactSecrets replaces credential-like substrings with [REDACTED].
func RedactSecrets(text string) string {
	if text == "" {
		return text
	}
	out := text
	for _, pattern := range patterns {
		if pattern == keyValuePattern {
			out = pattern.ReplaceAllString(out, "${1}"+replacement)
			continue
		}
		if pattern == patterns[len(patterns)-1] {
			out = pattern.ReplaceAllString(out, "${1}"+replacement)
			continue
		}
		out = pattern.ReplaceAllString(out, replacement)
	}
	return out
}
