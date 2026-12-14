package bootstrap

import (
	"fmt"
	"io"

	"assistant/src/gateway"
	logtools "assistant/src/tools/logs"
)

// AttachSessionLoggers registers persistent session file logging and optional live terminal logging.
// It returns an idempotent close function to flush and close the file logger.
func AttachSessionLoggers(gw *gateway.Gateway, logsDir string, liveLogs bool, out io.Writer) func() {
	if gw == nil {
		return func() {}
	}

	var closeFn = func() {}
	if sessionFileLogger, err := gateway.NewSessionFileLogger(logsDir); err == nil {
		_ = gw.RegisterObserver("session-file-logger", sessionFileLogger)
		closeFn = func() {
			_ = sessionFileLogger.Close()
		}
	}

	if liveLogs && out != nil {
		termLogger := gateway.NewTerminalLogger(out)
		_ = gw.RegisterObserver("terminal-live-logger", termLogger)
		_, _ = fmt.Fprintln(out, "📡 Live server terminal logging enabled.")
	}

	return closeFn
}

type logObserverAdapter struct {
	gw *gateway.Gateway
}

func newLogObserverAdapter(gw *gateway.Gateway) *logObserverAdapter {
	return &logObserverAdapter{gw: gw}
}

func (a *logObserverAdapter) ActiveSessionID() string {
	if a.gw == nil {
		return ""
	}
	return a.gw.GetActiveSession()
}

func (a *logObserverAdapter) ListSnapshots() []logtools.TurnSnapshotSummary {
	if a.gw == nil || a.gw.ObserverHub() == nil {
		return nil
	}
	snaps := a.gw.ObserverHub().GetAllSnapshots()
	out := make([]logtools.TurnSnapshotSummary, 0, len(snaps))
	for _, s := range snaps {
		lastErr := ""
		for i := len(s.RecentLogs) - 1; i >= 0; i-- {
			if s.RecentLogs[i].Severity == gateway.LogSeverityError {
				lastErr = s.RecentLogs[i].Message
				break
			}
		}
		out = append(out, logtools.TurnSnapshotSummary{
			SessionID: s.SessionID,
			TurnID:    s.TurnID,
			Status:    string(s.Phase),
			Phase:     string(s.Phase),
			Error:     lastErr,
			UpdatedAt: s.UpdatedAt,
		})
	}
	return out
}

func (a *logObserverAdapter) GetTurnLogs(turnID string) ([]logtools.LogEntryRecord, error) {
	if a.gw == nil {
		return nil, fmt.Errorf("gateway is not initialized")
	}
	entries, err := a.gw.GetTurnLogs(turnID)
	if err != nil {
		return nil, err
	}
	out := make([]logtools.LogEntryRecord, 0, len(entries))
	for _, e := range entries {
		out = append(out, logtools.LogEntryRecord{
			Timestamp: e.Timestamp,
			Severity:  string(e.Severity),
			Component: e.Component,
			Message:   e.Message,
			TurnID:    turnID,
		})
	}
	return out, nil
}
