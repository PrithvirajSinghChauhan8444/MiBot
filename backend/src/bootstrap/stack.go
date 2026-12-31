package bootstrap

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"assistant/src/auditlog"
	"assistant/src/bridge/supervisor"
	"assistant/src/connectors/google_connector"
	"assistant/src/gateway"
	"assistant/src/gateway/watchers/gmail"
	"assistant/src/mcp"
	"assistant/src/notify"
	"assistant/src/orchestrator"
	"assistant/src/orchestrator/manifest"
	"assistant/src/orchestrator/planner"
	"assistant/src/orchestrator/safety"
	"assistant/src/orchestrator/session"
	"assistant/src/scheduler"
	"assistant/src/signals"
	"assistant/src/telemetry"
	"assistant/src/tools"
	configtools "assistant/src/tools/config"
	"assistant/src/tools/dispatcher"
)

// ModelsConfig defines default, active, and fallback LLM models.
type ModelsConfig struct {
	Provider            string   `json:"provider"`
	DefaultModel        string   `json:"default_model"`
	ActiveModel         string   `json:"active_model"`
	FallbackModels      []string `json:"fallback_models"`
	AutoFallbackOnQuota bool     `json:"auto_fallback_on_quota"`
}

// Config defines the unified runtime configuration for the assistant application.
type Config struct {
	WorkspaceDir               string          `json:"workspace_dir"`
	ArtifactsDir               string          `json:"artifacts_dir"`
	DatabasePath               string          `json:"database_path"`
	NotesDir                   string          `json:"notes_dir"`
	AllowedAccessRoots         []string        `json:"allowed_access_roots"`
	Timezone                   string          `json:"timezone"`
	LogLevel                   string          `json:"log_level"`
	MaxTurnIterations          int             `json:"max_turn_iterations"`
	ArtifactSpilloverThreshold int64           `json:"artifact_spillover_threshold_bytes"`
	ConfigDir                  string          `json:"config_dir"`
	Standalone                 bool            `json:"standalone"`
	EnableMailWatcher          bool            `json:"enable_mail_watcher"`
	EnableScheduler            bool            `json:"enable_scheduler"`
	SafetyMode                 string          `json:"safety_mode"`
	Web                        WebConfig       `json:"web"`
	Models                     ModelsConfig    `json:"models"`
	Telemetry                  TelemetryConfig `json:"telemetry"`
	ReadyTimeout               time.Duration
	GracePeriod                time.Duration
}

// Stack encapsulates all initialized layers of the production assistant backend.
type Stack struct {
	Config       Config
	Store        session.Store
	Gatekeeper   *safety.Gatekeeper
	ToolRegistry *tools.ToolRegistry
	Supervisor   *supervisor.Supervisor
	TurnExecutor orchestrator.TurnExecutor
	Orchestrator *orchestrator.Orchestrator
	Gateway      *gateway.Gateway
	MailWatcher  *gmail.WatcherManager
	Notifier     notify.Notifier
	Scheduler    *scheduler.SchedulerDaemon
	Signals      *signals.SignalDispatcher
	MCPHub       *mcp.Hub
	Telemetry    *TelemetryRuntime
	AuditLog     *auditlog.Logger
	mcpMu        sync.Mutex
}

// GetMCPHub returns the initialized MCP Hub safely even when MCP initialization completes asynchronously.
func (s *Stack) GetMCPHub() *mcp.Hub {
	if s == nil {
		return nil
	}
	s.mcpMu.Lock()
	defer s.mcpMu.Unlock()
	return s.MCPHub
}

// DefaultExternalWorkspaceDir returns the default workspace path under ~/.config/ai_assistant.
func DefaultExternalWorkspaceDir() string {
	if envWS := strings.TrimSpace(os.Getenv("AI_ASSISTANT_WORKSPACE_DIR")); envWS != "" {
		return expandUserPath(envWS)
	}
	if home, err := os.UserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
		return filepath.Join(home, ".config", "ai_assistant")
	}
	return filepath.Join(".config", "ai_assistant")
}

