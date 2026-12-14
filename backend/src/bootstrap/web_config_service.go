package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"

	"assistant/src/adapters/web"
	"assistant/src/gateway"
	"assistant/src/orchestrator/safety"
)

type webConfigService struct {
	mu           sync.Mutex
	configDir    string
	workspaceDir string
	gw           *gateway.Gateway
	gatekeeper   *safety.Gatekeeper
}

func newWebConfigService(stack *Stack) *webConfigService {
	if stack == nil {
		return nil
	}
	return &webConfigService{
		configDir:    ResolveConfigDir(stack.Config.ConfigDir),
		workspaceDir: stack.Config.WorkspaceDir,
		gw:           stack.Gateway,
		gatekeeper:   stack.Gatekeeper,
	}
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

	applySystemPatch(raw, patch)
	if patch.SafetyMode != nil && s.gatekeeper != nil {
		if err := s.gatekeeper.SetMode(safety.SafetyMode(*patch.SafetyMode)); err != nil {
			return nil, fmt.Errorf("%w: %v", web.ErrInvalidConfigValue, err)
		}
	}

	if err := writeJSONAtomic(sysPath, raw); err != nil {
		return nil, err
	}

	if s.gw != nil {
		for agentID, modelName := range patch.HelperModels {
			clean := strings.TrimSpace(modelName)
			if clean == "" {
				continue
			}
			_ = s.gw.UpdateAgentModel(agentID, clean)
		}
	}

	return s.readSystemConfigLocked(ctx)
}

func (s *webConfigService) GetSafetyConfig(_ context.Context) (*web.WebSafetyConfig, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.buildSafetyConfigLocked(), nil
}

func (s *webConfigService) UpdateSafetyConfig(_ context.Context, patch web.WebSafetyPatch) (*web.WebSafetyConfig, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if patch.SafetyMode != nil {
		if s.gatekeeper == nil {
			return nil, fmt.Errorf("%w: safety gatekeeper unavailable", web.ErrInvalidConfigValue)
		}
		if err := s.gatekeeper.SetMode(safety.SafetyMode(*patch.SafetyMode)); err != nil {
			return nil, fmt.Errorf("%w: %v", web.ErrInvalidConfigValue, err)
		}
		sysPath := filepath.Join(s.configDir, "system.json")
		raw := readJSONMapOrEmpty(sysPath)
		raw["safety_mode"] = string(s.gatekeeper.Mode())
		if err := writeJSONAtomic(sysPath, raw); err != nil {
			return nil, err
		}
	}

	if patch.ToolName != nil && patch.RequireApproval != nil && s.gatekeeper != nil {
		toolName := strings.ToLower(strings.TrimSpace(*patch.ToolName))
		if toolName == "" {
			return nil, fmt.Errorf("%w: tool_name cannot be empty", web.ErrInvalidConfigValue)
		}
		s.gatekeeper.SetToolHITL(toolName, *patch.RequireApproval)
		if err := s.persistToolPolicyOverride(toolName, *patch.RequireApproval); err != nil {
			return nil, err
		}
	}

	return s.buildSafetyConfigLocked(), nil
}

func (s *webConfigService) GetAccounts(_ context.Context) ([]web.RedactedAccount, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	accounts := make([]web.RedactedAccount, 0)
	accounts = append(accounts, s.readRedactedGoogleAccounts()...)
	accounts = append(accounts, s.readRedactedMailWatcherAccounts()...)
	accounts = append(accounts, s.readRedactedTelegramAccount())
	accounts = append(accounts, web.RedactedAccount{
		ID:         "acc-workspace",
		Provider:   "Local Workspace",
		Label:      "Local Sandbox Workspace",
		Identifier: s.workspaceDir,
		Status:     "connected",
		Configured: true,
		Detail:     "Active local storage",
	})
	return accounts, nil
}

func (s *webConfigService) ListMCPServers(_ context.Context) ([]web.MCPServerStatus, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	serversMap, _, err := s.readMCPServersFile()
	if err != nil {
		return nil, err
	}
	return mapMCPServersToStatus(serversMap), nil
}

