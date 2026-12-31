package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"assistant/src/adapters/web"
	"assistant/src/auditlog"
	"assistant/src/gateway"
	"assistant/src/gateway/watchers/gmail"
	"assistant/src/mcp"
	"assistant/src/orchestrator/safety"
	"assistant/src/tools"
	"assistant/src/tools/dispatcher"
)

type webConfigService struct {
	mu           sync.Mutex
	configDir    string
	workspaceDir string
	gw           *gateway.Gateway
	gatekeeper   *safety.Gatekeeper
	mailWatcher  *gmail.WatcherManager
	toolRegistry *tools.ToolRegistry
	mcpHub       *mcp.Hub
	mcpReload    func(ctx context.Context, registry *tools.ToolRegistry, configDir string) (*mcp.Hub, error)
	audit        auditlog.Sink

	telegramInstallMu     sync.Mutex
	telegramJobMu         sync.Mutex
	telegramJob           *web.TelegramInstallJob
	telegramInstallCancel context.CancelFunc
	telegramCredJobMu     sync.Mutex
	telegramCredJob       *web.TelegramInstallJob
	telegramCredCancel    context.CancelFunc
	telegramLoginMu       sync.Mutex
	telegramLogins        map[string]*telegramLoginState
	telegramRun           telegramCommandFunc
	telegramLookPath      func(string) (string, error)
	telegramPython        string
}

func newWebConfigService(stack *Stack) *webConfigService {
	if stack == nil {
		return nil
	}
	var audit auditlog.Sink
	if stack.Gateway != nil {
		audit = stack.Gateway
	}
	return &webConfigService{
		configDir:    ResolveConfigDir(stack.Config.ConfigDir),
		workspaceDir: stack.Config.WorkspaceDir,
		gw:           stack.Gateway,
		gatekeeper:   stack.Gatekeeper,
		mailWatcher:  stack.MailWatcher,
		toolRegistry: stack.ToolRegistry,
		mcpHub:       stack.MCPHub,
		mcpReload: func(ctx context.Context, registry *tools.ToolRegistry, configDir string) (*mcp.Hub, error) {
			return dispatcher.RegisterMCPToolsWithOptions(ctx, registry, configDir, dispatcher.MCPRuntimeOptions{
				WorkspaceDir: stack.Config.WorkspaceDir,
				ArtifactsDir: stack.Config.ArtifactsDir,
			})
		},
		audit: audit,
	}
}

func (s *webConfigService) recordChange(ctx context.Context, target, field, oldValue, newValue string) {
	if s == nil || s.audit == nil {
		return
	}
	s.audit.RecordConfigChange(ctx, auditlog.ConfigChange{
		Actor:    "user",
		Target:   target,
		Field:    field,
		OldValue: oldValue,
		NewValue: newValue,
		Status:   "applied",
	})
}

func (s *webConfigService) GetConfig(ctx context.Context) (*web.WebSystemConfig, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.readSystemConfigLocked(ctx)
}

func (s *webConfigService) UpdateConfig(ctx context.Context, patch web.WebSystemConfigPatch) (*web.WebSystemConfig, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	sysPath := filepath.Join(s.configDir, "system.json")
	raw := readJSONMapOrEmpty(sysPath)
	before := cloneJSONMap(raw)

	applySystemPatch(raw, patch)
	if patch.SafetyMode != nil && s.gatekeeper != nil {
		if err := s.gatekeeper.SetMode(safety.SafetyMode(*patch.SafetyMode)); err != nil {
			return nil, fmt.Errorf("%w: %v", web.ErrInvalidConfigValue, err)
		}
	}

	if err := writeJSONAtomic(sysPath, raw); err != nil {
		return nil, err
	}

	if err := s.syncModelsToGateway(raw, patch); err != nil {
		return nil, err
	}
	if patch.EnableMailWatcher != nil && s.mailWatcher != nil {
		if *patch.EnableMailWatcher {
			if err := s.mailWatcher.Start(context.Background()); err != nil {
				return nil, fmt.Errorf("failed to start mail watcher: %w", err)
			}
		} else if err := s.mailWatcher.Stop(); err != nil {
			return nil, fmt.Errorf("failed to stop mail watcher: %w", err)
		}
	}

	s.recordSystemConfigDiff(ctx, before, raw)
	return s.readSystemConfigLocked(ctx)
}

