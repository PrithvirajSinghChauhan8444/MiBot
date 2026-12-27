package config

import (
	"context"
	"fmt"
	"strings"

	"assistant/src/tools"
)

var protectedCoreAgents = map[string]bool{
	"manager": true,
	"config":  true,
	"system":  true,
}

// ConfigListAgentsTool lists all registered agents and their configuration status.
type ConfigListAgentsTool struct {
	deps Dependencies
}

func NewConfigListAgentsTool(deps Dependencies) *ConfigListAgentsTool {
	return &ConfigListAgentsTool{deps: deps}
}

func (t *ConfigListAgentsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "config_list_agents",
		Category:           "config",
		Description:        "Lists all registered assistant agents with their enabled status, assigned model, capabilities, and declared tools.",
		ParameterSchema:    `{"type":"object","properties":{}}`,
		PromptUsageTip:     "Call before enabling/disabling agents or changing models so you use exact canonical agent IDs.",
		Risk:               tools.RiskLow,
		RequiredCapability: "config",
	}
}

func (t *ConfigListAgentsTool) Execute(_ context.Context, _ string) (*tools.ToolResult, error) {
	if t.deps.Agents == nil {
		return toolError("agent control plane is not attached"), nil
	}
	agents, err := t.deps.Agents.ListAgents()
	if err != nil {
		return toolError(fmt.Sprintf("failed to list agents: %v", err)), nil
	}
	active, disabled := 0, 0
	for _, ag := range agents {
		if ag.Enabled {
			active++
		} else {
			disabled++
		}
	}
	return toolJSON(map[string]interface{}{
		"total_agents":    len(agents),
		"active_agents":   active,
		"disabled_agents": disabled,
		"agents":          agents,
	})
}

// ConfigSetAgentStatusTool enables or disables a specialist agent in config/agents.json.
type ConfigSetAgentStatusTool struct {
	deps Dependencies
}

func NewConfigSetAgentStatusTool(deps Dependencies) *ConfigSetAgentStatusTool {
	return &ConfigSetAgentStatusTool{deps: deps}
}

func (t *ConfigSetAgentStatusTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "config_set_agent_status",
		Category:           "config",
		Description:        "Enables or disables a specialist worker agent in config/agents.json and reloads routing immediately.",
		ParameterSchema:    `{"type":"object","properties":{"agent_id":{"type":"string","description":"Agent ID, nickname, or alias (e.g. curiosity, Nosy, browser, Tabby)"},"enabled":{"type":"boolean","description":"True to enable the agent, false to disable it"}},"required":["agent_id","enabled"]}`,
		PromptUsageTip:     "Protected core agents (manager, config, system) cannot be disabled.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "config",
	}
}

func (t *ConfigSetAgentStatusTool) Execute(_ context.Context, argsJSON string) (*tools.ToolResult, error) {
	if t.deps.Agents == nil {
		return toolError("agent control plane is not attached"), nil
	}
	var args struct {
		AgentID string `json:"agent_id"`
		Enabled *bool  `json:"enabled"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	cleanID, err := resolveConfigAgentID(t.deps.Agents, args.AgentID)
	if err != nil {
		return toolError(err.Error()), nil
	}
	if args.Enabled == nil {
		return toolError("enabled boolean is required"), nil
	}
	if !*args.Enabled && protectedCoreAgents[cleanID] {
		return toolError(fmt.Sprintf("cannot disable protected core agent %q", cleanID)), nil
	}

	if err := t.deps.Agents.SetAgentStatus(cleanID, *args.Enabled); err != nil {
		return toolError(fmt.Sprintf("failed to update agent %q: %v", cleanID, err)), nil
	}
	routerReloaded := false
	if t.deps.Router != nil {
		if err := t.deps.Router.ReloadRouter(); err == nil {
			routerReloaded = true
		}
	}
	return toolJSON(map[string]interface{}{
		"agent_id":        cleanID,
		"enabled":         *args.Enabled,
		"router_reloaded": routerReloaded,
		"applied_live":    true,
	})
}

// ConfigSetAgentNameTool assigns a unique case-insensitive human-facing name to an agent.
type ConfigSetAgentNameTool struct {
	deps Dependencies
}

func NewConfigSetAgentNameTool(deps Dependencies) *ConfigSetAgentNameTool {
	return &ConfigSetAgentNameTool{deps: deps}
}

func (t *ConfigSetAgentNameTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "config_set_agent_name",
		Category:           "config",
		Description:        "Renames an agent in config/agents.json after validating ASCII format and global uniqueness across all agent IDs, names, and aliases, then reloads routing immediately.",
		ParameterSchema:    `{"type":"object","properties":{"agent_id":{"type":"string","description":"Target agent ID, current nickname, or alias (e.g. system, Gremlin, manager, Boss)"},"name":{"type":"string","description":"New globally unique ASCII name (1-64 chars, starts with letter/digit, case-insensitive uniqueness)"}},"required":["agent_id","name"]}`,
		PromptUsageTip:     "Use config_list_agents first to check existing names and aliases so the new name does not collide.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "config",
	}
}

func (t *ConfigSetAgentNameTool) Execute(_ context.Context, argsJSON string) (*tools.ToolResult, error) {
	if t.deps.Agents == nil {
		return toolError("agent control plane is not attached"), nil
	}
	var args struct {
		AgentID string `json:"agent_id"`
		Name    string `json:"name"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	cleanID, err := resolveConfigAgentID(t.deps.Agents, args.AgentID)
	if err != nil {
		return toolError(err.Error()), nil
	}
	cleanName := strings.TrimSpace(args.Name)
	if cleanName == "" {
		return toolError("name cannot be empty"), nil
	}
	if err := t.deps.Agents.RenameAgent(cleanID, cleanName); err != nil {
		return toolError(fmt.Sprintf("failed to rename agent %q: %v", cleanID, err)), nil
	}
	routerReloaded := false
	if t.deps.Router != nil {
		if err := t.deps.Router.ReloadRouter(); err == nil {
			routerReloaded = true
		}
	}
	return toolJSON(map[string]interface{}{
		"agent_id":        cleanID,
		"name":            cleanName,
		"router_reloaded": routerReloaded,
		"applied_live":    true,
	})
}

// ConfigSetAgentModelTool updates an agent's assigned model, temperature, or iteration budget.
type ConfigSetAgentModelTool struct {
	deps Dependencies
}

func NewConfigSetAgentModelTool(deps Dependencies) *ConfigSetAgentModelTool {
	return &ConfigSetAgentModelTool{deps: deps}
}

func (t *ConfigSetAgentModelTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "config_set_agent_model",
		Category:           "config",
		Description:        "Updates an agent's assigned LLM model, temperature, or max_iterations in config/agents.json.",
		ParameterSchema:    `{"type":"object","properties":{"agent_id":{"type":"string","description":"Agent ID, nickname, or alias (e.g. manager, Boss, system, Gremlin, browser, Tabby)"},"model":{"type":"string","description":"Model identifier (e.g. google:gemini-2.5-flash or gemini-3.5-flash-lite)"},"temperature":{"type":"number","description":"Optional sampling temperature between 0.0 and 2.0"},"max_iterations":{"type":"integer","description":"Optional max ReAct iterations (>= 0, where 0 means unlimited)"}},"required":["agent_id"]}`,
		PromptUsageTip:     "Use config_list_models first if unsure of available model IDs.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "config",
	}
}

