package tui

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"assistant/src/gateway"
)

const (
	tuiSessionUserID      = "local:user"
	tuiResumeHistoryLimit = 100
	tuiSessionListLimit   = 50
)

func (a *TUIAdapter) handleSessionsCommand(ctx context.Context, query string) {
	if a.gw == nil {
		a.state.AppendMessage(RoleError, "Gateway not attached.")
		return
	}
	sessions, err := a.listResumeSessions(ctx, query)
	if err != nil {
		a.state.AppendMessage(RoleError, fmt.Sprintf("Failed to list sessions: %v", err))
		a.state.AppendLog("ERROR", err.Error(), true)
		return
	}
	if len(sessions) == 0 {
		a.state.AppendMessage(RoleSystem, "No saved sessions found.")
		return
	}
	currentID := a.currentSessionID()
	var b strings.Builder
	fmt.Fprintf(&b, "**Saved Sessions (%d):**\n", len(sessions))
	for i, sess := range sessions {
		title := strings.TrimSpace(sess.Title)
		if title == "" {
			title = "Untitled"
		}
		agent := strings.TrimSpace(sess.ActiveAgent)
		if agent == "" {
			agent = "auto"
		}
		currentTag := ""
		if sess.SessionID == currentID {
			currentTag = " *(current)*"
		}
		pendingTag := ""
		if sess.PendingApprovals > 0 {
			pendingTag = fmt.Sprintf(" · %d pending", sess.PendingApprovals)
		}
		fmt.Fprintf(&b, "%d. **%s**%s · `@%s` · %d msgs%s · %s\n",
			i+1, title, currentTag, agent, sess.MessageCount,
			pendingTag, formatSessionTimestamp(sess.UpdatedAt))
	}
	b.WriteString("\nUse `/resume` to open the session picker, or `/resume <id|number|title|latest>`.")
	a.state.AppendMessage(RoleSystem, strings.TrimSpace(b.String()))
}

func formatSessionTimestamp(ts time.Time) string {
	if ts.IsZero() {
		return "unknown"
	}
	return ts.Local().Format("2006-01-02 15:04")
}

func (a *TUIAdapter) handleResumeCommand(ctx context.Context, arg string) {
	if a.gw == nil {
		a.state.AppendMessage(RoleError, "Gateway not attached.")
		return
	}
	target := strings.TrimSpace(arg)
	if target == "" {
		a.openResumePicker(ctx)
		return
	}
	if err := a.resumeTarget(ctx, target); err != nil {
		a.reportResumeError(err)
	}
}

func (a *TUIAdapter) openResumePicker(ctx context.Context) {
	sessions, err := a.listResumeSessions(ctx, "")
	if err != nil {
		a.state.AppendMessage(RoleError, fmt.Sprintf("Failed to list sessions: %v", err))
		a.state.AppendLog("ERROR", err.Error(), true)
		return
	}
	if len(sessions) == 0 {
		a.state.AppendMessage(RoleSystem, "No saved sessions found yet. Send a prompt first, then use `/resume` to switch sessions.")
		return
	}
	a.state.OpenResumePane(sessions)
	a.state.AppendLog("SYS", fmt.Sprintf("Resume mode: %d session(s) available", len(sessions)), false)
}

func (a *TUIAdapter) moveResumeSelection(delta int) {
	a.state.MoveSessionSelection(delta)
}

func (a *TUIAdapter) resumeSelectedSession(ctx context.Context) {
	a.state.mu.Lock()
	var target gateway.SessionInfo
	if len(a.state.ResumeSessions) > 0 &&
		a.state.SelectedSession >= 0 &&
		a.state.SelectedSession < len(a.state.ResumeSessions) {
		target = a.state.ResumeSessions[a.state.SelectedSession]
	}
	a.state.ShowResumePane = false
	a.state.ResumeSessions = nil
	a.state.SelectedSession = 0
	a.state.mu.Unlock()

	if target.SessionID == "" {
		return
	}
	if err := a.switchToSession(ctx, target.SessionID); err != nil {
		a.reportResumeError(err)
	}
}

func (a *TUIAdapter) listResumeSessions(ctx context.Context, query string) ([]gateway.SessionInfo, error) {
	if a.gw == nil {
		return nil, gateway.ErrSessionManagementUnavailable
	}
	all, err := a.gw.ListSessions(ctx, gateway.SessionListFilter{
		Query: strings.TrimSpace(query),
		Limit: tuiSessionListLimit,
	})
	if err != nil {
		return nil, err
	}
	// Empty sessions are never surfaced or kept as tabs.
	nonEmpty := make([]gateway.SessionInfo, 0, len(all))
	for _, sess := range all {
		if sess.MessageCount <= 0 && !sess.HasInFlightTurn && sess.PendingApprovals == 0 {
			continue
		}
		nonEmpty = append(nonEmpty, sess)
	}
	return nonEmpty, nil
}