func cloneJSONMap(source map[string]interface{}) map[string]interface{} {
	if source == nil {
		return map[string]interface{}{}
	}
	encoded, err := json.Marshal(source)
	if err != nil {
		return map[string]interface{}{}
	}
	var clone map[string]interface{}
	if err := json.Unmarshal(encoded, &clone); err != nil || clone == nil {
		return map[string]interface{}{}
	}
	return clone
}

func (s *webConfigService) recordSystemConfigDiff(ctx context.Context, before, after map[string]interface{}) {
	fields := []struct {
		path []string
		name string
	}{
		{[]string{"user_name"}, "user_name"},
		{[]string{"user_handle"}, "user_handle"},
		{[]string{"timezone"}, "timezone"},
		{[]string{"persona"}, "persona"},
		{[]string{"safety_mode"}, "safety_mode"},
		{[]string{"enable_mail_watcher"}, "enable_mail_watcher"},
		{[]string{"models", "provider"}, "models.provider"},
		{[]string{"models", "default_model"}, "models.default_model"},
		{[]string{"models", "active_model"}, "models.active_model"},
		{[]string{"models", "thinking", "budget"}, "models.thinking.budget"},
	}
	for _, field := range fields {
		oldValue := auditlog.StringValue(lookupNestedValue(before, field.path...))
		newValue := auditlog.StringValue(lookupNestedValue(after, field.path...))
		if oldValue != newValue {
			s.recordChange(ctx, "system", field.name, oldValue, newValue)
		}
	}
}

func lookupNestedValue(raw map[string]interface{}, path ...string) interface{} {
	var current interface{} = raw
	for _, segment := range path {
		asMap, ok := current.(map[string]interface{})
		if !ok {
			return nil
		}
		current = asMap[segment]
	}
	return current
}

func (s *webConfigService) syncModelsToGateway(raw map[string]interface{}, patch web.WebSystemConfigPatch) error {
	if s.gw == nil {
		return nil
	}
	if modelChanged(patch) {
		selectedModel := activeModelFromConfig(raw)
		if selectedModel != "" {
			if err := s.gw.UpdateAllAgentModels(selectedModel); err != nil {
				return fmt.Errorf("failed to apply default model to all agents: %w", err)
			}
		}
	}
	for agentID, modelName := range patch.HelperModels {
		clean := strings.TrimSpace(modelName)
		if clean == "" {
			continue
		}
		if err := s.gw.UpdateAgentModel(agentID, clean); err != nil {
			return fmt.Errorf("failed to update model for agent %q: %w", agentID, err)
		}
	}
	return nil
}

func modelChanged(patch web.WebSystemConfigPatch) bool {
	return patch.DefaultModel != nil || patch.ActiveModel != nil || patch.UseLocalOllama != nil
}

func activeModelFromConfig(raw map[string]interface{}) string {
	modelsMap, _ := raw["models"].(map[string]interface{})
	if active, _ := modelsMap["active_model"].(string); strings.TrimSpace(active) != "" {
		return strings.TrimSpace(active)
	}
	if def, _ := modelsMap["default_model"].(string); strings.TrimSpace(def) != "" {
		return strings.TrimSpace(def)
	}
	return ""
}

func (s *webConfigService) GetSafetyConfig(_ context.Context) (*web.WebSafetyConfig, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.buildSafetyConfigLocked(), nil
}

func (s *webConfigService) UpdateSafetyConfig(ctx context.Context, patch web.WebSafetyPatch) (*web.WebSafetyConfig, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if patch.SafetyMode != nil {
		if s.gatekeeper == nil {
			return nil, fmt.Errorf("%w: safety gatekeeper unavailable", web.ErrInvalidConfigValue)
		}
		oldMode := string(s.gatekeeper.Mode())
		if err := s.gatekeeper.SetMode(safety.SafetyMode(*patch.SafetyMode)); err != nil {
			return nil, fmt.Errorf("%w: %v", web.ErrInvalidConfigValue, err)
		}
		newMode := string(s.gatekeeper.Mode())
		sysPath := filepath.Join(s.configDir, "system.json")
		raw := readJSONMapOrEmpty(sysPath)
		raw["safety_mode"] = newMode
		if err := writeJSONAtomic(sysPath, raw); err != nil {
			return nil, err
		}
		if oldMode != newMode {
			s.recordChange(ctx, "system", "safety_mode", oldMode, newMode)
		}
	}

	if patch.ToolName != nil && patch.RequireApproval != nil && s.gatekeeper != nil {
		toolName := strings.ToLower(strings.TrimSpace(*patch.ToolName))
		if toolName == "" {
			return nil, fmt.Errorf("%w: tool_name cannot be empty", web.ErrInvalidConfigValue)
		}
		oldApproval := false
		if policy, exists := s.gatekeeper.GetPolicy(toolName); exists {
			oldApproval = policy.Risk == safety.RiskHigh
			if policy.RequiresHITL != nil {
				oldApproval = *policy.RequiresHITL
			}
		}
		s.gatekeeper.SetToolHITL(toolName, *patch.RequireApproval)
		if err := s.persistToolPolicyOverride(toolName, *patch.RequireApproval); err != nil {
			return nil, err
		}
		if oldApproval != *patch.RequireApproval {
			s.recordChange(
				ctx,
				"tool_policy:"+toolName,
				"require_approval",
				fmt.Sprintf("%v", oldApproval),
				fmt.Sprintf("%v", *patch.RequireApproval),
			)
		}
	}

	return s.buildSafetyConfigLocked(), nil
}

