package bootstrap

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"syscall"
	"time"

	"assistant/src/adapters/web"
)

const (
	telegramMCPRepoURL     = "https://github.com/chigwell/telegram-mcp.git"
	telegramMCPRelativeDir = "integrations/telegram-mcp"
	telegramSetupTimeout   = 5 * time.Minute
)

var (
	telegramAPIIDPattern   = regexp.MustCompile(`^[0-9]{1,12}$`)
	telegramAPIHashPattern = regexp.MustCompile(`^[0-9a-fA-F]{16,64}$`)
	telegramPhonePattern   = regexp.MustCompile(`^\+?[0-9][0-9 ()\-]{5,24}$`)
)

type telegramCommandRequest struct {
	Name     string
	Args     []string
	Dir      string
	Env      []string
	Stdin    string
	Timeout  time.Duration
	OnOutput func(stream, line string)
}

type telegramCommandFunc func(ctx context.Context, req telegramCommandRequest) (stdout, stderr string, err error)

type telegramLineWriter struct {
	mu      sync.Mutex
	pending string
	sink    func(string)
}

func newTelegramLineWriter(sink func(string)) *telegramLineWriter {
	return &telegramLineWriter{sink: sink}
}

func (w *telegramLineWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.pending += string(p)
	for {
		idx := strings.IndexAny(w.pending, "\r\n")
		if idx < 0 {
			break
		}
		line := strings.TrimSpace(w.pending[:idx])
		consume := idx + 1
		if w.pending[idx] == '\r' && consume < len(w.pending) && w.pending[consume] == '\n' {
			consume++
		}
		w.pending = w.pending[consume:]
		if line != "" {
			w.sink(line)
		}
	}
	return len(p), nil
}

func (w *telegramLineWriter) Flush() {
	w.mu.Lock()
	defer w.mu.Unlock()
	if line := strings.TrimSpace(w.pending); line != "" {
		w.sink(line)
	}
	w.pending = ""
}

func defaultTelegramCommandRunner(ctx context.Context, req telegramCommandRequest) (string, string, error) {
	timeout := req.Timeout
	if timeout <= 0 {
		timeout = telegramSetupTimeout
	}
	runCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	cmd := exec.CommandContext(runCtx, req.Name, req.Args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error {
		if cmd.Process == nil {
			return nil
		}
		return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL)
	}
	cmd.WaitDelay = 2 * time.Second
	if req.Dir != "" {
		cmd.Dir = req.Dir
	}
	if len(req.Env) > 0 {
		cmd.Env = req.Env
	} else {
		cmd.Env = os.Environ()
	}
	if req.Stdin != "" {
		cmd.Stdin = strings.NewReader(req.Stdin)
	}
	var stdout, stderr strings.Builder
	if req.OnOutput != nil {
		stdoutLines := newTelegramLineWriter(func(line string) { req.OnOutput("stdout", line) })
		stderrLines := newTelegramLineWriter(func(line string) { req.OnOutput("stderr", line) })
		cmd.Stdout = io.MultiWriter(&stdout, stdoutLines)
		cmd.Stderr = io.MultiWriter(&stderr, stderrLines)
		err := cmd.Run()
		stdoutLines.Flush()
		stderrLines.Flush()
		return stdout.String(), stderr.String(), err
	}
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	return stdout.String(), stderr.String(), err
}

func (s *webConfigService) telegramLogf(format string, args ...any) {
	message := fmt.Sprintf(format, args...)
	fmt.Fprintf(os.Stderr, "[TelegramSetup] %s %s\n", time.Now().Format("15:04:05"), message)
}

func (s *webConfigService) updateTelegramJob(phase string, progress int, message string) {
	s.telegramLogf("[%s] %d%% %s", phase, progress, message)
	s.telegramJobMu.Lock()
	defer s.telegramJobMu.Unlock()
	if s.telegramJob == nil {
		return
	}
	s.telegramJob.Phase = phase
	s.telegramJob.Progress = progress
	s.telegramJob.Message = message
	s.appendTelegramJobLogLocked(message)
}

