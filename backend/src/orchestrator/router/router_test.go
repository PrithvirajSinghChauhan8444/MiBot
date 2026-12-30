package router

import (
	"os"
	"path/filepath"
	"testing"

	"assistant/src/gateway"
)

func writeRouterConfig(t *testing.T, body string) (string, string) {
	t.Helper()
	root := t.TempDir()
	configPath := filepath.Join(root, "agents.json")
	if err := os.WriteFile(configPath, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	agentsDir := filepath.Join(root, "agents")
	if err := os.MkdirAll(agentsDir, 0o755); err != nil {
		t.Fatal(err)
	}
	return configPath, agentsDir
}

func TestResolveIsCaseInsensitiveAndFollowsRenames(t *testing.T) {
	configPath, agentsDir := writeRouterConfig(t, `{
	  "research": {"enabled": true, "name": "Scout"}
	}`)
	router := NewTaskRouterWithConfig(configPath, agentsDir)
	if err := router.LoadError(); err != nil {
		t.Fatal(err)
	}

	for _, target := range []string{"Scout", "SCOUT", "scout", "research"} {
		decision := router.Resolve(gateway.InboundTurnRequest{TargetAgent: target, Prompt: "find docs"})
		if decision.Type != RouteFastPath || decision.TargetAgent != "research" {
			t.Fatalf("Resolve(%q) = %+v; want FAST_PATH research", target, decision)
		}
	}

	unknown := router.Resolve(gateway.InboundTurnRequest{TargetAgent: "nobody", Prompt: "x"})
	if unknown.Type != RouteManager || unknown.TargetAgent != "manager" {
		t.Fatalf("unknown target = %+v; want manager", unknown)
	}
}

func TestResolveComputerUseAliases(t *testing.T) {
	configPath, agentsDir := writeRouterConfig(t, `{
	  "computer_use": {"enabled": true}
	}`)
	router := NewTaskRouterWithConfig(configPath, agentsDir)
	if err := router.LoadError(); err != nil {
		t.Fatal(err)
	}

	for _, target := range []string{"computer_use", "computer", "computer-use", "screen", "desktop", "cua", "agent-desktop", "agent_desktop"} {
		decision := router.Resolve(gateway.InboundTurnRequest{TargetAgent: target, Prompt: "click the button"})
		if decision.Type != RouteFastPath || decision.TargetAgent != "computer_use" {
			t.Fatalf("Resolve(%q) = %+v; want FAST_PATH computer_use", target, decision)
		}
	}
}

func TestResolveTelegramAliases(t *testing.T) {
	configPath, agentsDir := writeRouterConfig(t, `{
	  "telegram_personal": {"enabled": true}
	}`)
	router := NewTaskRouterWithConfig(configPath, agentsDir)
	if err := router.LoadError(); err != nil {
		t.Fatal(err)
	}

	for _, target := range []string{"telegram_personal", "telegram-personal", "telegram_account", "telegram", "tg", "telegram-mcp", "telegram_mcp", "chats", "messenger", "chatty"} {
		decision := router.Resolve(gateway.InboundTurnRequest{TargetAgent: target, Prompt: "summarize unread chats"})
		if decision.Type != RouteFastPath || decision.TargetAgent != "telegram_personal" {
			t.Fatalf("Resolve(%q) = %+v; want FAST_PATH telegram", target, decision)
		}
	}
}

func TestResolveFallsBackWhenRegistryHasConflicts(t *testing.T) {
	configPath, agentsDir := writeRouterConfig(t, `{
	  "research": {"enabled": true, "name": "Scout"},
	  "browser": {"enabled": true, "name": "scout"}
	}`)
	router := NewTaskRouterWithConfig(configPath, agentsDir)
	if router.LoadError() == nil {
		t.Fatal("expected registry conflict to surface as LoadError")
	}
	decision := router.Resolve(gateway.InboundTurnRequest{TargetAgent: "system", Prompt: "ls"})
	if decision.Type != RouteFastPath || decision.TargetAgent != "system" {
		t.Fatalf("fallback routing failed: %+v", decision)
	}
}
