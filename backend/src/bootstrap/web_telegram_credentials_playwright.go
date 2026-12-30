package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"assistant/src/adapters/web"
)

const (
	telegramCredentialJobTTL = 15 * time.Minute
	telegramCredentialTag    = "telegram-credentials"
)

func (s *webConfigService) StartTelegramCredentialAutomation(_ context.Context) (*web.TelegramInstallJob, error) {
	if strings.TrimSpace(s.workspaceDir) == "" {
		return nil, fmt.Errorf("%w: workspace directory is not configured", web.ErrInvalidConfigValue)
	}
	pythonPath, err := s.resolveTelegramAutomationPython()
	if err != nil {
		return nil, fmt.Errorf("%w: %v", web.ErrInvalidConfigValue, err)
	}

	scriptPath := filepath.Join(s.workspaceDir, "integrations", ".telegram_playwright_setup.py")
	if err := os.MkdirAll(filepath.Dir(scriptPath), 0755); err != nil {
		return nil, fmt.Errorf("failed to prepare Playwright setup directory: %w", err)
	}
	if err := os.WriteFile(scriptPath, []byte(telegramPlaywrightSetupScript), 0600); err != nil {
		return nil, fmt.Errorf("failed to write Playwright setup script: %w", err)
	}

	profileDir := filepath.Join(s.workspaceDir, "integrations", ".telegram_playwright_profile")
	resultPath := filepath.Join(s.workspaceDir, "integrations", ".telegram_playwright_credentials.json")
	_ = os.Remove(resultPath)

	s.telegramCredJobMu.Lock()
	if s.telegramCredJob != nil && s.telegramCredJob.Running {
		snapshot := cloneTelegramInstallJob(s.telegramCredJob)
		s.telegramCredJobMu.Unlock()
		return snapshot, nil
	}
	id, err := randomLoginID()
	if err != nil {
		s.telegramCredJobMu.Unlock()
		return nil, err
	}
	workCtx, cancel := context.WithTimeout(context.Background(), telegramCredentialJobTTL)
	s.telegramCredJob = &web.TelegramInstallJob{
		ID:        id,
		Running:   true,
		Phase:     "starting",
		Progress:  5,
		Message:   "Preparing Playwright browser automation…",
		Logs:      []string{"Starting Playwright credential setup"},
		StartedAt: time.Now().Format(time.RFC3339),
	}
	s.telegramCredCancel = cancel
	snapshot := cloneTelegramInstallJob(s.telegramCredJob)
	s.telegramCredJobMu.Unlock()

	s.telegramLogf("credential automation job %s started", id)
	go func() {
		defer cancel()
		defer os.Remove(resultPath)
		s.runTelegramCredentialAutomation(workCtx, id, pythonPath, scriptPath, profileDir, resultPath)
	}()
	return snapshot, nil
}