func (s *webConfigService) readSystemConfigLocked(ctx context.Context) (*web.WebSystemConfig, error) {
	sysCfg := LoadConfig(filepath.Join(s.configDir, "system.json"))
	raw := readJSONMapOrEmpty(filepath.Join(s.configDir, "system.json"))

	safetyMode := string(safety.ModeSupervised)
	if s.gatekeeper != nil {
		safetyMode = string(s.gatekeeper.Mode())
	} else if m, ok := raw["safety_mode"].(string); ok && m != "" {
		safetyMode = m
	}

	thinkingBudget := 1024
	if modelsRaw, ok := raw["models"].(map[string]interface{}); ok {
		if thinkingRaw, ok := modelsRaw["thinking"].(map[string]interface{}); ok {
			if b, ok := thinkingRaw["budget"].(float64); ok && b > 0 {
				thinkingBudget = int(b)
			}
		}
	}

	persona := "buddy"
	if p, ok := raw["persona"].(string); ok && strings.TrimSpace(p) != "" {
		persona = strings.TrimSpace(p)
	}
	userName := resolveUserDisplayName(raw, s.configDir, s.workspaceDir)
	userHandle := "Personal Workspace"
	if h, ok := raw["user_handle"].(string); ok && strings.TrimSpace(h) != "" {
		userHandle = strings.TrimSpace(h)
	}

	helperModels := make(map[string]string)
	availableModels := make([]string, 0)
	if s.gw != nil {
		if cat, err := s.gw.GetAgentCatalog(); err == nil && cat != nil {
			for id, ag := range cat.Agents {
				key := id
				if key == "manager" {
					key = "auto"
				}
				helperModels[key] = ag.AssignedModel
			}
		}
		if models, err := s.gw.ListAvailableModels(ctx, false); err == nil {
			for _, m := range models {
				availableModels = append(availableModels, m.Name)
			}
		}
	}

	return &web.WebSystemConfig{
		UserName:          userName,
		UserHandle:        userHandle,
		Provider:          sysCfg.Models.Provider,
		DefaultModel:      sysCfg.Models.DefaultModel,
		ActiveModel:       sysCfg.Models.ActiveModel,
		FallbackModels:    sysCfg.Models.FallbackModels,
		ThinkingBudget:    thinkingBudget,
		Timezone:          sysCfg.Timezone,
		Persona:           persona,
		SafetyMode:        safetyMode,
		EnableMailWatcher: sysCfg.EnableMailWatcher,
		EnableScheduler:   sysCfg.EnableScheduler,
		UseLocalOllama:    strings.EqualFold(sysCfg.Models.Provider, "ollama") || strings.HasPrefix(strings.ToLower(sysCfg.Models.ActiveModel), "ollama:"),
		HelperModels:      helperModels,
		AvailableModels:   availableModels,
	}, nil
}

func (s *webConfigService) buildSafetyConfigLocked() *web.WebSafetyConfig {
	mode := string(safety.ModeSupervised)
	rules := make([]web.WebSafetyRule, 0)
	if s.gatekeeper != nil {
		mode = string(s.gatekeeper.Mode())
		for _, p := range s.gatekeeper.ListPolicies() {
			reqApproval := p.Risk == safety.RiskHigh
			if p.RequiresHITL != nil {
				reqApproval = *p.RequiresHITL
			}
			rules = append(rules, web.WebSafetyRule{
				ToolName:           p.ToolName,
				Risk:               string(p.Risk),
				RequiresHITL:       reqApproval,
				RequiredCapability: p.RequiredCapability,
			})
		}
	}
	return &web.WebSafetyConfig{
		SafetyMode: mode,
		Rules:      rules,
	}
}