func (s *webConfigService) ToggleMCPServer(_ context.Context, id string, enabled bool) (*web.MCPServerStatus, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	cleanID := strings.TrimSpace(id)
	serversMap, root, err := s.readMCPServersFile()
	if err != nil {
		return nil, err
	}
	entry, ok := serversMap[cleanID]
	if !ok {
		return nil, fmt.Errorf("%w: mcp server %q", web.ErrConfigItemNotFound, cleanID)
	}
	entry["enabled"] = enabled
	serversMap[cleanID] = entry
	root["mcpServers"] = serversMap

	mcpPath := filepath.Join(s.configDir, "mcp_servers.json")
	if err := writeJSONAtomic(mcpPath, root); err != nil {
		return nil, err
	}

	status := toMCPServerStatus(cleanID, entry, true)
	return &status, nil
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
	userName := "User"
	if u, ok := raw["user_name"].(string); ok && strings.TrimSpace(u) != "" {
		userName = strings.TrimSpace(u)
	}
	userHandle := "Personal Workspace"
	if h, ok := raw["user_handle"].(string); ok && strings.TrimSpace(h) != "" {
		userHandle = strings.TrimSpace(h)
	}

	helperModels := make(map[string]string)
	var availableModels []string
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
	var rules []web.WebSafetyRule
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
	updated := false
	for _, item := range toolsSlice {
		entry, ok := item.(map[string]interface{})
		if !ok {
			continue
		}
		if name, _ := entry["name"].(string); strings.EqualFold(name, toolName) {
			entry["requires_hitl"] = requireApproval
			updated = true
			break
		}
		if name, _ := entry["tool_name"].(string); strings.EqualFold(name, toolName) {
			entry["requires_hitl"] = requireApproval
			updated = true
			break
		}
	}
	if !updated {
		toolsSlice = append(toolsSlice, map[string]interface{}{
			"tool_name":     toolName,
			"requires_hitl": requireApproval,
		})
	}
	raw["tools"] = toolsSlice
	return writeJSONAtomic(path, raw)
}

func (s *webConfigService) readRedactedGoogleAccounts() []web.RedactedAccount {
	path := filepath.Join(s.configDir, "google_accounts.json")
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var mapping map[string]string
	if err := json.Unmarshal(data, &mapping); err != nil {
		return nil
	}
	aliases := make([]string, 0, len(mapping))
	for alias := range mapping {
		aliases = append(aliases, alias)
	}
	sort.Strings(aliases)

	out := make([]web.RedactedAccount, 0, len(aliases))
	for _, alias := range aliases {
		email := strings.TrimSpace(mapping[alias])
		tokenExists := s.hasGoogleTokenFile(alias, email)
		status := "setup_needed"
		detail := "OAuth token not found"
		if tokenExists {
			status = "connected"
			detail = "OAuth token configured"
		}
		out = append(out, web.RedactedAccount{
			ID:         "acc-google-" + alias,
			Provider:   "Gmail",
			Label:      fmt.Sprintf("Google (%s)", alias),
			Identifier: email,
			Status:     status,
			Configured: tokenExists,
			Detail:     detail,
		})
	}
	return out
}

func (s *webConfigService) hasGoogleTokenFile(alias, email string) bool {
	candidates := []string{
		filepath.Join(s.configDir, "token.json"),
		filepath.Join(s.configDir, fmt.Sprintf("token_%s.json", alias)),
		filepath.Join(s.configDir, fmt.Sprintf("token_%s.json", email)),
	}
	for _, path := range candidates {
		if info, err := os.Stat(path); err == nil && !info.IsDir() {
			return true
		}
	}
	return false
}

