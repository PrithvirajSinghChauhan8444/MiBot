package tui

import (
	"strings"

	"assistant/src/gateway/watchers/gmail"
	tea "github.com/charmbracelet/bubbletea"
)

func (m *appModel) newSessionAsync() (tea.Model, tea.Cmd) {
	m.closeOverlay()
	m.a.state.mu.Lock()
	empty := len(m.a.state.Messages) == 0
	m.a.state.mu.Unlock()
	if m.a.isDraftSession() && empty {
		// Reuse the current empty home tab instead of stacking empty tabs.
		oldID := m.a.currentSessionID()
		m.a.startDraftSession()
		newTab := openTab{SessionID: m.a.currentSessionID(), Title: "New chat"}
		if idx := m.findTabIndex(oldID); idx >= 0 {
			m.openTabs[idx] = newTab
		} else {
			m.ensureOpenTab(newTab.SessionID, newTab.Title)
		}
		m.resetForSessionChange()
		return m, nil
	}
	m.a.startDraftSession()
	m.ensureOpenTab(m.a.currentSessionID(), "New chat")
	m.resetForSessionChange()
	return m, nil
}

func (m *appModel) closeSessionAsync(id string) (tea.Model, tea.Cmd) {
	if id == "" {
		id = m.a.currentSessionID()
	}
	idx := m.findTabIndex(id)
	if idx < 0 {
		return m, nil
	}
	if id != m.a.currentSessionID() {
		// Closing an inactive tab only removes it; active session is untouched.
		m.openTabs = append(m.openTabs[:idx], m.openTabs[idx+1:]...)
		return m, nil
	}
	if len(m.openTabs) <= 1 {
		m.a.startDraftSession()
		newTab := openTab{SessionID: m.a.currentSessionID(), Title: "New chat"}
		if len(m.openTabs) == 1 {
			m.openTabs[0] = newTab
		} else {
			m.openTabs = []openTab{newTab}
		}
		m.resetForSessionChange()
		return m, nil
	}
	nextIdx := idx - 1
	if nextIdx < 0 {
		nextIdx = 1
	}
	next := m.openTabs[nextIdx]
	m.openTabs = append(m.openTabs[:idx], m.openTabs[idx+1:]...)
	m.closeOverlay()
	cmd := func() tea.Msg {
		err := m.a.switchToSession(m.ctx, next.SessionID)
		return opDoneMsg{err: err, sessionChanged: err == nil, switchedID: next.SessionID}
	}
	return m, cmd
}

// openCurrentTab records the current session as a tab at the end when it is not open yet.
func (m *appModel) openCurrentTab() {
	m.a.state.mu.Lock()
	title := m.a.state.SessionTitle
	m.a.state.mu.Unlock()
	m.ensureOpenTab(m.a.currentSessionID(), title)
	m.syncCurrentTabTitle()
}

// resetForSessionChange clears transient view state after a new/switched/closed session.
func (m *appModel) resetForSessionChange() {
	m.closeOverlay()
	m.ta.Reset()
	m.ta.CursorEnd()
	m.syncTextareaFromState()
	m.resizeComposer()
	m.histBrowsing = false
	m.histIndex = 0
	m.draft = ""
	m.followBottom = true
	m.wasGenerating = false
	m.secretActive = false
	m.secret.Reset()
	m.secret.Blur()
	m.ovRows = nil
	m.ovSel = 0
	m.ovScroll = 0
	m.hoverTabID = ""
	m.ta.Focus()
}

func (m *appModel) beginSessionRename() {
	if m.ovSel < 0 || m.ovSel >= len(m.ovRows) {
		return
	}
	row := m.ovRows[m.ovSel]
	m.sessionRenaming = true
	m.sessionRenameID = row.ID
	m.ovFilter.Prompt = ""
	m.ovFilter.Placeholder = "Rename session"
	m.ovFilter.SetValue(row.Title)
	m.ovFilter.CursorEnd()
	m.ovFilter.Focus()
}

