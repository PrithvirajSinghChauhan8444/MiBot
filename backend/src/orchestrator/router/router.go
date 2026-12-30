package router

import (
	"strings"
	"sync"

	"assistant/src/gateway"
	"assistant/src/orchestrator/manifest"
)

// RouteType distinguishes between direct single-agent execution and cognitive manager planning.
type RouteType string

const (
	// RouteFastPath directly addresses a specialized worker agent without manager overhead.
	RouteFastPath RouteType = "FAST_PATH"
	// RouteManager routes to the cognitive manager agent for decomposition and multi-agent coordination.
	RouteManager RouteType = "MANAGER"
)

// RouteDecision contains the execution destination for an incoming turn.
type RouteDecision struct {
	Type        RouteType `json:"type"`
	TargetAgent string    `json:"target_agent"`
	Prompt      string    `json:"prompt"`
}

// KnownAgentAliases maps shorthand or legacy agent names to specialist templates.
var KnownAgentAliases = map[string]string{
	"sys":               "system",
	"system":            "system",
	"sh":                "system",
	"bash":              "system",
	"browser":           "browser",
	"web":               "browser",
	"research":          "research",
	"search":            "research",
	"productivity":      "productivity",
	"prod":              "productivity",
	"mail":              "productivity",
	"gmail":             "productivity",
	"calendar":          "productivity",
	"memory":            "memory",
	"mem":               "memory",
	"curiosity":         "curiosity",
	"audit":             "curiosity",
	"scout":             "curiosity",
	"onboard":           "curiosity",
	"explore":           "curiosity",
	"config":            "config",
	"settings":          "config",
	"admin":             "config",
	"setup":             "config",
	"github":            "github",
	"gh":                "github",
	"computer_use":      "computer_use",
	"computer":          "computer_use",
	"computer-use":      "computer_use",
	"screen":            "computer_use",
	"desktop":           "computer_use",
	"cua":               "computer_use",
	"agent-desktop":     "computer_use",
	"agent_desktop":     "computer_use",
	"telegram_personal": "telegram_personal",
	"telegram-personal": "telegram_personal",
	"personal-telegram": "telegram_personal",
	"telegram_account":  "telegram_personal",
	"telegram-account":  "telegram_personal",
	"chatty":            "telegram_personal",
	"telegram":          "telegram_personal",
	"tg":                "telegram_personal",
	"telegram-mcp":      "telegram_personal",
	"telegram_mcp":      "telegram_personal",
	"chats":             "telegram_personal",
	"messenger":         "telegram_personal",
}

// TaskRouter determines whether an inbound request follows the direct fast-path or manager coordination.
type TaskRouter struct {
	mu         sync.RWMutex
	configPath string
	agentsDir  string
	aliases    map[string]string
	loadErr    error
}

// NewTaskRouter constructs a TaskRouter auto-registering aliases from manifests with static fallback.
func NewTaskRouter() *TaskRouter {
	return NewTaskRouterWithConfig("config/agents.json", "src/agents")
}

// NewTaskRouterWithConfig constructs a TaskRouter from explicit config and agent paths.
func NewTaskRouterWithConfig(configPath, agentsDir string) *TaskRouter {
	if configPath == "" {
		configPath = "config/agents.json"
	}
	if agentsDir == "" {
		agentsDir = "src/agents"
	}
	aliases, loadErr := buildAliasMap(configPath, agentsDir)
	return &TaskRouter{
		configPath: configPath,
		agentsDir:  agentsDir,
		aliases:    aliases,
		loadErr:    loadErr,
	}
}

// Reload refreshes active agent aliases from disk so agent enable/disable changes apply immediately.
func (r *TaskRouter) Reload() error {
	updated, loadErr := buildAliasMap(r.configPath, r.agentsDir)
	r.mu.Lock()
	r.aliases = updated
	r.loadErr = loadErr
	r.mu.Unlock()
	return loadErr
}

// LoadError reports the registry error from the last load, if any.
func (r *TaskRouter) LoadError() error {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.loadErr
}

// buildAliasMap maps every active id, name, and alias to its canonical agent id.
func buildAliasMap(configPath, agentsDir string) (map[string]string, error) {
	registry, err := manifest.LoadAgentRegistry(configPath, agentsDir)
	if err != nil {
		return fallbackAliasMap(), err
	}

	aliasMap := make(map[string]string)
	for _, identity := range registry.Active() {
		aliasMap[identity.ID] = identity.ID
		aliasMap[identity.NameKey()] = identity.ID
		for _, alias := range identity.Aliases {
			if key, err := manifest.NormalizeAgentName(alias); err == nil {
				aliasMap[key] = identity.ID
			}
		}
	}

	// Static shorthands follow renames by resolving the template to its instance.
	for shorthand, template := range KnownAgentAliases {
		key, err := manifest.NormalizeAgentName(shorthand)
		if err != nil {
			continue
		}
		if identity, found := registry.Resolve(template); found {
			aliasMap[key] = identity.ID
		}
	}
	return aliasMap, nil
}

// fallbackAliasMap preserves legacy routing when the registry cannot be loaded.
func fallbackAliasMap() map[string]string {
	aliasMap := make(map[string]string, len(KnownAgentAliases))
	for alias, target := range KnownAgentAliases {
		aliasMap[strings.ToLower(alias)] = strings.ToLower(target)
	}
	return aliasMap
}

// Resolve analyzes the InboundTurnRequest and resolves the execution target.
func (r *TaskRouter) Resolve(req gateway.InboundTurnRequest) RouteDecision {
	target := req.TargetAgent
	if key, err := manifest.NormalizeAgentName(target); err == nil {
		target = key
	} else {
		target = strings.ToLower(strings.TrimSpace(target))
	}

	r.mu.RLock()
	aliasMap := r.aliases
	r.mu.RUnlock()
	if aliasMap == nil {
		aliasMap = fallbackAliasMap()
	}

	// If explicit agent is requested and recognized, use direct fast-path
	if canonicalAgent, exists := aliasMap[target]; exists {
		return RouteDecision{
			Type:        RouteFastPath,
			TargetAgent: canonicalAgent,
			Prompt:      req.Prompt,
		}
	}

	// Default: Unrouted or "auto" queries are handled by the Manager Agent
	return RouteDecision{
		Type:        RouteManager,
		TargetAgent: "manager",
		Prompt:      req.Prompt,
	}
}
