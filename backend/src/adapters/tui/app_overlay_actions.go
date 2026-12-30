package tui

import (
	"strconv"
	"strings"

	tea "github.com/charmbracelet/bubbletea"
)

func (m *appModel) handleOverlayKey(msg tea.KeyMsg) (tea.Model, tea.Cmd) {
	key := msg.String()

	if key == "esc" {
		if m.overlay == overlayMails && m.mailDetail {
			m.mailDetail = false
			m.mailDetailRows = nil
			m.ovScroll = 0
			m.ovSelectable = true
			m.rebuildOverlayRows()
			return m, m.ovFilter.Focus()
		}
		if m.overlay == overlaySessions && m.sessionDeleteID != "" {
			m.sessionDeleteID = ""
			return m, nil
		}
		if m.overlay == overlaySessions && m.sessionRenaming {
			m.cancelSessionRename()
			return m, nil
		}
		return m.closeOverlay(), nil
	}

	if m.overlay == overlaySessions {
		if m.sessionDeleteID != "" {
			return m.handleSessionDeleteKey(msg)
		}
		if m.sessionRenaming {
			if key == "enter" {
				return m.commitSessionRename()
			}
			var cmd tea.Cmd
			m.ovFilter, cmd = m.ovFilter.Update(msg)
			return m, cmd
		}
		switch key {
		case "ctrl+n":
			return m.newSessionAsync()
		case "ctrl+r":
			m.beginSessionRename()
			return m, nil
		case "ctrl+d":
			if m.ovSel >= 0 && m.ovSel < len(m.ovRows) {
				m.sessionDeleteID = m.ovRows[m.ovSel].ID
				m.ta.Blur()
				return m, nil
			}
			return m, nil
		}
	}

	if key == "enter" {
		return m.activateOverlay()
	}

	switch key {
	case "up":
		m.moveOverlaySelection(-1)
		return m, nil
	case "down":
		m.moveOverlaySelection(1)
		return m, nil
	case "pgup":
		m.moveOverlaySelection(-10)
		return m, nil
	case "pgdown":
		m.moveOverlaySelection(10)
		return m, nil
	case "home":
		if m.ovSelectable {
			m.ovSel = 0
		} else {
			m.ovScroll = 0
		}
		return m, nil
	case "end":
		if m.ovSelectable {
			m.ovSel = len(m.ovRows) - 1
		} else {
			m.ovScroll = 1 << 30
		}
		return m, nil
	}

	if m.overlayFilterVisible() {
		var cmd tea.Cmd
		m.ovFilter, cmd = m.ovFilter.Update(msg)
		m.ovSel = 0
		m.ovScroll = 0
		m.rebuildOverlayRows()
		return m, cmd
	}
	return m, nil
}

func (m *appModel) moveOverlaySelection(delta int) {
	if m.ovSelectable {
		if len(m.ovRows) == 0 {
			return
		}
		step := 1
		if delta < 0 {
			step = -1
		}
		count := delta
		if count < 0 {
			count = -count
		}
		for n := 0; n < count; n++ {
			next := m.ovSel
			for steps := 0; steps < len(m.ovRows); steps++ {
				next += step
				if next < 0 {
					next = 0
					break
				}
				if next >= len(m.ovRows) {
					next = len(m.ovRows) - 1
					break
				}
				if !m.ovRows[next].Header {
					break
				}
			}
			m.ovSel = next
		}
		m.ensureSelectableRow(step)
		if m.overlay == overlayMails && !m.mailDetail {
			m.ovScroll = 0
		}
		return
	}
	m.ovScroll += delta
	if m.ovScroll < 0 {
		m.ovScroll = 0
	}
}