func (s *webConfigService) runTelegramCredentialAutomation(
	workCtx context.Context,
	jobID string,
	pythonPath string,
	scriptPath string,
	profileDir string,
	resultPath string,
) {
	browserPath := resolveTelegramAutomationBrowser()
	args := []string{
		scriptPath,
		"--url", "https://my.telegram.org/apps",
		"--profile-dir", profileDir,
		"--result-path", resultPath,
		"--title", "Me2 Assistant",
		"--short-name", "me2assistant",
		"--description", "Personal assistant for reading Telegram chats and saving reply drafts.",
	}
	if browserPath != "" {
		args = append(args, "--browser-path", browserPath)
	}
	_, stderr, runErr := s.runTelegramCommand(workCtx, telegramCommandRequest{
		Name:     pythonPath,
		Args:     args,
		Timeout:  telegramCredentialJobTTL,
		OnOutput: func(_ string, line string) { s.handleTelegramCredentialOutput(line) },
	})

	var resultErr error
	if runErr == nil {
		resultErr = s.finishTelegramCredentialAutomation(resultPath)
	} else {
		resultErr = runErr
	}

	s.telegramCredJobMu.Lock()
	defer s.telegramCredJobMu.Unlock()
	if s.telegramCredJob == nil {
		return
	}
	s.telegramCredCancel = nil
	s.telegramCredJob.Running = false
	s.telegramCredJob.FinishedAt = time.Now().Format(time.RFC3339)
	switch {
	case workCtx.Err() == context.Canceled:
		s.telegramCredJob.Phase = "cancelled"
		s.telegramCredJob.Message = "Browser setup cancelled"
		s.telegramCredJob.Error = ""
		s.appendTelegramCredentialLogLocked("Browser setup cancelled")
		s.telegramLogf("credential automation job %s cancelled", jobID)
	case resultErr != nil:
		s.telegramCredJob.Phase = "error"
		s.telegramCredJob.Message = "Could not get API credentials automatically"
		s.telegramCredJob.Error = resultErr.Error()
		detail := strings.TrimSpace(stderr)
		if len(detail) > 300 {
			detail = detail[len(detail)-300:]
		}
		if detail != "" && !strings.Contains(s.telegramCredJob.Error, detail) {
			s.telegramCredJob.Error += ": " + detail
		}
		s.appendTelegramCredentialLogLocked("Credential automation failed: " + s.telegramCredJob.Error)
		s.telegramLogf("credential automation job %s failed: %v", jobID, resultErr)
	default:
		s.telegramCredJob.Phase = "done"
		s.telegramCredJob.Progress = 100
		s.telegramCredJob.Message = "API credentials saved from browser"
		s.appendTelegramCredentialLogLocked("API credentials saved")
		s.telegramLogf("credential automation job %s complete", jobID)
	}
}

func (s *webConfigService) finishTelegramCredentialAutomation(resultPath string) error {
	data, err := os.ReadFile(resultPath)
	if err != nil {
		return fmt.Errorf("Telegram credentials were not captured: %w", err)
	}
	var payload struct {
		APIID   string `json:"api_id"`
		APIHash string `json:"api_hash"`
	}
	if err := json.Unmarshal(data, &payload); err != nil {
		return fmt.Errorf("Telegram credentials result was invalid: %w", err)
	}
	s.updateTelegramCredentialJob("saving", 95, "Saving API credentials…")
	if _, err := s.SaveTelegramCredentials(context.Background(), payload.APIID, payload.APIHash); err != nil {
		return err
	}
	return nil
}

func (s *webConfigService) handleTelegramCredentialOutput(line string) {
	var event struct {
		Type     string `json:"type"`
		Phase    string `json:"phase"`
		Message  string `json:"message"`
		Progress int    `json:"progress"`
	}
	if err := json.Unmarshal([]byte(strings.TrimSpace(line)), &event); err == nil && event.Type != "" {
		switch event.Type {
		case "phase":
			s.updateTelegramCredentialJob(event.Phase, event.Progress, event.Message)
		case "log":
			if event.Message != "" {
				s.telegramLogf("%s", event.Message)
				s.appendTelegramCredentialLog(event.Message)
			}
		default:
			s.telegramLogf("%s", event.Message)
			s.appendTelegramCredentialLog(event.Message)
		}
		return
	}
	clean := strings.TrimSpace(line)
	if clean == "" {
		return
	}
	s.telegramLogf("%s", clean)
	s.appendTelegramCredentialLog(clean)
}

func (s *webConfigService) updateTelegramCredentialJob(phase string, progress int, message string) {
	s.telegramLogf("[%s] %d%% %s", phase, progress, message)
	s.telegramCredJobMu.Lock()
	defer s.telegramCredJobMu.Unlock()
	if s.telegramCredJob == nil {
		return
	}
	s.telegramCredJob.Phase = phase
	s.telegramCredJob.Progress = progress
	s.telegramCredJob.Message = message
	if strings.TrimSpace(message) != "" {
		s.appendTelegramCredentialLogLocked(message)
	}
}