func (s *webConfigService) readRedactedMailWatcherAccounts() []web.RedactedAccount {
	path := filepath.Join(s.configDir, "gmail_watcher.json")
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var parsed struct {
		Enabled  bool `json:"enabled"`
		Accounts []struct {
			Alias   string `json:"alias"`
			Email   string `json:"email"`
			Enabled bool   `json:"enabled"`
		} `json:"accounts"`
	}
	if err := json.Unmarshal(data, &parsed); err != nil {
		return nil
	}
	var out []web.RedactedAccount
	for _, acct := range parsed.Accounts {
		status := "paused"
		if parsed.Enabled && acct.Enabled {
			status = "connected"
		}
		out = append(out, web.RedactedAccount{
			ID:         "acc-watcher-" + acct.Alias,
			Provider:   "Google Calendar",
			Label:      fmt.Sprintf("Mail Watcher (%s)", acct.Alias),
			Identifier: acct.Email,
			Status:     status,
			Configured: acct.Email != "",
			Detail:     "Proactive inbox monitor",
		})
	}
	return out
}

func (s *webConfigService) readRedactedTelegramAccount() web.RedactedAccount {
	configured := strings.TrimSpace(os.Getenv("TELEGRAM_BOT_TOKEN")) != ""
	status := "setup_needed"
	detail := "TELEGRAM_BOT_TOKEN not set"
	if configured {
		status = "connected"
		detail = "Bot token configured"
	}
	return web.RedactedAccount{
		ID:         "acc-telegram",
		Provider:   "Telegram",
		Label:      "Telegram Bot Companion",
		Identifier: "Telegram Bot API",
		Status:     status,
		Configured: configured,
		Detail:     detail,
	}
}

func (s *webConfigService) readMCPServersFile() (map[string]map[string]interface{}, map[string]interface{}, error) {
	path := filepath.Join(s.configDir, "mcp_servers.json")
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return map[string]map[string]interface{}{}, map[string]interface{}{"mcpServers": map[string]interface{}{}}, nil
		}
		return nil, nil, err
	}
	var root map[string]interface{}
	if err := json.Unmarshal(data, &root); err != nil {
		return nil, nil, err
	}
	rawServers, _ := root["mcpServers"].(map[string]interface{})
	servers := make(map[string]map[string]interface{}, len(rawServers))
	for id, val := range rawServers {
		if m, ok := val.(map[string]interface{}); ok {
			servers[id] = m
		}
	}
	return servers, root, nil
}

func mapMCPServersToStatus(servers map[string]map[string]interface{}) []web.MCPServerStatus {
	ids := make([]string, 0, len(servers))
	for id := range servers {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	out := make([]web.MCPServerStatus, 0, len(ids))
	for _, id := range ids {
		out = append(out, toMCPServerStatus(id, servers[id], false))
	}
	return out
}

func toMCPServerStatus(id string, entry map[string]interface{}, restartRequired bool) web.MCPServerStatus {
	cmd, _ := entry["command"].(string)
	enabled := true
	if val, ok := entry["enabled"].(bool); ok {
		enabled = val
	}
	var envKeys []string
	if envMap, ok := entry["env"].(map[string]interface{}); ok {
		for k := range envMap {
			envKeys = append(envKeys, k)
		}
		sort.Strings(envKeys)
	}
	return web.MCPServerStatus{
		ID:              id,
		Name:            id,
		Command:         cmd,
		Enabled:         enabled,
		EnvKeys:         envKeys,
		RestartRequired: restartRequired,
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
	if patch.DefaultModel != nil && strings.TrimSpace(*patch.DefaultModel) != "" {
		modelsMap["default_model"] = strings.TrimSpace(*patch.DefaultModel)
		if patch.ActiveModel == nil {
			modelsMap["active_model"] = strings.TrimSpace(*patch.DefaultModel)
		}
	}
	if patch.ActiveModel != nil && strings.TrimSpace(*patch.ActiveModel) != "" {
		modelsMap["active_model"] = strings.TrimSpace(*patch.ActiveModel)
	}
	if patch.UseLocalOllama != nil && *patch.UseLocalOllama {
		modelsMap["provider"] = "ollama"
	} else if patch.UseLocalOllama != nil && !*patch.UseLocalOllama && modelsMap["provider"] == "ollama" {
		modelsMap["provider"] = "google"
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