// ResolveConfigDir locates the config directory from environment variables,
// workspace config, configured path, or repo-relative fallbacks (whether
// invoked from repo root or backend/).
func ResolveConfigDir(configured string) string {
	return resolveConfigDirWithWorkspace(configured, strings.TrimSpace(os.Getenv("AI_ASSISTANT_WORKSPACE_DIR")))
}

// ResolveConfigDirForWorkspace resolves the config directory preferring the
// active workspace's config/ folder (after an explicit AI_ASSISTANT_CONFIG_DIR
// override), so repo-root CWD never pins runtime configuration to the checkout.
func ResolveConfigDirForWorkspace(configured, workspaceDir string) string {
	return resolveConfigDirWithWorkspace(configured, workspaceDir)
}

func resolveConfigDirWithWorkspace(configured, workspaceDir string) string {
	candidates := []string{}
	if envCfg := strings.TrimSpace(os.Getenv("AI_ASSISTANT_CONFIG_DIR")); envCfg != "" {
		candidates = append(candidates, expandUserPath(envCfg))
	}
	ws := strings.TrimSpace(workspaceDir)
	if ws == "" {
		ws = strings.TrimSpace(os.Getenv("AI_ASSISTANT_WORKSPACE_DIR"))
	}
	if ws != "" && !isRepoRelativeWorkspace(ws) {
		candidates = append(candidates, filepath.Join(expandUserPath(ws), "config"))
	}
	if strings.TrimSpace(configured) != "" {
		candidates = append(candidates, expandUserPath(configured))
	}
	candidates = append(candidates, "config", filepath.Join("..", "config"))
	if exe, err := os.Executable(); err == nil {
		candidates = append(candidates, filepath.Join(filepath.Dir(exe), "..", "config"))
	}
	for _, dir := range candidates {
		if info, err := os.Stat(dir); err == nil && info.IsDir() {
			return dir
		}
	}
	if strings.TrimSpace(configured) != "" {
		return configured
	}
	return "config"
}

// LoadRuntimeConfig resolves the runtime config directory (preferring the
// configured workspace's config/ once workspace_dir is known) and loads
// system.json from it. An explicit AI_ASSISTANT_CONFIG_DIR always wins.
func LoadRuntimeConfig() Config {
	baseDir := ResolveConfigDir("config")
	cfg := LoadConfig(filepath.Join(baseDir, "system.json"))
	cfgDir := baseDir
	if strings.TrimSpace(os.Getenv("AI_ASSISTANT_CONFIG_DIR")) == "" {
		candidate := ResolveConfigDirForWorkspace(baseDir, cfg.WorkspaceDir)
		if candidate != "" && filepath.Clean(candidate) != filepath.Clean(baseDir) {
			systemPath := filepath.Join(candidate, "system.json")
			if info, err := os.Stat(systemPath); err == nil && !info.IsDir() {
				cfg = LoadConfig(systemPath)
				cfgDir = candidate
			}
		}
	}
	cfg.ConfigDir = cfgDir
	return cfg
}

// ResolveConfigFile resolves a file inside the located config directory.
func ResolveConfigFile(name string) string {
	return filepath.Join(ResolveConfigDir("config"), name)
}

func isRepoRelativeWorkspace(p string) bool {
	clean := filepath.Clean(strings.TrimSpace(p))
	return clean == "" || clean == "." || clean == "workspace" || strings.HasPrefix(clean, "workspace"+string(filepath.Separator))
}

func repositoryRoot(configDirs ...string) string {
	candidates := append([]string(nil), configDirs...)
	if cwd, err := os.Getwd(); err == nil {
		candidates = append(candidates, cwd)
	}
	if executable, err := os.Executable(); err == nil {
		candidates = append(candidates, filepath.Dir(executable))
	}
	for _, candidate := range candidates {
		dir, err := filepath.Abs(candidate)
		if err != nil {
			continue
		}
		for {
			if _, err := os.Stat(filepath.Join(dir, ".git")); err == nil {
				return dir
			}
			parent := filepath.Dir(dir)
			if parent == dir {
				break
			}
			dir = parent
		}
	}
	return ""
}