func (s *webConfigService) appendTelegramCredentialLog(line string) {
	clean := strings.TrimSpace(line)
	if clean == "" {
		return
	}
	s.telegramCredJobMu.Lock()
	defer s.telegramCredJobMu.Unlock()
	s.appendTelegramCredentialLogLocked(clean)
}

func (s *webConfigService) appendTelegramCredentialLogLocked(line string) {
	if s.telegramCredJob == nil {
		return
	}
	s.telegramCredJob.Logs = append(s.telegramCredJob.Logs, line)
	if len(s.telegramCredJob.Logs) > 300 {
		s.telegramCredJob.Logs = s.telegramCredJob.Logs[len(s.telegramCredJob.Logs)-300:]
	}
}

func (s *webConfigService) GetTelegramCredentialAutomation(_ context.Context) (*web.TelegramInstallJob, error) {
	s.telegramCredJobMu.Lock()
	defer s.telegramCredJobMu.Unlock()
	return cloneTelegramInstallJob(s.telegramCredJob), nil
}

func (s *webConfigService) CancelTelegramCredentialAutomation(_ context.Context) (*web.TelegramInstallJob, error) {
	s.telegramCredJobMu.Lock()
	job := cloneTelegramInstallJob(s.telegramCredJob)
	if s.telegramCredJob == nil || !s.telegramCredJob.Running {
		s.telegramCredJobMu.Unlock()
		return job, nil
	}
	s.telegramCredJob.Phase = "cancelling"
	s.telegramCredJob.Message = "Cancelling browser setup…"
	s.appendTelegramCredentialLogLocked("Cancellation requested")
	cancel := s.telegramCredCancel
	job = cloneTelegramInstallJob(s.telegramCredJob)
	s.telegramCredJobMu.Unlock()

	s.telegramLogf("cancellation requested for credential automation job %s", job.ID)
	if cancel != nil {
		cancel()
	}
	return job, nil
}

func (s *webConfigService) resolveTelegramAutomationPython() (string, error) {
	candidates := []string{
		strings.TrimSpace(s.telegramPython),
		strings.TrimSpace(os.Getenv("AI_ASSISTANT_PYTHON")),
		filepath.Join(filepath.Dir(s.configDir), ".venv", "bin", "python"),
		filepath.Join(filepath.Dir(s.configDir), ".venv", "Scripts", "python.exe"),
		".venv/bin/python",
		"../.venv/bin/python",
		"../../.venv/bin/python",
	}
	for _, candidate := range candidates {
		if candidate == "" {
			continue
		}
		if telegramExecutableExists(candidate) {
			return candidate, nil
		}
	}
	if pythonPath, err := exec.LookPath("python3"); err == nil {
		return pythonPath, nil
	}
	return "", fmt.Errorf("Python environment with Playwright was not found; use manual credential entry")
}

func telegramExecutableExists(path string) bool {
	info, err := os.Stat(path)
	if err != nil || info.IsDir() {
		return false
	}
	if runtime.GOOS == "windows" {
		return true
	}
	return info.Mode()&0o111 != 0
}

func resolveTelegramAutomationBrowser() string {
	if configured := strings.TrimSpace(os.Getenv("BROWSER_EXECUTABLE_PATH")); configured != "" && telegramExecutableExists(configured) {
		return configured
	}
	names := []string{"chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "brave", "brave-browser"}
	for _, name := range names {
		if path, err := exec.LookPath(name); err == nil && path != "" {
			return path
		}
	}
	candidates := []string{
		"/usr/bin/brave",
		"/usr/bin/brave-browser",
		"/usr/bin/chromium",
		"/usr/bin/chromium-browser",
		"/usr/bin/google-chrome",
		"/usr/bin/google-chrome-stable",
		"/opt/brave.com/brave/brave-browser",
	}
	for _, candidate := range candidates {
		if telegramExecutableExists(candidate) {
			return candidate
		}
	}
	return ""
}