func (s *webConfigService) appendTelegramJobLog(line string) {
	clean := strings.TrimSpace(line)
	if clean == "" {
		return
	}
	s.telegramJobMu.Lock()
	defer s.telegramJobMu.Unlock()
	s.appendTelegramJobLogLocked(clean)
}

func (s *webConfigService) appendTelegramJobLogLocked(line string) {
	if s.telegramJob == nil {
		return
	}
	s.telegramJob.Logs = append(s.telegramJob.Logs, line)
	if len(s.telegramJob.Logs) > 300 {
		s.telegramJob.Logs = s.telegramJob.Logs[len(s.telegramJob.Logs)-300:]
	}
}

func cloneTelegramInstallJob(job *web.TelegramInstallJob) *web.TelegramInstallJob {
	if job == nil {
		return &web.TelegramInstallJob{Phase: "idle", Logs: []string{}}
	}
	snapshot := *job
	snapshot.Logs = append([]string(nil), job.Logs...)
	if snapshot.Logs == nil {
		snapshot.Logs = []string{}
	}
	return &snapshot
}

func (s *webConfigService) runTelegramCommand(ctx context.Context, req telegramCommandRequest) (string, string, error) {
	runner := s.telegramRun
	if runner == nil {
		runner = defaultTelegramCommandRunner
	}
	return runner(ctx, req)
}

func (s *webConfigService) findTelegramBinary(name string) (string, error) {
	lookup := s.telegramLookPath
	if lookup == nil {
		lookup = defaultTelegramLookPath
	}
	return lookup(name)
}