func (s *webConfigService) persistToolPolicyOverride(toolName string, requireApproval bool) error {
	path := filepath.Join(s.configDir, "safety_policies.json")
	raw := readJSONMapOrEmpty(path)
	toolsSlice, _ := raw["tools"].([]interface{})

	policy, hasPolicy := s.gatekeeper.GetPolicy(toolName)
	risk := string(safety.RiskMedium)
	reqInteractive := requireApproval
	reqCap := ""
	if hasPolicy {
		if policy.Risk != "" {
			risk = string(policy.Risk)
		}
		reqInteractive = policy.RequiresInteractive
		reqCap = policy.RequiredCapability
	}

	updated := false
	for _, item := range toolsSlice {
		entry, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		if name, _ := entry["name"].(string); strings.EqualFold(name, toolName) {
			applyPolicyEntryOverride(entry, requireApproval, risk, reqInteractive, reqCap)
			updated = true
			break
		}
		if name, _ := entry["tool_name"].(string); strings.EqualFold(name, toolName) {
			applyPolicyEntryOverride(entry, requireApproval, risk, reqInteractive, reqCap)
			updated = true
			break
		}
	}
	if !updated {
		newEntry := map[string]interface{}{
			"name":                 toolName,
			"risk":                 risk,
			"requires_interactive": reqInteractive,
			"requires_hitl":        requireApproval,
		}
		if reqCap != "" {
			newEntry["required_capability"] = reqCap
		}
		toolsSlice = append(toolsSlice, newEntry)
	}
	raw["tools"] = toolsSlice
	return writeJSONAtomic(path, raw)
}

func applyPolicyEntryOverride(
	entry map[string]interface{},
	requireApproval bool,
	risk string,
	reqInteractive bool,
	reqCap string,
) {
	entry["requires_hitl"] = requireApproval
	if existingRisk, _ := entry["risk"].(string); strings.TrimSpace(existingRisk) == "" && risk != "" {
		entry["risk"] = risk
	}
	if _, hasInteractive := entry["requires_interactive"]; !hasInteractive {
		entry["requires_interactive"] = reqInteractive
	}
	if existingCap, _ := entry["required_capability"].(string); strings.TrimSpace(existingCap) == "" && reqCap != "" {
		entry["required_capability"] = reqCap
	}
}