func pathWithinDirectory(path, directory string) bool {
	if strings.TrimSpace(path) == "" || strings.TrimSpace(directory) == "" {
		return false
	}
	absolutePath, err := filepath.Abs(path)
	if err != nil {
		return false
	}
	absoluteDirectory, err := filepath.Abs(directory)
	if err != nil {
		return false
	}
	if resolved, err := filepath.EvalSymlinks(absolutePath); err == nil {
		absolutePath = resolved
	}
	if resolved, err := filepath.EvalSymlinks(absoluteDirectory); err == nil {
		absoluteDirectory = resolved
	}
	relative, err := filepath.Rel(absoluteDirectory, absolutePath)
	return err == nil && (relative == "." || (relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator))))
}

func ensureExternalWorkspacePaths(cfg *Config) {
	extWS := DefaultExternalWorkspaceDir()
	if isRepoRelativeWorkspace(cfg.WorkspaceDir) || pathWithinDirectory(cfg.WorkspaceDir, repositoryRoot(cfg.ConfigDir)) {
		extWS = externalWorkspaceFallback()
		cfg.WorkspaceDir = extWS
		cfg.ArtifactsDir = filepath.Join(extWS, "artifacts")
		cfg.DatabasePath = filepath.Join(extWS, "data", "sessions.db")
		cfg.NotesDir = filepath.Join(extWS, "obsidian_vault")
		cfg.AllowedAccessRoots = []string{extWS}
	}
	if isRepoRelativeWorkspace(cfg.ArtifactsDir) {
		cfg.ArtifactsDir = filepath.Join(cfg.WorkspaceDir, "artifacts")
	}
	if isRepoRelativeWorkspace(cfg.DatabasePath) {
		cfg.DatabasePath = filepath.Join(cfg.WorkspaceDir, "data", "sessions.db")
	}
	if isRepoRelativeWorkspace(cfg.NotesDir) {
		cfg.NotesDir = filepath.Join(cfg.WorkspaceDir, "obsidian_vault")
	}
	if len(cfg.AllowedAccessRoots) == 0 {
		cfg.AllowedAccessRoots = []string{cfg.WorkspaceDir}
	} else {
		for i, root := range cfg.AllowedAccessRoots {
			if isRepoRelativeWorkspace(root) {
				cfg.AllowedAccessRoots[i] = cfg.WorkspaceDir
			}
		}
	}
}

func externalWorkspaceFallback() string {
	if home, err := os.UserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
		return filepath.Join(home, ".config", "ai_assistant")
	}
	return filepath.Join(os.TempDir(), "ai_assistant")
}

// DefaultConfig returns production default configurations with an external workspace directory.
func DefaultConfig() Config {
	wsDir := DefaultExternalWorkspaceDir()
	return Config{
		WorkspaceDir:       wsDir,
		ArtifactsDir:       filepath.Join(wsDir, "artifacts"),
		DatabasePath:       filepath.Join(wsDir, "data", "sessions.db"),
		NotesDir:           filepath.Join(wsDir, "obsidian_vault"),
		AllowedAccessRoots: []string{wsDir},
		Timezone:           "UTC",
		LogLevel:           "INFO",
		MaxTurnIterations:  0,
		ConfigDir:          ResolveConfigDir("config"),
		EnableMailWatcher:  true,
		EnableScheduler:    true,
		Web:                DefaultWebConfig(),
		Telemetry: TelemetryConfig{
			Enabled:      boolPtr(true),
			MaxLiveTurns: telemetry.DefaultLiveCapacity,
		},
		Models: ModelsConfig{
			Provider:     "google",
			DefaultModel: "google:gemini-3.5-flash-lite",
			ActiveModel:  "google:gemini-3.5-flash-lite",
			FallbackModels: []string{
				"google:gemini-3.5-flash-lite",
				"google:gemini-2.5-flash",
				"google:gemini-2.5-pro",
				"google:gemini-2.5-flash-lite",
				"google:gemini-1.5-flash",
			},
			AutoFallbackOnQuota: true,
		},
		ReadyTimeout: 15 * time.Second,
		GracePeriod:  3 * time.Second,
	}
}