func (m *appModel) cancelSessionRename() {
	m.sessionRenaming = false
	m.sessionRenameID = ""
	m.ovFilter.Prompt = ""
	m.ovFilter.Placeholder = "Search sessions…"
	m.ovFilter.Reset()
	m.ovFilter.Focus()
	m.rebuildOverlayRows()
}

func (m *appModel) commitSessionRename() (tea.Model, tea.Cmd) {
	title := strings.TrimSpace(m.ovFilter.Value())
	id := m.sessionRenameID
	m.sessionRenaming = false
	m.sessionRenameID = ""
	m.ovFilter.Prompt = ""
	m.ovFilter.Placeholder = "Search sessions…"
	m.ovFilter.Reset()
	if title == "" || m.a.gw == nil {
		m.ovFilter.Focus()
		m.rebuildOverlayRows()
		return m, nil
	}
	if _, err := m.a.gw.RenameSession(m.ctx, id, title); err != nil {
		m.a.state.AppendLog("ERROR", "Failed to rename session: "+err.Error(), true)
		m.setToast("Rename failed")
	} else {
		m.setToast("Session renamed")
	}
	m.reloadSessions()
	m.ovFilter.Focus()
	m.rebuildOverlayRows()
	return m, nil
}

func (m *appModel) handleSessionDeleteKey(msg tea.KeyMsg) (tea.Model, tea.Cmd) {
	key := strings.ToLower(msg.String())
	id := m.sessionDeleteID
	if key != "y" {
		m.sessionDeleteID = ""
		return m, nil
	}
	m.sessionDeleteID = ""
	if m.a.gw == nil || id == "" {
		return m, nil
	}
	current := m.a.currentSessionID()
	if err := m.a.gw.DeleteSession(m.ctx, id); err != nil {
		m.a.state.AppendLog("ERROR", "Failed to delete session: "+err.Error(), true)
		m.setToast("Delete failed")
		return m, nil
	}
	m.setToast("Session deleted")
	if idx := m.findTabIndex(id); idx >= 0 {
		m.openTabs = append(m.openTabs[:idx], m.openTabs[idx+1:]...)
	}
	if id == current {
		m.a.startDraftSession()
		m.ensureOpenTab(m.a.currentSessionID(), "New chat")
		m.resetForSessionChange()
		return m, nil
	}
	m.reloadSessions()
	m.rebuildOverlayRows()
	return m, nil
}

