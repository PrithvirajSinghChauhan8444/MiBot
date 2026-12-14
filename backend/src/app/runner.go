package app

import (
	"context"
	"fmt"
	"os"
	"path/filepath"

	"assistant/src/bootstrap"
	"assistant/src/orchestrator/manifest"
)

// Run executes the primary assistant lifecycle for the selected CLI mode.
func Run(ctx context.Context, opts Options, sysCfg bootstrap.Config) error {
	_ = manifest.SyncControlRegistry(bootstrap.ResolveConfigFile("agents.json"), "src/agents")

	if opts.PlanOnly {
		return RunPlanOnly(ctx, opts.Prompt)
	}

	stack, stackCleanup, err := bootstrap.BuildStack(ctx, sysCfg)
	if err != nil {
		return fmt.Errorf("failed to initialize system stack: %w", err)
	}

	activeSession := ResolveSessionID(opts.SessionID)
	BindActiveSession(stack, activeSession)

	sessionLogsDir := filepath.Join(stack.Config.WorkspaceDir, "logs", "sessions")
	closeLogs := bootstrap.AttachSessionLoggers(stack.Gateway, sessionLogsDir, opts.LiveLogs && !opts.TUI, os.Stdout)

	fullCleanup := func() {
		closeLogs()
		stackCleanup()
	}
	defer fullCleanup()

	switch {
	case opts.Prompt != "":
		return RunSingleTurnWithOptions(ctx, stack.Gateway, activeSession, opts.Prompt, opts.Speak)
	case opts.Telegram:
		if opts.Web {
			stopWeb, _, webErr := StartBackgroundWebServer(stack, opts.WebAddr)
			if webErr != nil {
				return webErr
			}
			defer stopWeb()
		}
		return RunTelegramMode(ctx, stack, fullCleanup)
	case opts.Web && !opts.TUI:
		return RunWebMode(ctx, stack, opts.WebAddr)
	default:
		if opts.Web {
			stopWeb, _, webErr := StartBackgroundWebServer(stack, opts.WebAddr)
			if webErr != nil {
				return webErr
			}
			defer stopWeb()
		}
		return RunInteractiveModeWithOptions(ctx, stack, activeSession, opts.TUI, opts.Speak)
	}
}