// LoadConfig reads the system.json configuration file or falls back to defaults.
func LoadConfig(path string) Config {
	cfg := DefaultConfig()
	if data, err := os.ReadFile(path); err == nil {
		_ = json.Unmarshal(data, &cfg)
	}
	cfg.Web = NormalizeWebConfig(cfg.Web)
	return cfg
}

func boolPtr(value bool) *bool { return &value }

// BuildStack initializes the full end-to-end production architecture:
// Layer 1 (Gateway) -> Layer 2 (Orchestrator + SQLite Store + Gatekeeper) ->
// Layer 3 (Tool Engine + Native Registry) -> Layer 4 (IPC Bridge Supervisor) -> Layer 6 (Cognitive Agents).
func BuildStack(ctx context.Context, cfg Config) (*Stack, func(), error) {
	cfg.ConfigDir = ResolveConfigDirForWorkspace(cfg.ConfigDir, cfg.WorkspaceDir)
	ensureExternalWorkspacePaths(&cfg)
	if cfg.ReadyTimeout == 0 {
		cfg.ReadyTimeout = 15 * time.Second
	}
	if cfg.GracePeriod == 0 {
		cfg.GracePeriod = 3 * time.Second
	}

	// 1. Ensure runtime directories exist
	_ = os.MkdirAll(cfg.WorkspaceDir, 0755)
	_ = os.MkdirAll(cfg.ArtifactsDir, 0755)
	_ = os.MkdirAll(filepath.Dir(cfg.DatabasePath), 0755)

	// 1.5 Initialize the neutral telemetry layer (disabled config performs zero writes).
	telemetryRuntime := NewTelemetryRuntime(cfg)
	cfg.Telemetry = telemetryRuntime.Config

	// 2. Initialize Layer 2 Persistent SQLite Store
	store, err := session.NewSQLiteStore(cfg.DatabasePath)
	if err != nil {
		return nil, nil, fmt.Errorf("failed to initialize session store at %s: %w", cfg.DatabasePath, err)
	}
	store.SetOperationMetrics(telemetryRuntime.Operations)

	// 3. Initialize Layer 2 Safety Gatekeeper
	agentsConfigPath := filepath.Join(cfg.ConfigDir, "agents.json")
	agentsDir := "src/agents"
	if backendRoot := supervisor.FindBackendRoot(); backendRoot != "" {
		agentsDir = filepath.Join(backendRoot, "src", "agents")
	}
	_ = manifest.SyncControlRegistry(agentsConfigPath, agentsDir)
	gk := safety.NewGatekeeper()
	_ = gk.LoadPoliciesFromManifests(agentsConfigPath, agentsDir)
	safetyConfigPath := filepath.Join(cfg.ConfigDir, "safety_policies.json")
	if _, err := os.Stat(safetyConfigPath); err == nil {
		_ = gk.LoadPoliciesFromFile(safetyConfigPath)
	}
	if strings.TrimSpace(cfg.SafetyMode) != "" {
		_ = gk.SetMode(safety.SafetyMode(cfg.SafetyMode))
	}

	// 4. Initialize Tool Engine (Layer 3) and IPC Bridge Supervisor (Layer 4)
	var turnExecutor orchestrator.TurnExecutor
	var bridgeSup *supervisor.Supervisor
	var toolRegistry *tools.ToolRegistry
	var mcpHub *mcp.Hub
	var mcpMu sync.Mutex
	mcpDone := make(chan struct{})

	if !cfg.Standalone {
		spillThreshold := cfg.ArtifactSpilloverThreshold
		if spillThreshold <= 0 {
			spillThreshold = tools.DefaultSpilloverThresholdBytes
		}
		toolSpillover := tools.NewSpilloverManager(cfg.ArtifactsDir, int(spillThreshold))
		toolRegistry = tools.NewToolRegistry(store.DB(), toolSpillover)
		toolRegistry.SetOperationMetrics(telemetryRuntime.Operations)

		if err := dispatcher.RegisterAllTools(toolRegistry, cfg.ConfigDir, cfg.WorkspaceDir); err != nil {
			// Non-fatal warning logged to stderr
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to register some native tools: %v\n", err)
		}

		// Load user-defined tool toggles from config/tools.json if present
		toolsConfigPath := filepath.Join(cfg.ConfigDir, "tools.json")
		if err := toolRegistry.LoadConfigFile(toolsConfigPath); err != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to load %s: %v\n", toolsConfigPath, err)
		}

		// Initialize MCP Hub asynchronously so external MCP servers (npx/python) do not block CLI/TUI boot.
		go func() {
			defer close(mcpDone)
			hub, mcpErr := dispatcher.RegisterMCPToolsWithOptions(ctx, toolRegistry, cfg.ConfigDir, dispatcher.MCPRuntimeOptions{WorkspaceDir: cfg.WorkspaceDir, ArtifactsDir: cfg.ArtifactsDir})
			if mcpErr != nil {
				_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to initialize MCP hub tools: %v\n", mcpErr)
			}
			if hub != nil {
				mcpMu.Lock()
				mcpHub = hub
				mcpMu.Unlock()
				_ = toolRegistry.LoadConfigFile(toolsConfigPath)
			}
		}()

		bridgeCfg := supervisor.Config{
			ProcessConfig: supervisor.ProcessConfig{
				PythonBinary: "",
				ModulePath:   "src.bridge.daemon",
				WorkingDir:   cfg.WorkspaceDir,
				CodeRoot:     supervisor.FindBackendRoot(),
				Env:          buildBridgeEnv(cfg),
			},
			ToolExecutor: toolRegistry,
			ReadyTimeout: cfg.ReadyTimeout,
			GracePeriod:  cfg.GracePeriod,
		}

		bridgeSup = supervisor.NewSupervisor(bridgeCfg)
		if err := bridgeSup.Start(ctx); err != nil {
			store.Close()
			return nil, nil, fmt.Errorf("failed to start Layer 4 Python resident daemon: %w", err)
		}

		turnExecutor = orchestrator.NewBridgeTurnExecutor(bridgeSup)
	} else {
		close(mcpDone)
		turnExecutor = orchestrator.NewStandaloneExecutor()
	}

	// 4.5 Route manager turns through the resident Python bridge when available.
	var managerAgent *planner.ManagerAgent
	if bridgeSup != nil {
		managerAgent = planner.NewManagerAgent(nil, nil, "")
		managerAgent.SetResidentRunner(orchestrator.NewResidentManagerBridge(bridgeSup))
	}

	// 5. Initialize Layer 2 Orchestrator
	orch, err := orchestrator.New(orchestrator.Config{
		Store:             store,
		Gatekeeper:        gk,
		Manager:           managerAgent,
		Executor:          turnExecutor,
		ArtifactsDir:      cfg.ArtifactsDir,
		AgentsConfigPath:  agentsConfigPath,
		WorkspaceDir:      cfg.WorkspaceDir,
		ContextConfigPath: filepath.Join(cfg.ConfigDir, "context.json"),
		Telemetry:         telemetryRuntime.Recorder,
	})
	if err != nil {
		if bridgeSup != nil {
			_ = bridgeSup.Stop()
		}
		_ = telemetryRuntime.Close()
		store.Close()
		return nil, nil, fmt.Errorf("failed to initialize orchestrator: %w", err)
	}

	// 6. Initialize Layer 1 Gateway backed by Orchestrator
	gw, err := gateway.NewGateway(orch)
	if err != nil {
		if bridgeSup != nil {
			_ = bridgeSup.Stop()
		}
		_ = telemetryRuntime.Close()
		store.Close()
		return nil, nil, fmt.Errorf("failed to initialize gateway: %w", err)
	}
	gw.SetTelemetryRecorder(telemetryRuntime.Recorder)

	// 6.1 Attach structured server-side configuration and error audit logging.
	var auditLogger *auditlog.Logger
	if initializedAudit, auditErr := auditlog.NewLogger(filepath.Join(cfg.WorkspaceDir, "logs")); auditErr != nil {
		_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to initialize audit logger: %v\n", auditErr)
	} else {
		auditLogger = initializedAudit
		gw.SetAuditLogger(auditLogger)
	}

	// 6.5 Initialize OS Notifier and Scheduler Daemon
	desktopNotifier := notify.NewDesktopNotifier(
		notify.WithSpeakFunc(newAudioSpeakFunc(cfg.ConfigDir)),
	)

	var schedDaemon *scheduler.SchedulerDaemon
	schedStore, schedErr := scheduler.NewSQLiteStore(store.DB())
	if schedErr != nil {
		_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to initialize scheduler store: %v\n", schedErr)
	} else {
		gwAdapter := newSchedulerGatewayAdapter(gw)
		var toolInvoker scheduler.ToolInvoker
		if toolRegistry != nil {
			toolInvoker = newSchedulerToolInvoker(toolRegistry)
		}
		schedDaemon, schedErr = scheduler.NewSchedulerDaemon(scheduler.DaemonConfig{
			Store:           schedStore,
			Notifier:        desktopNotifier,
			Dispatcher:      gwAdapter,
			Publisher:       gwAdapter,
			ToolInvoker:     toolInvoker,
			DefaultTimezone: cfg.Timezone,
		})
		if schedErr != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to initialize scheduler daemon: %v\n", schedErr)
		} else if cfg.EnableScheduler {
			if err := schedDaemon.Start(ctx); err != nil {
				_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to start scheduler daemon: %v\n", err)
			}
		}
	}

	var signalDispatcher *signals.SignalDispatcher
	if sigStore, sigErr := signals.NewSQLiteStore(store.DB()); sigErr != nil {
		_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to initialize signals store: %v\n", sigErr)
	} else {
		sigAdapter := newSignalGatewayAdapter(gw, schedDaemon, cfg.EnableMailWatcher)
		signalDispatcher, sigErr = signals.NewSignalDispatcher(signals.DispatcherConfig{
			Store:     sigStore,
			Assigner:  sigAdapter,
			Inspector: sigAdapter,
			Notifier:  desktopNotifier,
		})
		if sigErr != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to initialize signal dispatcher: %v\n", sigErr)
		}
	}

	// 6.6 Register self-configuration, notification, scheduler, and signal tools bound to live control planes
	if toolRegistry != nil {
		adapter := newConfigControlAdapter(gw, orch)
		if err := dispatcher.RegisterConfigTools(toolRegistry, configtools.Dependencies{
			ConfigDir: cfg.ConfigDir,
			Agents:    adapter,
			Tools:     toolRegistry,
			Router:    adapter,
			Audit:     gw,
		}); err != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to register config tools: %v\n", err)
		}
		if err := dispatcher.RegisterNotifyTools(toolRegistry, desktopNotifier); err != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to register notify tools: %v\n", err)
		}
		if schedDaemon != nil {
			if err := dispatcher.RegisterSchedulerTools(toolRegistry, schedDaemon); err != nil {
				_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to register scheduler tools: %v\n", err)
			}
		}
		if signalDispatcher != nil {
			if err := dispatcher.RegisterSignalTools(toolRegistry, signalDispatcher); err != nil {
				_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to register signal tools: %v\n", err)
			}
		}
		sessionLogsDir := filepath.Join(cfg.WorkspaceDir, "logs", "sessions")
		if err := dispatcher.RegisterLogTools(toolRegistry, sessionLogsDir, newLogObserverAdapter(gw)); err != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to register log tools: %v\n", err)
		}
		toolsConfigPath := filepath.Join(cfg.ConfigDir, "tools.json")
		_ = toolRegistry.LoadConfigFile(toolsConfigPath)
	}

	// 7. Initialize proactive Gmail Watcher if enabled
	var mailWatcher *gmail.WatcherManager
	if cfg.EnableMailWatcher {
		googleClient := googleconnector.NewGoogleClient(cfg.ConfigDir)
		mailWatcher = gmail.NewWatcherManager(gmail.ManagerConfig{
			ConfigDir:    cfg.ConfigDir,
			Gateway:      gw,
			GoogleClient: googleClient,
			WatcherCfg:   gmail.DefaultWatcherConfig(),
		})
		if err := mailWatcher.Start(ctx); err != nil {
			_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to start mail watcher: %v\n", err)
		}
	}

	mcpMu.Lock()
	hubSnapshot := mcpHub
	mcpMu.Unlock()

	stack := &Stack{
		Config:       cfg,
		Store:        store,
		Gatekeeper:   gk,
		ToolRegistry: toolRegistry,
		Supervisor:   bridgeSup,
		TurnExecutor: turnExecutor,
		Orchestrator: orch,
		Gateway:      gw,
		MailWatcher:  mailWatcher,
		Notifier:     desktopNotifier,
		Scheduler:    schedDaemon,
		Signals:      signalDispatcher,
		MCPHub:       hubSnapshot,
		Telemetry:    telemetryRuntime,
		AuditLog:     auditLogger,
	}

	// Ensure async MCP completion populates stack.MCPHub if it finishes after BuildStack returns.
	if hubSnapshot == nil && mcpDone != nil {
		go func() {
			<-mcpDone
			mcpMu.Lock()
			finalHub := mcpHub
			mcpMu.Unlock()
			if finalHub != nil {
				stack.mcpMu.Lock()
				stack.MCPHub = finalHub
				stack.mcpMu.Unlock()
			}
		}()
	}

	if signalDispatcher != nil {
		signalDispatcher.EmitAsync(ctx, signals.SignalStartup, "bootstrap", map[string]string{"phase": "boot_complete"})
	}

	cleanup := func() {
		done := make(chan struct{})
		go func() {
			defer close(done)
			if signalDispatcher != nil {
				signalDispatcher.Stop()
			}
			if schedDaemon != nil {
				_ = schedDaemon.Stop()
			}
			if mailWatcher != nil {
				_ = mailWatcher.Stop()
			}
			if gw != nil {
				gw.Close()
			}
			if bridgeSup != nil {
				_ = bridgeSup.Stop()
			}
			select {
			case <-mcpDone:
			case <-time.After(500 * time.Millisecond):
			}
			mcpMu.Lock()
			hub := mcpHub
			mcpMu.Unlock()
			if hub != nil {
				hub.Close()
			}
			if orch != nil {
				orch.Close()
			}
			if telemetryRuntime != nil {
				_ = telemetryRuntime.Close()
			}
			store.Close()
		}()

		select {
		case <-done:
		case <-time.After(2 * time.Second):
			// Timeout safeguard: force-kill python bridge subprocess if still running
			if bridgeSup != nil {
				_ = bridgeSup.Stop()
			}
		}
	}

	return stack, cleanup, nil
}