func (m *appModel) handleMouse(msg tea.MouseMsg) (tea.Model, tea.Cmd) {
	if msg.Action == tea.MouseActionMotion {
		hover := ""
		if msg.Y == 0 {
			for _, hit := range m.tabHits {
				if hit.id == newSessionTabID {
					continue
				}
				if msg.X >= hit.start && msg.X < hit.end {
					hover = hit.id
					break
				}
			}
		}
		m.hoverTabID = hover
		return m, nil
	}
	switch msg.Button {
	case tea.MouseButtonWheelUp:
		if m.overlay != overlayNone {
			if m.ovSelectable {
				m.moveOverlaySelection(-1)
			} else {
				m.ovScroll -= 3
				if m.ovScroll < 0 {
					m.ovScroll = 0
				}
			}
			return m, nil
		}
		m.vp.ScrollUp(3)
		m.followBottom = m.vp.AtBottom()
		return m, nil
	case tea.MouseButtonWheelDown:
		if m.overlay != overlayNone {
			if m.ovSelectable {
				m.moveOverlaySelection(1)
			} else {
				m.ovScroll += 3
			}
			return m, nil
		}
		m.vp.ScrollDown(3)
		m.followBottom = m.vp.AtBottom()
		return m, nil
	case tea.MouseButtonLeft:
		if msg.Action != tea.MouseActionPress {
			return m, nil
		}
		if m.overlay != overlayNone && msg.Y == m.ovCloseY && msg.X >= m.ovCloseStart && msg.X <= m.ovCloseEnd {
			return m.closeOverlay(), nil
		}
		if msg.Y == 0 && len(m.tabCloseHits) > 0 {
			for _, hit := range m.tabCloseHits {
				if msg.X >= hit.start && msg.X < hit.end {
					return m.closeSessionAsync(hit.id)
				}
			}
		}
		if msg.Y == 0 && len(m.tabHits) > 0 {
			for _, hit := range m.tabHits {
				if msg.X < hit.start || msg.X >= hit.end {
					continue
				}
				if hit.id == newSessionTabID {
					return m.newSessionAsync()
				}
				if hit.id == "" || hit.id == m.a.currentSessionID() {
					return m, nil
				}
				if m.overlay != overlayNone {
					m.closeOverlay()
				}
				id := hit.id
				cmd := func() tea.Msg {
					err := m.a.switchToSession(m.ctx, id)
					return opDoneMsg{err: err, notice: "Switched session", sessionChanged: err == nil, switchedID: id}
				}
				return m, cmd
			}
			return m, nil
		}
		if m.overlay == overlayNone {
			return m, nil
		}
		rowIndex := m.ovVisibleStart + (msg.Y - m.ovContentTop)
		if rowIndex < 0 || rowIndex >= len(m.ovRows) || !m.ovSelectable {
			return m, nil
		}
		if m.ovRows[rowIndex].Header {
			return m, nil
		}
		if m.overlay == overlayLogs {
			m.ovSel = rowIndex
			return m, nil
		}
		m.ovSel = rowIndex
		return m.activateOverlay()
	}
	return m, nil
}

func (m *appModel) renderMailDetailRows(item gmail.InterceptedEmail, width int) []overlayRow {
	var rows []overlayRow
	add := func(label, value string) {
		value = strings.TrimSpace(value)
		if value == "" {
			return
		}
		rows = append(rows, overlayRow{Title: m.styles.Muted.Render(label+": ") + m.styles.Text.Render(value)})
	}
	kind := "External (triage)"
	if item.SelfMail {
		kind = "Self-mail (autonomous)"
	}
	add("Account", item.Account)
	add("Type", kind)
	add("From", item.From)
	add("To", item.To)
	add("Subject", item.Subject)
	if !item.Date.IsZero() {
		add("Sent", item.Date.Local().Format("2006-01-02 15:04:05"))
	}
	if !item.InterceptedAt.IsZero() {
		add("Intercepted", item.InterceptedAt.Local().Format("2006-01-02 15:04:05"))
	}
	body := strings.TrimSpace(item.Body)
	if body == "" {
		body = strings.TrimSpace(item.Snippet)
	}
	if body == "" {
		body = "(No body available)"
	}
	rows = append(rows, overlayRow{Title: m.styles.Muted.Render(strings.Repeat("─", minInt(width, 48)))})
	for _, line := range strings.Split(body, "\n") {
		if strings.TrimSpace(line) == "" {
			rows = append(rows, overlayRow{Title: ""})
			continue
		}
		for _, wrapped := range wrapPlain(line, width) {
			rows = append(rows, overlayRow{Title: m.styles.Text.Render(wrapped)})
		}
	}
	return rows
}

func wrapPlain(text string, width int) []string {
	if width < 8 {
		width = 8
	}
	if text == "" {
		return []string{""}
	}
	words := strings.Fields(text)
	if len(words) == 0 {
		return []string{""}
	}
	var lines []string
	cur := ""
	for _, w := range words {
		if cur == "" {
			cur = w
			continue
		}
		if len([]rune(cur))+1+len([]rune(w)) > width {
			lines = append(lines, cur)
			cur = w
			continue
		}
		cur += " " + w
	}
	if cur != "" {
		lines = append(lines, cur)
	}
	return lines
}
