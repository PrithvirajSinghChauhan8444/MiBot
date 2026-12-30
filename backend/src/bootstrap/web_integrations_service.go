package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"assistant/src/adapters/web"
)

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

func (s *webConfigService) ToggleMCPServer(ctx context.Context, id string, enabled bool) (*web.MCPServerStatus, error) {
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
	oldEnabled := true
	if val, ok := entry["enabled"].(bool); ok {
		oldEnabled = val
	}
	entry["enabled"] = enabled
	serversMap[cleanID] = entry
	root["mcpServers"] = serversMap

	mcpPath := filepath.Join(s.configDir, "mcp_servers.json")
	if err := writeJSONAtomic(mcpPath, root); err != nil {
		return nil, err
	}
	s.reloadMCPToolsLocked(context.Background())
	if oldEnabled != enabled {
		s.recordChange(ctx, "mcp_server:"+cleanID, "enabled", fmt.Sprintf("%v", oldEnabled), fmt.Sprintf("%v", enabled))
	}

	status := toMCPServerStatus(cleanID, entry, true)
	return &status, nil
}

func (s *webConfigService) reloadMCPToolsLocked(ctx context.Context) {
	if s.toolRegistry == nil {
		return
	}
	if s.mcpHub != nil {
		s.mcpHub.Close()
		s.mcpHub = nil
	}
	if hub, err := s.mcpReload(ctx, s.toolRegistry, s.configDir); err == nil {
		s.mcpHub = hub
	}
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
	out := make([]web.RedactedAccount, 0, len(parsed.Accounts))
	for _, acct := range parsed.Accounts {
		status := "paused"
		if parsed.Enabled && acct.Enabled {
			status = "connected"
		}
		out = append(out, web.RedactedAccount{
			ID:         "acc-watcher-" + acct.Alias,
			Provider:   "Gmail",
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
		ID:         "acc-telegram-bot",
		Provider:   "Telegram",
		Label:      "Telegram Bot Gateway",
		Identifier: "Bot API channel",
		Status:     status,
		Configured: configured,
		Detail:     detail + " (inbound assistant channel; separate from Telegram Personal Account)",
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
	envKeys := make([]string, 0)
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