func (m *appModel) activateOverlay() (tea.Model, tea.Cmd) {
	if m.ovSelectable && (m.ovSel < 0 || m.ovSel >= len(m.ovRows)) {
		return m, nil
	}
	row := overlayRow{}
	if m.ovSelectable {
		row = m.ovRows[m.ovSel]
		if row.Header {
			return m, nil
		}
	}

	switch m.overlay {
	case overlayPalette:
		if row.ID == "" || row.Header {
			return m, nil
		}
		m.closeOverlay()
		if strings.HasPrefix(row.ID, "act:") {
			return m.handlePaletteAction(strings.TrimPrefix(row.ID, "act:"))
		}
		return m.handlePaletteCommand(strings.TrimPrefix(row.ID, "cmd:"))

	case overlaySessions:
		if row.ID == "" {
			return m, nil
		}
		if row.ID == m.a.currentSessionID() {
			m.closeOverlay()
			m.setToast("Already on this session")
			return m, nil
		}
		m.closeOverlay()
		id := row.ID
		cmd := func() tea.Msg {
			err := m.a.switchToSession(m.ctx, id)
			return opDoneMsg{err: err, notice: "Switched session", sessionChanged: err == nil, switchedID: id}
		}
		return m, cmd

	case overlayThemes:
		m.applyTheme(row.ID)
		m.closeOverlay()
		m.setToast("Theme: " + row.ID)
		return m, nil

	case overlayAgents:
		m.closeOverlay()
		m.a.handleSwitchAgent(row.ID)
		m.setToast("Agent: @" + row.ID)
		m.a.triggerRedraw()
		return m, nil

	case overlayHistory:
		m.closeOverlay()
		m.ta.SetValue(row.ID)
		m.ta.CursorEnd()
		m.syncStateFromTextarea()
		m.resizeComposer()
		return m, m.ta.Focus()

	case overlayMails:
		if m.mailDetail {
			return m, nil
		}
		idx, err := strconv.Atoi(row.ID)
		if err != nil || idx < 0 || idx >= len(m.mails) {
			return m, nil
		}
		m.mailDetail = true
		m.ovSelectable = false
		m.ovScroll = 0
		m.mailDetailRows = m.renderMailDetailRows(m.mails[idx], maxInt(30, m.width-6))
		m.ovFilter.Blur()
		m.rebuildOverlayRows()
		return m, nil

	case overlayLogs:
		m.closeOverlay()
		if row.Detail != "" {
			return m, m.copyText(row.Detail)
		}
		return m, nil

	case overlayHelp:
		return m, nil
	}
	return m, nil
}

func (m *appModel) handlePaletteAction(action string) (tea.Model, tea.Cmd) {
	switch action {
	case "new-session":
		return m.newSessionAsync()
	case "close-session":
		return m.closeSessionAsync(m.a.currentSessionID())
	case "sessions":
		return m.openOverlay(overlaySessions)
	case "agents":
		return m.openOverlay(overlayAgents)
	case "themes":
		return m.openOverlay(overlayThemes)
	case "logs":
		return m.openOverlay(overlayLogs)
	case "mails":
		return m.openOverlay(overlayMails)
	case "history":
		return m.openOverlay(overlayHistory)
	case "help":
		return m.openOverlay(overlayHelp)
	case "voice":
		m.a.handleVoiceHotkey(m.ctx)
		m.a.triggerRedraw()
		return m, nil
	case "copy":
		return m, m.copyLastResponse()
	case "clear":
		m.a.state.ClearMessages()
		m.a.state.AppendLog("SYS", "Conversation viewport cleared", false)
		m.a.triggerRedraw()
		return m, nil
	case "quit":
		return m, tea.Quit
	}
	return m, nil
}

func (m *appModel) handlePaletteCommand(token string) (tea.Model, tea.Cmd) {
	lower := strings.ToLower(token)
	switch lower {
	case "/help":
		return m.openOverlay(overlayHelp)
	case "/sessions", "/resume":
		return m.openOverlay(overlaySessions)
	case "/mails", "/mail", "/inbox":
		return m.openOverlay(overlayMails)
	case "/exit", "/quit":
		return m, tea.Quit
	}
	if commandNeedsArgs(lower) {
		m.ta.SetValue(token + " ")
		m.ta.CursorEnd()
		m.syncStateFromTextarea()
		m.resizeComposer()
		return m, m.ta.Focus()
	}
	a := m.a
	ctx := m.ctx
	return m, func() tea.Msg {
		quit := a.executeSlashCommand(ctx, token)
		return commandDoneMsg{quit: quit}
	}
}

func commandNeedsArgs(token string) bool {
	if strings.HasPrefix(token, "/skill:") {
		return true
	}
	switch token {
	case "/agent", "/daemon", "/switch", "/skill", "/quick", "/standard", "/deep",
		"/extra-deep", "/extreme", "/council", "/curiosity", "/audit", "/persona":
		return true
	}
	return false
}