func defaultTelegramLookPath(name string) (string, error) {
	if path, err := exec.LookPath(name); err == nil {
		return path, nil
	}
	home, _ := os.UserHomeDir()
	candidates := map[string][]string{
		"git": {
			"/usr/bin/git",
			"/usr/local/bin/git",
			"/bin/git",
			"/opt/homebrew/bin/git",
		},
		"uv": {
			filepath.Join(home, ".local/bin/uv"),
			filepath.Join(home, ".cargo/bin/uv"),
			"/usr/bin/uv",
			"/usr/local/bin/uv",
			"/opt/homebrew/bin/uv",
		},
	}
	for _, candidate := range candidates[name] {
		if info, err := os.Stat(candidate); err == nil && !info.IsDir() {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("%s not found on PATH", name)
}

func (s *webConfigService) telegramToolsRegistered() bool {
	if s.mcpHub != nil {
		for _, tool := range s.mcpHub.Tools() {
			if tool.Metadata().Name == "telegram__list_accounts" {
				return true
			}
		}
		return false
	}
	if s.toolRegistry != nil {
		_, ok := s.toolRegistry.GetTool("telegram__list_accounts")
		return ok
	}
	return true
}

func (s *webConfigService) telegramMCPDir() string {
	return filepath.Join(s.workspaceDir, telegramMCPRelativeDir)
}

func (s *webConfigService) GetTelegramSetupStatus(_ context.Context) (*web.TelegramSetupStatus, error) {
	repoDir := s.telegramMCPDir()
	envVals := s.effectiveTelegramEnv()
	installed := telegramFileExists(filepath.Join(repoDir, "pyproject.toml")) &&
		telegramFileExists(filepath.Join(repoDir, "main.py"))
	synced := installed && telegramDirExists(filepath.Join(repoDir, ".venv"))
	credentials := envVals["TELEGRAM_API_ID"] != "" && envVals["TELEGRAM_API_HASH"] != ""
	sessionConfigured := envVals["TELEGRAM_SESSION_STRING"] != ""
	mcpConfigured, mcpEnabled := s.telegramMCPConfigState()
	toolsRegistered := s.telegramToolsRegistered()
	canSend, canMarkRead := parseTelegramExposureFlags(s.telegramExposureValue())
	_, gitErr := s.findTelegramBinary("git")
	_, uvErr := s.findTelegramBinary("uv")
	return &web.TelegramSetupStatus{
		RepoURL:               telegramMCPRepoURL,
		RepoPath:              repoDir,
		Installed:             installed,
		Synced:                synced,
		CredentialsConfigured: credentials,
		SessionConfigured:     sessionConfigured,
		McpConfigured:         mcpConfigured,
		McpEnabled:            mcpEnabled,
		McpToolsRegistered:    toolsRegistered,
		GitAvailable:          gitErr == nil,
		UvAvailable:           uvErr == nil,
		CanSend:               canSend,
		CanMarkRead:           canMarkRead,
		Ready:                 installed && synced && credentials && sessionConfigured && mcpEnabled && toolsRegistered,
	}, nil
}

func (s *webConfigService) UpdateTelegramPermissions(
	ctx context.Context,
	allowSend, allowMarkRead bool,
) (*web.TelegramSetupStatus, error) {
	allowedToolNames := []string{"save_draft"}
	if allowSend {
		allowedToolNames = append(allowedToolNames, "send_message", "reply_to_message")
	}
	if allowMarkRead {
		allowedToolNames = append(allowedToolNames, "mark_as_read", "mark_messages_read")
	}
	exposedTools := "read-only+" + strings.Join(allowedToolNames, ",")

	s.mu.Lock()
	servers, root, err := s.readMCPServersFile()
	if err != nil {
		s.mu.Unlock()
		return nil, err
	}
	entry, ok := servers["telegram"]
	if !ok || entry == nil {
		entry = map[string]interface{}{}
	}
	entry["command"] = "uv"
	entry["args"] = []string{"--directory", "${TELEGRAM_MCP_DIR}", "run", "telegram-mcp"}
	envMap := map[string]interface{}{}
	if existingEnv, ok := entry["env"].(map[string]interface{}); ok {
		for key, value := range existingEnv {
			envMap[key] = value
		}
	}
	oldExposed, _ := envMap["TELEGRAM_EXPOSED_TOOLS"].(string)
	if oldExposed == "" {
		oldExposed = "read-only+save_draft"
	}
	envMap["TELEGRAM_API_ID"] = "${TELEGRAM_API_ID}"
	envMap["TELEGRAM_API_HASH"] = "${TELEGRAM_API_HASH}"
	envMap["TELEGRAM_SESSION_STRING"] = "${TELEGRAM_SESSION_STRING}"
	envMap["TELEGRAM_EXPOSED_TOOLS"] = exposedTools
	entry["env"] = envMap
	if _, exists := entry["enabled"]; !exists {
		entry["enabled"] = false
	}
	servers["telegram"] = entry
	root["mcpServers"] = servers
	if err := writeJSONAtomic(filepath.Join(s.configDir, "mcp_servers.json"), root); err != nil {
		s.mu.Unlock()
		return nil, err
	}
	s.reloadMCPToolsLocked(context.Background())
	s.recordChange(ctx, "mcp_server:telegram", "exposed_tools", oldExposed, exposedTools)
	s.mu.Unlock()

	return s.GetTelegramSetupStatus(ctx)
}

func parseTelegramExposureFlags(raw string) (allowSend bool, allowMarkRead bool) {
	lower := strings.ToLower(strings.TrimSpace(raw))
	if lower == "" {
		lower = "read-only+save_draft"
	}
	base := lower
	allowlist := ""
	if idx := strings.Index(lower, "+"); idx >= 0 {
		base = lower[:idx]
		allowlist = lower[idx+1:]
	}
	if base == "all" {
		return true, true
	}
	allowed := map[string]bool{}
	for _, token := range strings.Split(allowlist, ",") {
		clean := strings.TrimSpace(token)
		if clean != "" {
			allowed[clean] = true
		}
	}
	return allowed["send_message"] || allowed["reply_to_message"],
		allowed["mark_as_read"] || allowed["mark_messages_read"]
}

func (s *webConfigService) telegramExposureValue() string {
	servers, _, err := s.readMCPServersFile()
	if err == nil {
		if entry, ok := servers["telegram"]; ok && entry != nil {
			if envMap, ok := entry["env"].(map[string]interface{}); ok {
				if value, ok := envMap["TELEGRAM_EXPOSED_TOOLS"].(string); ok && strings.TrimSpace(value) != "" {
					return value
				}
			}
		}
	}
	return "read-only+save_draft"
}

func (s *webConfigService) InstallTelegramMCPServer(ctx context.Context) (*web.TelegramSetupStatus, error) {
	s.telegramInstallMu.Lock()
	defer s.telegramInstallMu.Unlock()
	if err := s.installTelegramCore(ctx, nil, nil); err != nil {
		return nil, err
	}
	return s.GetTelegramSetupStatus(ctx)
}

func (s *webConfigService) StartTelegramInstall(_ context.Context) (*web.TelegramInstallJob, error) {
	if strings.TrimSpace(s.workspaceDir) == "" {
		return nil, fmt.Errorf("%w: workspace directory is not configured", web.ErrInvalidConfigValue)
	}
	s.telegramJobMu.Lock()
	if s.telegramJob != nil && s.telegramJob.Running {
		snapshot := cloneTelegramInstallJob(s.telegramJob)
		s.telegramJobMu.Unlock()
		return snapshot, nil
	}
	id, err := randomLoginID()
	if err != nil {
		s.telegramJobMu.Unlock()
		return nil, err
	}
	installCtx, cancel := context.WithTimeout(context.Background(), 15*time.Minute)
	s.telegramJob = &web.TelegramInstallJob{
		ID:        id,
		Running:   true,
		Phase:     "starting",
		Progress:  5,
		Message:   "Preparing Telegram MCP installation…",
		Logs:      []string{"Starting Telegram MCP installation"},
		StartedAt: time.Now().Format(time.RFC3339),
	}
	s.telegramInstallCancel = cancel
	snapshot := cloneTelegramInstallJob(s.telegramJob)
	s.telegramJobMu.Unlock()

	s.telegramLogf("installation job %s started", id)
	go func() {
		defer cancel()
		s.telegramInstallMu.Lock()
		err := s.installTelegramCore(installCtx, s.updateTelegramJob, s.appendTelegramJobLog)
		s.telegramInstallMu.Unlock()

		s.telegramJobMu.Lock()
		defer s.telegramJobMu.Unlock()
		if s.telegramJob == nil {
			return
		}
		s.telegramInstallCancel = nil
		s.telegramJob.Running = false
		s.telegramJob.FinishedAt = time.Now().Format(time.RFC3339)
		switch {
		case installCtx.Err() == context.Canceled:
			s.telegramJob.Phase = "cancelled"
			s.telegramJob.Error = ""
			s.telegramJob.Message = "Installation cancelled"
			s.appendTelegramJobLogLocked("Installation cancelled")
			s.telegramLogf("installation job %s cancelled", id)
		case err != nil:
			s.telegramJob.Phase = "error"
			s.telegramJob.Error = err.Error()
			s.telegramJob.Message = "Installation failed"
			s.appendTelegramJobLogLocked("Installation failed: " + err.Error())
			s.telegramLogf("installation job %s failed: %v", id, err)
		default:
			s.telegramJob.Phase = "done"
			s.telegramJob.Progress = 100
			s.telegramJob.Message = "Server installed and synced"
			s.appendTelegramJobLogLocked("Installation complete")
			s.telegramLogf("installation job %s complete", id)
		}
	}()
	return snapshot, nil
}

func (s *webConfigService) GetTelegramInstallJob(_ context.Context) (*web.TelegramInstallJob, error) {
	s.telegramJobMu.Lock()
	defer s.telegramJobMu.Unlock()
	return cloneTelegramInstallJob(s.telegramJob), nil
}

func (s *webConfigService) CancelTelegramInstall(ctx context.Context) (*web.TelegramInstallJob, error) {
	s.telegramJobMu.Lock()
	job := cloneTelegramInstallJob(s.telegramJob)
	if s.telegramJob == nil || !s.telegramJob.Running {
		s.telegramJobMu.Unlock()
		return job, nil
	}
	s.telegramJob.Phase = "cancelling"
	s.telegramJob.Message = "Cancelling installation…"
	s.appendTelegramJobLogLocked("Cancellation requested")
	cancel := s.telegramInstallCancel
	job = cloneTelegramInstallJob(s.telegramJob)
	s.telegramJobMu.Unlock()

	s.telegramLogf("cancellation requested for installation job %s", job.ID)
	if cancel != nil {
		cancel()
	}
	return job, nil
}

func (s *webConfigService) installTelegramCore(
	ctx context.Context,
	update func(phase string, progress int, message string),
	onLog func(string),
) error {
	emitPhase := func(phase string, progress int, message string) {
		if update != nil {
			update(phase, progress, message)
			return
		}
		s.telegramLogf("[%s] %d%% %s", phase, progress, message)
	}
	emitPhase("starting", 5, "Preparing Telegram MCP installation…")
	if strings.TrimSpace(s.workspaceDir) == "" {
		return fmt.Errorf("%w: workspace directory is not configured", web.ErrInvalidConfigValue)
	}
	for _, binary := range []string{"git", "uv"} {
		if _, err := s.findTelegramBinary(binary); err != nil {
			return fmt.Errorf("%w: required command %q was not found on PATH", web.ErrInvalidConfigValue, binary)
		}
	}
	repoDir := s.telegramMCPDir()
	if err := os.MkdirAll(filepath.Dir(repoDir), 0755); err != nil {
		return fmt.Errorf("failed to create workspace integrations directory: %w", err)
	}

	if telegramDirExists(filepath.Join(repoDir, ".git")) {
		emitPhase("updating", 15, "Fetching latest telegram-mcp checkout…")
		if err := s.runTelegramStep(ctx, "git", []string{"-C", repoDir, "fetch", "--depth", "1", "origin", "main"}, repoDir, onLog); err != nil {
			return err
		}
		emitPhase("updating", 35, "Resetting managed telegram-mcp checkout…")
		if err := s.runTelegramStep(ctx, "git", []string{"-C", repoDir, "reset", "--hard", "FETCH_HEAD"}, repoDir, onLog); err != nil {
			return err
		}
	} else {
		if telegramDirExists(repoDir) {
			entries, readErr := os.ReadDir(repoDir)
			if readErr != nil {
				return fmt.Errorf("failed to inspect %s: %w", repoDir, readErr)
			}
			if len(entries) > 0 {
				return fmt.Errorf("%w: %s exists and is not a telegram-mcp git checkout", web.ErrInvalidConfigValue, repoDir)
			}
		}
		emitPhase("cloning", 15, "Cloning telegram-mcp into workspace…")
		if err := s.runTelegramStep(ctx, "git", []string{"clone", "--depth", "1", telegramMCPRepoURL, repoDir}, "", onLog); err != nil {
			return err
		}
	}
	emitPhase("syncing", 55, "Installing Python dependencies with uv sync…")
	if err := s.runTelegramStep(ctx, "uv", []string{"sync"}, repoDir, onLog); err != nil {
		return err
	}
	emitPhase("finalizing", 90, "Saving Telegram MCP configuration…")
	if err := s.updateTelegramEnv(map[string]string{"TELEGRAM_MCP_DIR": repoDir}); err != nil {
		return err
	}
	if err := s.ensureTelegramMCPConfigEntry(nil); err != nil {
		return err
	}
	return nil
}

func (s *webConfigService) runTelegramStep(
	ctx context.Context,
	name string,
	args []string,
	dir string,
	onLog func(string),
) error {
	resolved, lookupErr := s.findTelegramBinary(name)
	if lookupErr != nil {
		resolved = name
	}
	emit := func(line string) {
		clean := strings.TrimSpace(line)
		if clean == "" {
			return
		}
		s.telegramLogf("%s", clean)
		if onLog != nil {
			onLog(clean)
		}
	}
	emit("$ " + filepath.Base(resolved) + " " + strings.Join(args, " "))
	stdout, stderr, err := s.runTelegramCommand(ctx, telegramCommandRequest{
		Name:     resolved,
		Args:     args,
		Dir:      dir,
		Timeout:  telegramSetupTimeout,
		OnOutput: func(_ string, line string) { emit(line) },
	})
	if err == nil {
		return nil
	}
	detail := strings.TrimSpace(strings.TrimSpace(stdout) + "\n" + strings.TrimSpace(stderr))
	if len(detail) > 800 {
		detail = detail[len(detail)-800:]
	}
	if detail == "" {
		return fmt.Errorf("%s %s failed: %w", name, strings.Join(args, " "), err)
	}
	return fmt.Errorf("%s %s failed: %w: %s", name, strings.Join(args, " "), err, detail)
}

func (s *webConfigService) SaveTelegramCredentials(_ context.Context, apiID, apiHash string) (*web.TelegramSetupStatus, error) {
	apiID = strings.TrimSpace(apiID)
	apiHash = strings.TrimSpace(apiHash)
	if !telegramAPIIDPattern.MatchString(apiID) {
		return nil, fmt.Errorf("%w: api_id must be the numeric ID from my.telegram.org/apps", web.ErrInvalidConfigValue)
	}
	if !telegramAPIHashPattern.MatchString(apiHash) {
		return nil, fmt.Errorf("%w: api_hash must be the hexadecimal hash from my.telegram.org/apps", web.ErrInvalidConfigValue)
	}
	if err := s.updateTelegramEnv(map[string]string{
		"TELEGRAM_API_ID":   apiID,
		"TELEGRAM_API_HASH": apiHash,
	}); err != nil {
		return nil, err
	}
	if err := s.ensureTelegramMCPConfigEntry(nil); err != nil {
		return nil, err
	}
	return s.GetTelegramSetupStatus(context.Background())
}

func (s *webConfigService) SaveTelegramSessionString(ctx context.Context, sessionString string) (*web.TelegramSetupStatus, error) {
	sessionString = strings.TrimSpace(sessionString)
	if err := validateTelegramSessionString(sessionString); err != nil {
		return nil, fmt.Errorf("%w: %v", web.ErrInvalidConfigValue, err)
	}
	return s.completeTelegramSession(ctx, sessionString)
}

func (s *webConfigService) completeTelegramSession(ctx context.Context, sessionString string) (*web.TelegramSetupStatus, error) {
	if err := validateTelegramSessionString(sessionString); err != nil {
		return nil, fmt.Errorf("%w: %v", web.ErrInvalidConfigValue, err)
	}
	envVals := s.effectiveTelegramEnv()
	if envVals["TELEGRAM_API_ID"] == "" || envVals["TELEGRAM_API_HASH"] == "" {
		return nil, fmt.Errorf("%w: save Telegram API ID and hash before signing in", web.ErrInvalidConfigValue)
	}
	if err := s.updateTelegramEnv(map[string]string{
		"TELEGRAM_SESSION_STRING": sessionString,
		"TELEGRAM_MCP_DIR":        s.telegramMCPDir(),
	}); err != nil {
		return nil, err
	}
	enabled := true
	if err := s.ensureTelegramMCPConfigEntry(&enabled); err != nil {
		return nil, err
	}
	s.recordChange(ctx, "mcp_server:telegram", "enabled", "false", "true")
	return s.GetTelegramSetupStatus(ctx)
}

func validateTelegramSessionString(sessionString string) error {
	if sessionString == "" {
		return errors.New("session string is required")
	}
	if strings.ContainsAny(sessionString, " \t\r\n") {
		return errors.New("session string must not contain whitespace")
	}
	if len(sessionString) < 20 {
		return errors.New("session string looks too short")
	}
	return nil
}

func (s *webConfigService) telegramMCPConfigState() (bool, bool) {
	servers, _, err := s.readMCPServersFile()
	if err != nil {
		return false, false
	}
	entry, ok := servers["telegram"]
	if !ok || entry == nil {
		return false, false
	}
	enabled := true
	if val, ok := entry["enabled"].(bool); ok {
		enabled = val
	}
	return true, enabled
}

func (s *webConfigService) ensureTelegramMCPConfigEntry(enabled *bool) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	servers, root, err := s.readMCPServersFile()
	if err != nil {
		return err
	}
	entry, ok := servers["telegram"]
	if !ok || entry == nil {
		entry = map[string]interface{}{}
	}
	entry["command"] = "uv"
	entry["args"] = []string{"--directory", "${TELEGRAM_MCP_DIR}", "run", "telegram-mcp"}
	envMap := map[string]interface{}{}
	if existingEnv, ok := entry["env"].(map[string]interface{}); ok {
		for key, value := range existingEnv {
			envMap[key] = value
		}
	}
	envMap["TELEGRAM_API_ID"] = "${TELEGRAM_API_ID}"
	envMap["TELEGRAM_API_HASH"] = "${TELEGRAM_API_HASH}"
	envMap["TELEGRAM_SESSION_STRING"] = "${TELEGRAM_SESSION_STRING}"
	if _, ok := envMap["TELEGRAM_EXPOSED_TOOLS"]; !ok {
		envMap["TELEGRAM_EXPOSED_TOOLS"] = "read-only+save_draft"
	}
	entry["env"] = envMap
	if enabled != nil {
		entry["enabled"] = *enabled
	} else if _, exists := entry["enabled"]; !exists {
		entry["enabled"] = false
	}
	servers["telegram"] = entry
	root["mcpServers"] = servers
	if err := writeJSONAtomic(filepath.Join(s.configDir, "mcp_servers.json"), root); err != nil {
		return err
	}
	if enabled != nil && *enabled {
		s.reloadMCPToolsLocked(context.Background())
	}
	return nil
}

func (s *webConfigService) effectiveTelegramEnv() map[string]string {
	fileVals := readTelegramEnvFile(filepath.Join(s.configDir, ".env"))
	keys := []string{"TELEGRAM_MCP_DIR", "TELEGRAM_API_ID", "TELEGRAM_API_HASH", "TELEGRAM_SESSION_STRING"}
	out := make(map[string]string, len(keys))
	for _, key := range keys {
		if value := strings.TrimSpace(fileVals[key]); value != "" {
			out[key] = value
			continue
		}
		if value := strings.TrimSpace(os.Getenv(key)); value != "" {
			out[key] = value
		}
	}
	return out
}

func (s *webConfigService) updateTelegramEnv(updates map[string]string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	return upsertEnvFile(filepath.Join(s.configDir, ".env"), updates)
}

func readTelegramEnvFile(path string) map[string]string {
	out := map[string]string{}
	data, err := os.ReadFile(path)
	if err != nil {
		return out
	}
	for _, rawLine := range strings.Split(string(data), "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		line = strings.TrimPrefix(line, "export ")
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		if key == "" {
			continue
		}
		value = strings.TrimSpace(value)
		if len(value) >= 2 && ((value[0] == '"' && value[len(value)-1] == '"') || (value[0] == '\'' && value[len(value)-1] == '\'')) {
			value = value[1 : len(value)-1]
		}
		out[key] = value
	}
	return out
}

func upsertEnvFile(path string, updates map[string]string) error {
	if len(updates) == 0 {
		return nil
	}
	existing := ""
	data, err := os.ReadFile(path)
	if err == nil {
		existing = string(data)
	} else if !os.IsNotExist(err) {
		return err
	}
	var lines []string
	if strings.TrimSpace(existing) != "" {
		lines = strings.Split(strings.TrimRight(existing, "\n"), "\n")
	}
	remaining := make(map[string]string, len(updates))
	for key, value := range updates {
		remaining[key] = value
	}
	for i, rawLine := range lines {
		line := strings.TrimSpace(rawLine)
		line = strings.TrimPrefix(line, "export ")
		key, _, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		if value, exists := remaining[key]; exists {
			lines[i] = formatEnvLine(key, value)
			delete(remaining, key)
		}
	}
	keys := make([]string, 0, len(remaining))
	for key := range remaining {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		lines = append(lines, formatEnvLine(key, remaining[key]))
	}
	content := strings.Join(lines, "\n") + "\n"
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		return err
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, []byte(content), 0600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func formatEnvLine(key, value string) string {
	if strings.ContainsAny(value, " \t#\"'") {
		escaped := strings.ReplaceAll(value, `\`, `\\`)
		escaped = strings.ReplaceAll(escaped, `"`, `\"`)
		return fmt.Sprintf(`%s="%s"`, key, escaped)
	}
	return fmt.Sprintf("%s=%s", key, value)
}

func telegramFileExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

func telegramDirExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.IsDir()
}

func tailTelegramOutput(stdout, stderr string, limit int) string {
	combined := strings.TrimSpace(strings.TrimSpace(stdout) + "\n" + strings.TrimSpace(stderr))
	if limit > 0 && len(combined) > limit {
		return combined[len(combined)-limit:]
	}
	return combined
}