func (t *ConfigSetAgentModelTool) Execute(_ context.Context, argsJSON string) (*tools.ToolResult, error) {
	if t.deps.Agents == nil {
		return toolError("agent control plane is not attached"), nil
	}
	var args struct {
		AgentID       string   `json:"agent_id"`
		Model         string   `json:"model"`
		Temperature   *float64 `json:"temperature"`
		MaxIterations *int     `json:"max_iterations"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	cleanID, err := resolveConfigAgentID(t.deps.Agents, args.AgentID)
	if err != nil {
		return toolError(err.Error()), nil
	}
	cleanModel := strings.TrimSpace(args.Model)
	if cleanModel == "" && args.Temperature == nil && args.MaxIterations == nil {
		return toolError("at least one of model, temperature, or max_iterations must be provided"), nil
	}
	if args.Temperature != nil && (*args.Temperature < 0.0 || *args.Temperature > 2.0) {
		return toolError("temperature must be between 0.0 and 2.0"), nil
	}
	if args.MaxIterations != nil && *args.MaxIterations < 0 {
		return toolError("max_iterations must be >= 0"), nil
	}

	if cleanModel != "" {
		if err := t.deps.Agents.UpdateAgentModel(cleanID, cleanModel); err != nil {
			return toolError(fmt.Sprintf("failed to update model for %q: %v", cleanID, err)), nil
		}
	}
	if args.Temperature != nil || args.MaxIterations != nil {
		if err := t.deps.Agents.UpdateAgentParams(cleanID, args.Temperature, args.MaxIterations); err != nil {
			return toolError(fmt.Sprintf("failed to update parameters for %q: %v", cleanID, err)), nil
		}
	}

	return toolJSON(map[string]interface{}{
		"agent_id":       cleanID,
		"model":          cleanModel,
		"temperature":    args.Temperature,
		"max_iterations": args.MaxIterations,
		"applied_live":   true,
	})
}

// ConfigListModelsTool lists available GenAI models and configured fallbacks.
type ConfigListModelsTool struct {
	deps Dependencies
}

func NewConfigListModelsTool(deps Dependencies) *ConfigListModelsTool {
	return &ConfigListModelsTool{deps: deps}
}

func (t *ConfigListModelsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "config_list_models",
		Category:           "config",
		Description:        "Lists available LLM models from the model service along with configured default and fallback models from config/system.json.",
		ParameterSchema:    `{"type":"object","properties":{"force_refresh":{"type":"boolean","description":"Force refresh model catalog from provider API","default":false}}}`,
		PromptUsageTip:     "Use to discover valid model names before calling config_set_agent_model or config_set_system.",
		Risk:               tools.RiskLow,
		RequiredCapability: "config",
	}
}

func (t *ConfigListModelsTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args struct {
		ForceRefresh bool `json:"force_refresh"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}

	var liveModels []ModelInfo
	var liveErr string
	if t.deps.Agents != nil {
		models, err := t.deps.Agents.ListAvailableModels(ctx, args.ForceRefresh)
		if err != nil {
			liveErr = err.Error()
		} else {
			liveModels = models
		}
	}

	var configuredModels interface{}
	sysPath := resolveConfigPath(t.deps.ConfigDir, "system.json")
	if sysMap, err := readJSONMap(sysPath); err == nil {
		configuredModels = sysMap["models"]
	}

	resp := map[string]interface{}{
		"configured_models": configuredModels,
		"available_models":  liveModels,
	}
	if liveErr != "" {
		resp["provider_error"] = liveErr
	}
	return toolJSON(resp)
}

func resolveConfigAgentID(agents AgentControlPlane, raw string) (string, error) {
	trimmed := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(raw), "@"))
	if trimmed == "" {
		return "", fmt.Errorf("agent_id cannot be empty")
	}
	resolved, err := agents.ResolveAgentID(trimmed)
	if err != nil {
		return "", fmt.Errorf("unknown agent %q: %w", raw, err)
	}
	return resolved, nil
}
