package tui

import (
	"fmt"
	"strings"

	"assistant/src/gateway"
	"github.com/charmbracelet/x/ansi"
)

func renderResumePane(s *UIState, height int) string {
	innerHeight := height - 2
	if innerHeight < 1 {
		innerHeight = 1
	}
	width := s.Width - 4
	if width < 16 {
		width = 16
	}

	total := len(s.ResumeSessions)
	title := fmt.Sprintf("Resume Session (%d)", total)
	badge := ""
	if total > 0 {
		selected := s.SelectedSession
		if selected < 0 {
			selected = 0
		}
		if selected >= total {
			selected = total - 1
		}
		badge = fmt.Sprintf("%d/%d", selected+1, total)
	}

	lines := prepareResumeSessionLines(s.ResumeSessions, s.SessionID, s.SelectedSession, width)
	start := 0
	if s.SelectedSession >= innerHeight {
		start = s.SelectedSession - innerHeight + 1
	}
	if start < 0 {
		start = 0
	}
	end := start + innerHeight
	if end > len(lines) {
		end = len(lines)
	}
	visible := lines[start:end]

	return buildBorderedPane(title, badge, visible, s.Width, height, colorIndigo)
}

func prepareResumeSessionLines(sessions []gateway.SessionInfo, currentID string, selected, width int) []string {
	if len(sessions) == 0 {
		return []string{styleDimText.Render("No saved sessions available.")}
	}
	lines := make([]string, 0, len(sessions))
	for i := range sessions {
		sess := sessions[i]
		idShort := sess.SessionID
		if len(idShort) > 8 {
			idShort = idShort[:8]
		}
		title := strings.TrimSpace(sess.Title)
		if title == "" {
			title = "Untitled"
		}
		agent := strings.TrimSpace(sess.ActiveAgent)
		if agent == "" {
			agent = "auto"
		}
		meta := fmt.Sprintf("@%s · %d msgs", agent, sess.MessageCount)
		if sess.PendingApprovals > 0 {
			meta += fmt.Sprintf(" · %d pending", sess.PendingApprovals)
		}
		if !sess.UpdatedAt.IsZero() {
			meta += " · " + sess.UpdatedAt.Local().Format("Jan 02 15:04")
		}
		if sess.SessionID == currentID {
			meta += " · current"
		}

		prefix := "  "
		if i == selected {
			prefix = "▶ "
		}
		row := fmt.Sprintf("%s%s  %s — %s", prefix, idShort, title, meta)
		if ansi.StringWidth(row) > width {
			row = ansi.Truncate(row, width, "…")
		}
		switch {
		case i == selected:
			lines = append(lines, styleSuggestSel.Width(width).Render(row))
		case sess.SessionID == currentID:
			lines = append(lines, styleAccent.Render(row))
		default:
			lines = append(lines, styleText.Render(row))
		}
	}
	return lines
}
