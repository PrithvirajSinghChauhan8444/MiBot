package gateway

import (
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"sort"
	"strings"

	"assistant/src/orchestrator/manifest"
)

// Core recognized agents in the system architecture (extended dynamically from config/agents.json).
var baseValidAgents = []string{
	"system",
	"browser",
	"research",
	"productivity",
	"memory",
	"curiosity",
	"config",
	"github",
	"computer_use",
	"telegram_personal",
	"manager",
	"summarizer",
}

// canonicalAgentTarget resolves an agent id, name, or alias into its stable id.
// Callers handle "auto", "manager", and "none" separately.
func canonicalAgentTarget(raw string) (string, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", false
	}
	registry, err := manifest.LoadAgentRegistry("", "")
	if err != nil {
		return fallbackCanonicalAgentTarget(trimmed)
	}
	identity, ok := registry.Resolve(trimmed)
	if !ok {
		return "", false
	}
	return identity.ID, true
}

// fallbackCanonicalAgentTarget preserves legacy id-only validation when the registry fails.
func fallbackCanonicalAgentTarget(raw string) (string, bool) {
	clean := strings.ToLower(strings.TrimSpace(raw))
	if slices.Contains(baseValidAgents, clean) {
		return clean, true
	}
	cfgPath := manifest.ResolvePath("config/agents.json")
	data, err := os.ReadFile(cfgPath)
	if err != nil {
		return "", false
	}
	var rawConfig map[string]interface{}
	if err := json.Unmarshal(data, &rawConfig); err != nil {
		return "", false
	}
	if _, exists := rawConfig[clean]; exists {
		return clean, true
	}
	return "", false
}

// resolveValidAgents returns the canonical ids and display names accepted as targets.
func resolveValidAgents() []string {
	seen := make(map[string]bool, len(baseValidAgents)+16)
	agents := make([]string, 0, len(baseValidAgents)+16)
	add := func(name string) {
		key := strings.ToLower(strings.TrimSpace(name))
		if key == "" || seen[key] {
			return
		}
		seen[key] = true
		agents = append(agents, key)
	}
	for _, id := range baseValidAgents {
		add(id)
	}
	if registry, err := manifest.LoadAgentRegistry("", ""); err == nil {
		for _, identity := range registry.Identities() {
			add(identity.ID)
			add(identity.Name)
		}
	} else if data, err := os.ReadFile(manifest.ResolvePath("config/agents.json")); err == nil {
		var rawConfig map[string]interface{}
		if json.Unmarshal(data, &rawConfig) == nil {
			for id := range rawConfig {
				add(id)
			}
		}
	}
	sort.Strings(agents)
	return agents
}

// unknownAgentError builds the standard rejection for an unrecognized target.
func unknownAgentError(raw string) error {
	return &GatewayError{
		Code:    "ERR_UNKNOWN_AGENT",
		Message: fmt.Sprintf("Agent '%s' is not recognized. Valid agents: %s.", raw, strings.Join(resolveValidAgents(), ", ")),
	}
}