func applySystemPatch(raw map[string]interface{}, patch web.WebSystemConfigPatch) {
	if patch.UserName != nil {
		raw["user_name"] = strings.TrimSpace(*patch.UserName)
	}
	if patch.UserHandle != nil {
		raw["user_handle"] = strings.TrimSpace(*patch.UserHandle)
	}
	if patch.Timezone != nil && strings.TrimSpace(*patch.Timezone) != "" {
		raw["timezone"] = strings.TrimSpace(*patch.Timezone)
	}
	if patch.Persona != nil && strings.TrimSpace(*patch.Persona) != "" {
		raw["persona"] = strings.ToLower(strings.TrimSpace(*patch.Persona))
	}
	if patch.SafetyMode != nil {
		raw["safety_mode"] = strings.ToLower(strings.TrimSpace(*patch.SafetyMode))
	}
	if patch.EnableMailWatcher != nil {
		raw["enable_mail_watcher"] = *patch.EnableMailWatcher
	}

	modelsMap, _ := raw["models"].(map[string]interface{})
	if modelsMap == nil {
		modelsMap = make(map[string]interface{})
	}
	if patch.Provider != nil && strings.TrimSpace(*patch.Provider) != "" {
		modelsMap["provider"] = strings.TrimSpace(*patch.Provider)
	}
	selectedModel := ""
	if patch.DefaultModel != nil && strings.TrimSpace(*patch.DefaultModel) != "" {
		selectedModel = strings.TrimSpace(*patch.DefaultModel)
		modelsMap["default_model"] = selectedModel
		if patch.ActiveModel == nil {
			modelsMap["active_model"] = selectedModel
		}
	}
	if patch.ActiveModel != nil && strings.TrimSpace(*patch.ActiveModel) != "" {
		selectedModel = strings.TrimSpace(*patch.ActiveModel)
		modelsMap["active_model"] = selectedModel
	}
	if (patch.Provider == nil || strings.TrimSpace(*patch.Provider) == "") && selectedModel != "" {
		modelsMap["provider"] = providerFromModelID(selectedModel)
	}
	if patch.UseLocalOllama != nil && *patch.UseLocalOllama {
		modelsMap["provider"] = "ollama"
	} else if patch.UseLocalOllama != nil && !*patch.UseLocalOllama {
		if prov, _ := modelsMap["provider"].(string); strings.EqualFold(prov, "ollama") {
			modelsMap["provider"] = "google"
		}
		const fallbackGoogleModel = "google:gemini-2.5-flash"
		if defModel, _ := modelsMap["default_model"].(string); strings.HasPrefix(strings.ToLower(strings.TrimSpace(defModel)), "ollama:") {
			modelsMap["default_model"] = fallbackGoogleModel
		}
		if actModel, _ := modelsMap["active_model"].(string); strings.HasPrefix(strings.ToLower(strings.TrimSpace(actModel)), "ollama:") {
			nextActive := fallbackGoogleModel
			if defModel, _ := modelsMap["default_model"].(string); strings.TrimSpace(defModel) != "" && !strings.HasPrefix(strings.ToLower(strings.TrimSpace(defModel)), "ollama:") {
				nextActive = strings.TrimSpace(defModel)
			}
			modelsMap["active_model"] = nextActive
		}
	}
	if patch.ThinkingBudget != nil && *patch.ThinkingBudget > 0 {
		thinkingMap, _ := modelsMap["thinking"].(map[string]interface{})
		if thinkingMap == nil {
			thinkingMap = make(map[string]interface{})
		}
		thinkingMap["budget"] = *patch.ThinkingBudget
		modelsMap["thinking"] = thinkingMap
	}
	if len(modelsMap) > 0 {
		raw["models"] = modelsMap
	}
}

func providerFromModelID(modelID string) string {
	clean := strings.TrimSpace(modelID)
	prefix, _, hasPrefix := strings.Cut(clean, ":")
	if !hasPrefix {
		return "google"
	}
	switch strings.ToLower(strings.TrimSpace(prefix)) {
	case "gemini", "google":
		return "google"
	case "gpt", "openai":
		return "openai"
	case "claude", "anthropic":
		return "anthropic"
	case "ollama":
		return "ollama"
	case "opencode", "opencode-go", "opencode_go":
		return "opencode"
	default:
		return strings.ToLower(strings.TrimSpace(prefix))
	}
}

func resolveUserDisplayName(raw map[string]interface{}, configDir, workspaceDir string) string {
	if u, ok := raw["user_name"].(string); ok {
		trimmed := strings.TrimSpace(u)
		if trimmed != "" && !strings.EqualFold(trimmed, "user") {
			return trimmed
		}
	}

	memDir := resolveMemoryDir(Config{
		ConfigDir:    configDir,
		WorkspaceDir: workspaceDir,
	})
	if data, err := os.ReadFile(filepath.Join(memDir, "profile.md")); err == nil {
		if name := parseProfileNameFromMarkdown(string(data)); name != "" {
			return name
		}
	}
	return "USER"
}

func parseProfileNameFromMarkdown(content string) string {
	section := ""
	for _, rawLine := range strings.Split(content, "\n") {
		line := strings.TrimSpace(rawLine)
		if strings.HasPrefix(line, "## ") {
			section = strings.ToLower(strings.TrimSpace(strings.TrimPrefix(line, "## ")))
			continue
		}
		if section != "" && section != "identity" && section != "profile" {
			continue
		}
		line = strings.TrimSpace(strings.TrimLeft(line, "-*"))
		if len(line) < 5 || !strings.EqualFold(line[:5], "name:") {
			continue
		}
		val := strings.TrimSpace(line[5:])
		if val != "" && !strings.EqualFold(val, "user") {
			return val
		}
	}
	return ""
}

func readJSONMapOrEmpty(path string) map[string]interface{} {
	data, err := os.ReadFile(path)
	if err != nil || len(data) == 0 {
		return make(map[string]interface{})
	}
	var out map[string]interface{}
	if err := json.Unmarshal(data, &out); err != nil || out == nil {
		return make(map[string]interface{})
	}
	return out
}

func writeJSONAtomic(path string, payload interface{}) error {
	bytes, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return err
	}
	bytes = append(bytes, '\n')
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, bytes, 0600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}
