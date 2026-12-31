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
	if err := bootstrap.ExportRuntimeEnv(sysCfg); err != nil {
		return fmt.Errorf("export runtime environment: %w", err)
	}
	agentsConfigPath := filepath.Join(sysCfg.ConfigDir, "agents.json")
	_ = manifest.SyncControlRegistry(agentsConfigPath, "src/agents")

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

	webEnabled := opts.Web || stack.Config.Web.Enabled

	switch {
	case opts.Prompt != "":
		return RunSingleTurnWithOptions(ctx, stack.Gateway, activeSession, opts.Prompt, opts.Speak)
	case opts.Telegram:
		if webEnabled {
			stopWeb, errCh, webErr := StartBackgroundWebServer(stack, opts.WebAddr)
			if webErr != nil {
				return webErr
			}
			monitorBackgroundWebErrors(errCh)
			defer stopWeb()
		}
		return RunTelegramMode(ctx, stack, fullCleanup)
	case opts.Web && !opts.TUI:
		return RunWebMode(ctx, stack, opts.WebAddr)
	default:
		if webEnabled {
			stopWeb, errCh, webErr := StartBackgroundWebServer(stack, opts.WebAddr)
			if webErr != nil {
				return webErr
			}
			monitorBackgroundWebErrors(errCh)
			defer stopWeb()
		}
		return RunInteractiveModeWithOptions(ctx, stack, activeSession, opts.TUI, opts.Speak)
	}
}

func monitorBackgroundWebErrors(errCh <-chan error) {
	if errCh == nil {
		return
	}
	go func() {
		if err, ok := <-errCh; ok && err != nil {
			_, _ = fmt.Fprintf(os.Stderr, "⚠️ Background web server error: %v\n", err)
		}
	}()
}