// ExportRuntimeEnv publishes the resolved config and workspace paths into the
// process environment so ambient helpers and child processes resolve the same
// active configuration (workspace config, not the repo checkout config).
func ExportRuntimeEnv(cfg Config) error {
	if dir := strings.TrimSpace(cfg.ConfigDir); dir != "" {
		if err := os.Setenv("AI_ASSISTANT_CONFIG_DIR", dir); err != nil {
			return fmt.Errorf("set AI_ASSISTANT_CONFIG_DIR: %w", err)
		}
	}
	if ws := strings.TrimSpace(cfg.WorkspaceDir); ws != "" {
		if err := os.Setenv("AI_ASSISTANT_WORKSPACE_DIR", ws); err != nil {
			return fmt.Errorf("set AI_ASSISTANT_WORKSPACE_DIR: %w", err)
		}
	}
	return nil
}

func buildBridgeEnv(cfg Config) []string {
	var env []string
	setIfUnset := func(key, val string) {
		val = strings.TrimSpace(val)
		if val == "" || strings.TrimSpace(os.Getenv(key)) != "" {
			return
		}
		if abs, err := filepath.Abs(val); err == nil {
			val = abs
		}
		env = append(env, key+"="+val)
	}
	setIfUnset("AI_ASSISTANT_CONFIG_DIR", cfg.ConfigDir)
	setIfUnset("AI_ASSISTANT_WORKSPACE_DIR", cfg.WorkspaceDir)
	telemetryFlag := "true"
	if !cfg.Telemetry.IsEnabled() {
		telemetryFlag = "false"
	}
	env = append(env, "AI_ASSISTANT_TELEMETRY_ENABLED="+telemetryFlag)
	setIfUnset("AI_ASSISTANT_TELEMETRY_DIR", cfg.Telemetry.Dir)
	return env
}
