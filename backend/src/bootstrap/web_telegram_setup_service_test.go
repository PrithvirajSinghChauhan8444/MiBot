package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"assistant/src/adapters/web"
)

func TestTelegramSetupInstallCredentialsSessionAndStatus(t *testing.T) {
	cfgDir := t.TempDir()
	wsDir := t.TempDir()
	svc := &webConfigService{configDir: cfgDir, workspaceDir: wsDir}
	svc.telegramLookPath = func(name string) (string, error) { return "/usr/bin/" + name, nil }

	if err := os.WriteFile(filepath.Join(cfgDir, ".env"), []byte("# keep me\nGEMINI_API_KEY=abc\nTELEGRAM_API_ID=1\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(cfgDir, "mcp_servers.json"), []byte(`{"mcpServers":{"other":{"command":"x","enabled":true}}}`), 0600); err != nil {
		t.Fatal(err)
	}

	repoDir := svc.telegramMCPDir()
	if !strings.HasPrefix(repoDir, wsDir) {
		t.Fatalf("repoDir %q must be inside workspace %q", repoDir, wsDir)
	}
	var calls []string
	svc.telegramRun = func(_ context.Context, req telegramCommandRequest) (string, string, error) {
		calls = append(calls, filepath.Base(req.Name)+" "+strings.Join(req.Args, " "))
		if filepath.Base(req.Name) == "git" && len(req.Args) >= 2 && req.Args[0] == "clone" {
			if err := os.MkdirAll(repoDir, 0755); err != nil {
				return "", "", err
			}
			_ = os.WriteFile(filepath.Join(repoDir, "pyproject.toml"), []byte("[project]\nname='telegram-mcp'\n"), 0600)
			_ = os.WriteFile(filepath.Join(repoDir, "main.py"), []byte("print('ok')\n"), 0600)
			return "", "", nil
		}
		if filepath.Base(req.Name) == "uv" && len(req.Args) == 1 && req.Args[0] == "sync" {
			_ = os.MkdirAll(filepath.Join(repoDir, ".venv"), 0755)
			return "", "", nil
		}
		return "", "", nil
	}

	status, err := svc.InstallTelegramMCPServer(context.Background())
	if err != nil {
		t.Fatalf("InstallTelegramMCPServer failed: %v", err)
	}
	if !status.Installed || !status.Synced || status.Ready {
		t.Fatalf("unexpected status after install: %+v", status)
	}
	if len(calls) != 2 || !strings.Contains(calls[0], "clone --depth 1 "+telegramMCPRepoURL+" "+repoDir) || calls[1] != "uv sync" {
		t.Fatalf("unexpected install commands: %v", calls)
	}
	env := readTelegramEnvFile(filepath.Join(cfgDir, ".env"))
	if env["TELEGRAM_MCP_DIR"] != repoDir || env["GEMINI_API_KEY"] != "abc" {
		t.Fatalf("unexpected .env after install: %+v", env)
	}

	if _, err := svc.SaveTelegramCredentials(context.Background(), "not-a-number", "abcd"); !errors.Is(err, web.ErrInvalidConfigValue) {
		t.Fatalf("expected invalid_config error, got %v", err)
	}
	status, err = svc.SaveTelegramCredentials(context.Background(), "1234567", strings.Repeat("a", 32))
	if err != nil {
		t.Fatalf("SaveTelegramCredentials failed: %v", err)
	}
	if !status.CredentialsConfigured || status.SessionConfigured || status.Ready {
		t.Fatalf("unexpected status after credentials: %+v", status)
	}
	env = readTelegramEnvFile(filepath.Join(cfgDir, ".env"))
	if env["TELEGRAM_API_ID"] != "1234567" || env["TELEGRAM_API_HASH"] != strings.Repeat("a", 32) || env["GEMINI_API_KEY"] != "abc" {
		t.Fatalf("unexpected .env after credentials: %+v", env)
	}

	status, err = svc.SaveTelegramSessionString(context.Background(), strings.Repeat("s", 40))
	if err != nil {
		t.Fatalf("SaveTelegramSessionString failed: %v", err)
	}
	if !status.SessionConfigured || !status.McpEnabled || !status.Ready {
		t.Fatalf("unexpected status after session: %+v", status)
	}
	env = readTelegramEnvFile(filepath.Join(cfgDir, ".env"))
	if env["TELEGRAM_SESSION_STRING"] != strings.Repeat("s", 40) {
		t.Fatalf("session string not saved: %+v", env)
	}
	servers, _, err := svc.readMCPServersFile()
	if err != nil {
		t.Fatal(err)
	}
	telegramEntry := servers["telegram"]
	if telegramEntry == nil {
		t.Fatal("telegram MCP entry missing")
	}
	if enabled, _ := telegramEntry["enabled"].(bool); !enabled {
		t.Fatalf("telegram MCP entry not enabled: %+v", telegramEntry)
	}
	if servers["other"] == nil {
		t.Fatal("unrelated MCP server entry was removed")
	}
	if bad := env["TELEGRAM_EXPOSED_TOOLS"]; bad != "" {
		t.Fatalf("TELEGRAM_EXPOSED_TOOLS should stay in mcp_servers env, got .env value %q", bad)
	}
	envMap, _ := telegramEntry["env"].(map[string]interface{})
	if envMap["TELEGRAM_EXPOSED_TOOLS"] != "read-only+save_draft" {
		t.Fatalf("unexpected telegram env map: %+v", envMap)
	}
}

func TestTelegramInstallJobReportsProgressAndLogs(t *testing.T) {
	cfgDir := t.TempDir()
	wsDir := t.TempDir()
	svc := &webConfigService{configDir: cfgDir, workspaceDir: wsDir}
	svc.telegramLookPath = func(name string) (string, error) { return "/usr/bin/" + name, nil }
	repoDir := svc.telegramMCPDir()
	svc.telegramRun = func(_ context.Context, req telegramCommandRequest) (string, string, error) {
		if filepath.Base(req.Name) == "git" && len(req.Args) >= 2 && req.Args[0] == "clone" {
			_ = os.MkdirAll(repoDir, 0755)
			_ = os.WriteFile(filepath.Join(repoDir, "pyproject.toml"), []byte("[project]\n"), 0600)
			_ = os.WriteFile(filepath.Join(repoDir, "main.py"), []byte("print('ok')\n"), 0600)
			if req.OnOutput != nil {
				req.OnOutput("stderr", "Cloning into workspace...")
			}
			return "", "Cloning into workspace...", nil
		}
		if filepath.Base(req.Name) == "uv" && len(req.Args) == 1 && req.Args[0] == "sync" {
			_ = os.MkdirAll(filepath.Join(repoDir, ".venv"), 0755)
			if req.OnOutput != nil {
				req.OnOutput("stdout", "Resolved 42 packages")
			}
			return "Resolved 42 packages", "", nil
		}
		return "", "", nil
	}

	job, err := svc.StartTelegramInstall(context.Background())
	if err != nil {
		t.Fatalf("StartTelegramInstall failed: %v", err)
	}
	if !job.Running || job.ID == "" {
		t.Fatalf("unexpected initial job: %+v", job)
	}
	deadline := time.Now().Add(2 * time.Second)
	var final *web.TelegramInstallJob
	for time.Now().Before(deadline) {
		final, err = svc.GetTelegramInstallJob(context.Background())
		if err != nil {
			t.Fatalf("GetTelegramInstallJob failed: %v", err)
		}
		if !final.Running {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if final == nil || final.Running || final.Phase != "done" || final.Progress != 100 {
		t.Fatalf("unexpected final job: %+v", final)
	}
	joined := strings.Join(final.Logs, "\n")
	if !strings.Contains(joined, "Cloning into workspace...") || !strings.Contains(joined, "Resolved 42 packages") {
		t.Fatalf("job logs missing command output: %s", joined)
	}
	status, err := svc.GetTelegramSetupStatus(context.Background())
	if err != nil || !status.Installed || !status.Synced {
		t.Fatalf("status should reflect install completion: %+v err=%v", status, err)
	}
}

func TestTelegramInstallCanBeCancelled(t *testing.T) {
	cfgDir := t.TempDir()
	wsDir := t.TempDir()
	svc := &webConfigService{configDir: cfgDir, workspaceDir: wsDir}
	svc.telegramLookPath = func(name string) (string, error) { return "/usr/bin/" + name, nil }
	started := make(chan struct{})
	svc.telegramRun = func(ctx context.Context, req telegramCommandRequest) (string, string, error) {
		if filepath.Base(req.Name) == "git" {
			close(started)
			<-ctx.Done()
			return "", "", ctx.Err()
		}
		return "", "", nil
	}
	if _, err := svc.StartTelegramInstall(context.Background()); err != nil {
		t.Fatalf("StartTelegramInstall failed: %v", err)
	}
	select {
	case <-started:
	case <-time.After(2 * time.Second):
		t.Fatal("install command did not start")
	}
	cancelled, err := svc.CancelTelegramInstall(context.Background())
	if err != nil {
		t.Fatalf("CancelTelegramInstall failed: %v", err)
	}
	if cancelled.Phase != "cancelling" && cancelled.Phase != "cancelled" {
		t.Fatalf("unexpected cancel snapshot: %+v", cancelled)
	}
	deadline := time.Now().Add(2 * time.Second)
	var final *web.TelegramInstallJob
	for time.Now().Before(deadline) {
		final, err = svc.GetTelegramInstallJob(context.Background())
		if err != nil {
			t.Fatalf("GetTelegramInstallJob failed: %v", err)
		}
		if !final.Running {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if final == nil || final.Running || final.Phase != "cancelled" || final.Error != "" {
		t.Fatalf("unexpected cancelled job: %+v", final)
	}
	if !strings.Contains(strings.Join(final.Logs, "\n"), "Installation cancelled") {
		t.Fatalf("cancelled job logs missing cancellation message: %v", final.Logs)
	}
	status, err := svc.GetTelegramSetupStatus(context.Background())
	if err != nil || status.Installed || status.Synced {
		t.Fatalf("cancelled install must not appear installed: %+v err=%v", status, err)
	}
}

func TestTelegramCredentialAutomationSavesCredentials(t *testing.T) {
	cfgDir := t.TempDir()
	wsDir := t.TempDir()
	svc := &webConfigService{configDir: cfgDir, workspaceDir: wsDir}
	svc.telegramLookPath = func(name string) (string, error) { return "/usr/bin/" + name, nil }
	svc.telegramPython = "/bin/sh"
	svc.telegramRun = func(_ context.Context, req telegramCommandRequest) (string, string, error) {
		resultPath := ""
		for i, arg := range req.Args {
			if arg == "--result-path" && i+1 < len(req.Args) {
				resultPath = req.Args[i+1]
			}
		}
		if req.OnOutput != nil {
			req.OnOutput("stdout", `{"type":"phase","phase":"waiting_login","progress":25,"message":"Log in in the browser"}`)
			req.OnOutput("stdout", `{"type":"log","message":"Browser opened"}`)
		}
		if resultPath == "" {
			t.Fatal("result path argv missing")
		}
		if err := os.WriteFile(resultPath, []byte(`{"api_id":"1234567","api_hash":"`+strings.Repeat("d", 32)+`"}`), 0600); err != nil {
			return "", "", err
		}
		return "", "", nil
	}

	job, err := svc.StartTelegramCredentialAutomation(context.Background())
	if err != nil {
		t.Fatalf("StartTelegramCredentialAutomation failed: %v", err)
	}
	if !job.Running || job.ID == "" {
		t.Fatalf("unexpected credential job start: %+v", job)
	}
	deadline := time.Now().Add(2 * time.Second)
	var final *web.TelegramInstallJob
	for time.Now().Before(deadline) {
		final, err = svc.GetTelegramCredentialAutomation(context.Background())
		if err != nil {
			t.Fatalf("GetTelegramCredentialAutomation failed: %v", err)
		}
		if !final.Running {
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if final == nil || final.Running || final.Phase != "done" || final.Progress != 100 {
		t.Fatalf("unexpected credential job final state: %+v", final)
	}
	status, err := svc.GetTelegramSetupStatus(context.Background())
	if err != nil || !status.CredentialsConfigured {
		t.Fatalf("credentials should be saved after automation: %+v err=%v", status, err)
	}
	env := readTelegramEnvFile(filepath.Join(cfgDir, ".env"))
	if env["TELEGRAM_API_ID"] != "1234567" || env["TELEGRAM_API_HASH"] != strings.Repeat("d", 32) {
		t.Fatalf("automation credentials not written to .env: %+v", env)
	}
	if !strings.Contains(strings.Join(final.Logs, "\n"), "Browser opened") {
		t.Fatalf("automation logs missing browser message: %v", final.Logs)
	}
}

func TestTelegramPermissionsUpdate(t *testing.T) {
	cfgDir := t.TempDir()
	wsDir := t.TempDir()
	svc := &webConfigService{configDir: cfgDir, workspaceDir: wsDir}
	if err := os.WriteFile(filepath.Join(cfgDir, "mcp_servers.json"), []byte(`{"mcpServers":{"telegram":{"command":"uv","enabled":true,"env":{"TELEGRAM_EXPOSED_TOOLS":"read-only+save_draft","TELEGRAM_ALLOWED_CHAT_IDS":"123"}},"other":{"command":"x","enabled":false}}}`), 0600); err != nil {
		t.Fatal(err)
	}
	status, err := svc.UpdateTelegramPermissions(context.Background(), true, true)
	if err != nil {
		t.Fatalf("UpdateTelegramPermissions enable failed: %v", err)
	}
	if !status.CanSend || !status.CanMarkRead {
		t.Fatalf("expected permissions enabled in status: %+v", status)
	}
	servers, _, err := svc.readMCPServersFile()
	if err != nil {
		t.Fatal(err)
	}
	envMap, _ := servers["telegram"]["env"].(map[string]interface{})
	expected := "read-only+save_draft,send_message,reply_to_message,mark_as_read,mark_messages_read"
	if envMap["TELEGRAM_EXPOSED_TOOLS"] != expected {
		t.Fatalf("unexpected exposed tools: %v", envMap["TELEGRAM_EXPOSED_TOOLS"])
	}
	if envMap["TELEGRAM_ALLOWED_CHAT_IDS"] != "123" {
		t.Fatalf("unrelated telegram env key was lost: %+v", envMap)
	}
	if servers["other"] == nil {
		t.Fatal("unrelated MCP server entry was lost")
	}

	status, err = svc.UpdateTelegramPermissions(context.Background(), false, false)
	if err != nil {
		t.Fatalf("UpdateTelegramPermissions disable failed: %v", err)
	}
	if status.CanSend || status.CanMarkRead {
		t.Fatalf("expected permissions disabled in status: %+v", status)
	}
	servers, _, err = svc.readMCPServersFile()
	if err != nil {
		t.Fatal(err)
	}
	envMap, _ = servers["telegram"]["env"].(map[string]interface{})
	if envMap["TELEGRAM_EXPOSED_TOOLS"] != "read-only+save_draft" {
		t.Fatalf("unexpected disabled exposed tools: %v", envMap["TELEGRAM_EXPOSED_TOOLS"])
	}
}

func TestTelegramSetupLoginFlowWithTwoFactor(t *testing.T) {
	cfgDir := t.TempDir()
	wsDir := t.TempDir()
	svc := &webConfigService{configDir: cfgDir, workspaceDir: wsDir}
	svc.telegramLookPath = func(name string) (string, error) { return "/usr/bin/" + name, nil }

	repoDir := svc.telegramMCPDir()
	_ = os.MkdirAll(filepath.Join(repoDir, ".venv"), 0755)
	_ = os.WriteFile(filepath.Join(repoDir, "main.py"), []byte("print('ok')\n"), 0600)
	_ = os.WriteFile(filepath.Join(repoDir, "pyproject.toml"), []byte("[project]\n"), 0600)
	if _, err := svc.SaveTelegramCredentials(context.Background(), "1234567", strings.Repeat("b", 32)); err != nil {
		t.Fatalf("SaveTelegramCredentials failed: %v", err)
	}

	var actions []string
	var driverPayloads []map[string]any
	svc.telegramRun = func(_ context.Context, req telegramCommandRequest) (string, string, error) {
		if filepath.Base(req.Name) != "uv" {
			t.Fatalf("unexpected command %s %v", req.Name, req.Args)
		}
		if !strings.Contains(strings.Join(req.Args, " "), "run python") {
			t.Fatalf("unexpected driver args: %v", req.Args)
		}
		env := strings.Join(req.Env, "\n")
		if !strings.Contains(env, "TELEGRAM_API_ID=1234567") || !strings.Contains(env, "TELEGRAM_API_HASH="+strings.Repeat("b", 32)) {
			t.Fatalf("driver env missing credentials override")
		}
		var payload map[string]any
		if err := json.Unmarshal([]byte(req.Stdin), &payload); err != nil {
			t.Fatalf("invalid driver stdin payload: %v", err)
		}
		action, _ := payload["action"].(string)
		actions = append(actions, action)
		driverPayloads = append(driverPayloads, payload)
		switch action {
		case "send-code":
			return `{"ok":true,"phone_code_hash":"hash-1","session":"intermediate-session","hint":"Telegram sent the login code inside the Telegram app."}`, "", nil
		case "sign-in":
			return `{"ok":false,"needs_password":true,"session":"intermediate-session"}`, "", nil
		case "sign-in-password":
			if payload["password"] == "wrong" {
				return `{"ok":false,"needs_password":true,"error":"password_invalid"}`, "", nil
			}
			return `{"ok":true,"session_string":"FINAL_SESSION_STRING_0123456789"}`, "", nil
		default:
			return `{"ok":false,"error":"unexpected"}`, "", nil
		}
	}

	start, err := svc.StartTelegramLogin(context.Background(), "+91 99999 00000")
	if err != nil {
		t.Fatalf("StartTelegramLogin failed: %v", err)
	}
	if start.LoginID == "" || start.Hint == "" {
		t.Fatalf("unexpected start response: %+v", start)
	}
	if _, err := os.Stat(filepath.Join(filepath.Dir(repoDir), ".telegram_login_driver.py")); err != nil {
		t.Fatalf("login driver script not written: %v", err)
	}

	verify, err := svc.VerifyTelegramLogin(context.Background(), start.LoginID, "12345", "")
	if err != nil {
		t.Fatalf("VerifyTelegramLogin code step failed: %v", err)
	}
	if !verify.NeedsPassword || verify.Status != nil {
		t.Fatalf("expected 2FA challenge, got %+v", verify)
	}

	verify, err = svc.VerifyTelegramLogin(context.Background(), start.LoginID, "", "wrong")
	if err != nil {
		t.Fatalf("VerifyTelegramLogin wrong password returned error: %v", err)
	}
	if !verify.NeedsPassword || verify.Status != nil || verify.Message == "" {
		t.Fatalf("expected password retry response, got %+v", verify)
	}

	verify, err = svc.VerifyTelegramLogin(context.Background(), start.LoginID, "", "correct-horse")
	if err != nil {
		t.Fatalf("VerifyTelegramLogin password step failed: %v", err)
	}
	if verify.Status == nil || !verify.Status.Ready || !verify.Status.McpEnabled {
		t.Fatalf("expected ready status, got %+v", verify)
	}
	env := readTelegramEnvFile(filepath.Join(cfgDir, ".env"))
	if env["TELEGRAM_SESSION_STRING"] != "FINAL_SESSION_STRING_0123456789" {
		t.Fatalf("final session not saved: %+v", env)
	}
	if strings.Join(actions, ",") != "send-code,sign-in,sign-in-password,sign-in-password" {
		t.Fatalf("unexpected driver actions: %v", actions)
	}
	if driverPayloads[1]["code"] != "12345" || driverPayloads[1]["phone_code_hash"] != "hash-1" {
		t.Fatalf("unexpected sign-in payload: %+v", driverPayloads[1])
	}
	if _, err := svc.VerifyTelegramLogin(context.Background(), start.LoginID, "12345", ""); !errors.Is(err, web.ErrTelegramLoginExpired) {
		t.Fatalf("expected expired login error after success, got %v", err)
	}
}

func TestTelegramSetupLoginFailures(t *testing.T) {
	cfgDir := t.TempDir()
	wsDir := t.TempDir()
	svc := &webConfigService{configDir: cfgDir, workspaceDir: wsDir}
	svc.telegramLookPath = func(name string) (string, error) { return "/usr/bin/" + name, nil }
	repoDir := svc.telegramMCPDir()
	_ = os.MkdirAll(filepath.Join(repoDir, ".venv"), 0755)
	_ = os.WriteFile(filepath.Join(repoDir, "main.py"), []byte("x"), 0600)
	if _, err := svc.StartTelegramLogin(context.Background(), "+1"); !errors.Is(err, web.ErrInvalidConfigValue) {
		t.Fatalf("expected invalid config before credentials saved, got %v", err)
	}
	if _, err := svc.SaveTelegramCredentials(context.Background(), "123", strings.Repeat("c", 32)); err != nil {
		t.Fatal(err)
	}
	svc.telegramRun = func(_ context.Context, req telegramCommandRequest) (string, string, error) {
		return `{"ok":false,"error":"phone_invalid"}`, "", nil
	}
	if _, err := svc.StartTelegramLogin(context.Background(), "+91 99999 00000"); !errors.Is(err, web.ErrTelegramLoginFailed) {
		t.Fatalf("expected login failed error, got %v", err)
	}
	if _, err := svc.StartTelegramLogin(context.Background(), "not-a-phone"); !errors.Is(err, web.ErrInvalidConfigValue) {
		t.Fatalf("expected invalid phone error, got %v", err)
	}
}

func TestTelegramSetupPrerequisitesStatus(t *testing.T) {
	cfgDir := t.TempDir()
	wsDir := t.TempDir()
	svc := &webConfigService{configDir: cfgDir, workspaceDir: wsDir}
	svc.telegramLookPath = func(name string) (string, error) {
		if name == "uv" {
			return "", errors.New("not found")
		}
		return "/usr/bin/" + name, nil
	}
	status, err := svc.GetTelegramSetupStatus(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if !status.GitAvailable || status.UvAvailable {
		t.Fatalf("unexpected prerequisite status: %+v", status)
	}
	if _, err := svc.InstallTelegramMCPServer(context.Background()); !errors.Is(err, web.ErrInvalidConfigValue) {
		t.Fatalf("expected install to reject missing uv, got %v", err)
	}
}
