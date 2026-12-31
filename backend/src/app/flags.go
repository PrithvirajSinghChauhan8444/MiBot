package app

import (
	"flag"

	"assistant/src/bootstrap"
)

// Options holds CLI flags for the primary assistant entrypoint.
type Options struct {
	Prompt    string
	PlanOnly  bool
	SessionID string
	Telegram  bool
	TUI       bool
	Web       bool
	WebAddr   string
	LiveLogs  bool
	Speak     bool
}

// ParseOptions resolves the runtime config directory (honoring workspace
// config), loads system.json, parses CLI flags, and returns runtime options.
func ParseOptions() (Options, bootstrap.Config) {
	sysCfg := bootstrap.LoadRuntimeConfig()

	prompt := flag.String("prompt", "", "Single prompt execution mode")
	planOnly := flag.Bool("plan-only", false, "Run only the Manager Agent planner and print the task plan DAG without dispatching workers")
	standalone := flag.Bool("standalone", false, "Run in standalone mode without Layer 4 Python bridge")
	sessionID := flag.String("session", "", "Session ID override")
	workspaceDir := flag.String("workspace", sysCfg.WorkspaceDir, "Path to agent workspace directory")
	dbPath := flag.String("db", sysCfg.DatabasePath, "Path to SQLite session database")
	artifactsDir := flag.String("artifacts", sysCfg.ArtifactsDir, "Path to artifacts directory")
	watchMail := flag.Bool("watch-mail", true, "Enable proactive background Gmail watcher daemon")
	runTelegram := flag.Bool("telegram", false, "Run Telegram Bot ingress gateway daemon")
	runTUI := flag.Bool("tui", false, "Run full interactive dual-pane TUI adapter")
	runWeb := flag.Bool("web", false, "Run HTTP/SSE web API server")
	webAddr := flag.String("web-addr", sysCfg.Web.Addr, "HTTP listen address for --web mode")
	liveLogs := flag.Bool("live-logs", false, "Stream live operational logs directly to the server terminal")
	speak := flag.Bool("speak", false, "Auto-speak final assistant responses using local neural TTS (Kokoro/Piper)")
	flag.Parse()

	sysCfg.WorkspaceDir = *workspaceDir
	sysCfg.DatabasePath = *dbPath
	sysCfg.ArtifactsDir = *artifactsDir
	sysCfg.Standalone = *standalone
	sysCfg.EnableMailWatcher = *prompt == "" && *watchMail
	if *webAddr != "" {
		sysCfg.Web.Addr = *webAddr
	}

	opts := Options{
		Prompt:    *prompt,
		PlanOnly:  *planOnly,
		SessionID: *sessionID,
		Telegram:  *runTelegram,
		TUI:       *runTUI,
		Web:       *runWeb,
		WebAddr:   *webAddr,
		LiveLogs:  *liveLogs,
		Speak:     *speak,
	}
	return opts, sysCfg
}