func (a *TUIAdapter) resumeTarget(ctx context.Context, target string) error {
	clean := strings.TrimSpace(target)
	if strings.EqualFold(clean, "latest") || strings.EqualFold(clean, "last") {
		return a.resumeLatestSession(ctx)
	}

	if idx, ok := parseResumeIndex(clean); ok {
		sessions, err := a.listResumeSessions(ctx, "")
		if err != nil {
			return err
		}
		if idx < 1 || idx > len(sessions) {
			return fmt.Errorf("session number %d is out of range (1-%d)", idx, len(sessions))
		}
		return a.switchToSession(ctx, sessions[idx-1].SessionID)
	}

	if err := a.switchToSession(ctx, clean); err == nil {
		return nil
	} else if !errors.Is(err, gateway.ErrSessionNotFound) {
		return err
	}

	sessions, err := a.listResumeSessions(ctx, "")
	if err != nil {
		return err
	}
	matches := matchResumeSessions(sessions, clean)
	if len(matches) == 1 {
		return a.switchToSession(ctx, matches[0].SessionID)
	}
	if len(matches) == 0 {
		return fmt.Errorf("session %q not found. Use `/sessions` to inspect saved sessions", clean)
	}
	return fmt.Errorf("session %q is ambiguous; matches: %s", clean, describeSessionMatches(matches))
}

func parseResumeIndex(raw string) (int, bool) {
	clean := strings.TrimPrefix(strings.TrimSpace(raw), "#")
	if clean == "" {
		return 0, false
	}
	idx, err := strconv.Atoi(clean)
	if err != nil || idx < 1 {
		return 0, false
	}
	return idx, true
}

func matchResumeSessions(sessions []gateway.SessionInfo, query string) []gateway.SessionInfo {
	needle := strings.ToLower(strings.TrimSpace(query))
	if needle == "" {
		return nil
	}
	var exact []gateway.SessionInfo
	var fuzzy []gateway.SessionInfo
	seen := make(map[string]bool)
	for _, sess := range sessions {
		if seen[sess.SessionID] {
			continue
		}
		id := strings.ToLower(sess.SessionID)
		title := strings.ToLower(strings.TrimSpace(sess.Title))
		switch {
		case title == needle:
			exact = append(exact, sess)
			seen[sess.SessionID] = true
		case strings.HasPrefix(id, needle) || strings.Contains(title, needle):
			fuzzy = append(fuzzy, sess)
			seen[sess.SessionID] = true
		}
	}
	if len(exact) > 0 {
		return exact
	}
	return fuzzy
}

func describeSessionMatches(matches []gateway.SessionInfo) string {
	limit := len(matches)
	if limit > 3 {
		limit = 3
	}
	parts := make([]string, 0, limit)
	for i := 0; i < limit; i++ {
		title := strings.TrimSpace(matches[i].Title)
		if title == "" {
			title = "Untitled"
		}
		parts = append(parts, fmt.Sprintf("**%s**", title))
	}
	return strings.Join(parts, ", ")
}

func (a *TUIAdapter) resumeLatestSession(ctx context.Context) error {
	if a.gw == nil {
		return gateway.ErrSessionManagementUnavailable
	}
	res, err := a.gw.ResumeLatestSession(ctx, tuiSessionUserID, gateway.ClientTypeCLI, tuiResumeHistoryLimit)
	if err != nil {
		if errors.Is(err, gateway.ErrSessionNotFound) {
			return errors.New("no saved CLI sessions found to resume")
		}
		return err
	}
	a.applySessionSwitch(ctx, res)
	return nil
}

func (a *TUIAdapter) switchToSession(ctx context.Context, targetID string) error {
	if a.gw == nil {
		return gateway.ErrSessionManagementUnavailable
	}
	res, err := a.gw.SwitchSession(ctx, gateway.SwitchSessionRequest{
		SessionID:       strings.TrimSpace(targetID),
		UserID:          tuiSessionUserID,
		Channel:         gateway.ClientTypeCLI,
		HistoryLimit:    tuiResumeHistoryLimit,
		RestoreArchived: true,
	})
	if err != nil {
		return err
	}
	a.applySessionSwitch(ctx, res)
	return nil
}
