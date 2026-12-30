package tui

import (
	"fmt"
	"sort"
	"strconv"
	"strings"

	"assistant/src/gateway/watchers/gmail"
	tea "github.com/charmbracelet/bubbletea"
)

func (m *appModel) overlayFilterVisible() bool {
	switch m.overlay {
	case overlayPalette, overlaySessions, overlayLogs, overlayMails, overlayHistory:
		return true
	}
	return false
}

func (m *appModel) openOverlay(kind overlayKind) (tea.Model, tea.Cmd) {
	m.overlay = kind
	m.ovFilter.Reset()
	m.ovFilter.Prompt = ""
	m.ovFilter.Placeholder = "Filter…"
	m.ovSel = 0
	m.ovScroll = 0
	m.mailDetail = false
	m.sessionRenaming = false
	m.sessionDeleteID = ""
	m.ovSelectable = true

	switch kind {
	case overlayPalette:
		m.ovFilter.Placeholder = "Search commands"
	case overlaySessions:
		m.ovFilter.Placeholder = "Search sessions…"
		m.reloadSessions()
		m.ovFilter.Reset()
		m.ovFilter.Placeholder = "Search sessions…"
	case overlayLogs:
		m.ovFilter.Placeholder = "Search logs…"
	case overlayMails:
		m.ovFilter.Placeholder = "Search mails…"
		m.loadMails()
	case overlayHistory:
		m.ovFilter.Placeholder = "Search history…"
	case overlayAgents:
		m.loadAgentChoices()
	case overlayHelp, overlayThemes:
		m.ovSelectable = kind == overlayThemes
	}

	m.rebuildOverlayRows()
	if kind == overlayLogs && len(m.ovRows) > 0 {
		m.ovSel = len(m.ovRows) - 1
	}

	m.ta.Blur()
	if m.overlayFilterVisible() {
		applyOverlayInputStyles(&m.ovFilter, m.styles)
		return m, m.ovFilter.Focus()
	}
	return m, nil
}

func (m *appModel) closeOverlay() *appModel {
	m.overlay = overlayNone
	m.ovFilter.Blur()
	m.ovRows = nil
	m.ovSel = 0
	m.ovScroll = 0
	m.mailDetail = false
	m.mailDetailRows = nil
	m.sessionRenaming = false
	m.sessionDeleteID = ""
	m.ta.Focus()
	return m
}

func (m *appModel) reloadSessions() {
	sessions, err := m.a.listResumeSessions(m.ctx, "")
	if err != nil {
		m.setToast("Failed to list sessions")
		m.a.state.AppendLog("ERROR", "Failed to list sessions: "+err.Error(), true)
		return
	}
	m.sessions = sessions
}

func (m *appModel) loadMails() {
	m.a.refreshInterceptedMails()
	m.a.state.mu.Lock()
	m.mails = append([]gmail.InterceptedEmail(nil), m.a.state.MailItems...)
	m.a.state.mu.Unlock()
}

func (m *appModel) loadAgentChoices() {
	m.agentChoices = nil
	if m.a.gw == nil {
		return
	}
	catalog, err := m.a.gw.GetAgentCatalog()
	if err != nil {
		m.a.state.AppendLog("ERROR", "Failed to load agent catalog: "+err.Error(), true)
		return
	}
	keys := make([]string, 0, len(catalog.Agents))
	for k := range catalog.Agents {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	for _, k := range keys {
		ag := catalog.Agents[k]
		id := strings.TrimSpace(ag.Identifier)
		if id == "" {
			id = k
		}
		m.agentChoices = append(m.agentChoices, agentChoice{
			ID:      id,
			Name:    ag.DisplayName,
			Model:   ag.AssignedModel,
			Enabled: ag.Enabled,
		})
	}
}

func (m *appModel) rebuildOverlayRows() {
	query := strings.ToLower(strings.TrimSpace(m.ovFilter.Value()))
	var rows []overlayRow

	switch m.overlay {
	case overlayPalette:
		rows = m.buildPaletteRows(query)
	case overlaySessions:
		rows = m.buildSessionRows(query)
	case overlayThemes:
		for _, name := range ThemeNames() {
			meta := ""
			if strings.EqualFold(name, m.theme.Name) {
				meta = "active"
			}
			rows = append(rows, overlayRow{ID: name, Title: name, Meta: meta})
		}
	case overlayAgents:
		for _, ag := range m.agentChoices {
			meta := ag.Model
			if !ag.Enabled {
				meta += " · disabled"
			}
			rows = append(rows, overlayRow{
				ID:     ag.ID,
				Title:  fmt.Sprintf("%s  @%s", ag.Name, ag.ID),
				Detail: meta,
			})
		}
	case overlayLogs:
		m.a.state.mu.Lock()
		entries := append([]LogEntry(nil), m.a.state.Logs...)
		m.a.state.mu.Unlock()
		for _, e := range entries {
			line := fmt.Sprintf("%s [%s] %s", e.Timestamp.Local().Format("15:04:05"), e.Category, e.Message)
			if query != "" && !strings.Contains(strings.ToLower(line), query) {
				continue
			}
			rows = append(rows, overlayRow{ID: line, Title: line, Detail: e.Message})
		}
	case overlayMails:
		if m.mailDetail {
			rows = append([]overlayRow(nil), m.mailDetailRows...)
		} else {
			rows = m.buildMailRows(query)
		}
	case overlayHistory:
		m.a.state.mu.Lock()
		history := append([]string(nil), m.a.state.History...)
		m.a.state.mu.Unlock()
		for i := len(history) - 1; i >= 0; i-- {
			if query != "" && !strings.Contains(strings.ToLower(history[i]), query) {
				continue
			}
			rows = append(rows, overlayRow{ID: history[i], Title: history[i]})
		}
	case overlayHelp:
		rows = m.buildHelpRows()
	}

	m.ovRows = rows
	if m.ovSelectable {
		if m.ovSel >= len(rows) {
			m.ovSel = len(rows) - 1
		}
		if m.ovSel < 0 {
			m.ovSel = 0
		}
		m.ensureSelectableRow(1)
	}
}

func (m *appModel) ensureSelectableRow(direction int) {
	if len(m.ovRows) == 0 {
		m.ovSel = 0
		return
	}
	if m.ovSel < 0 {
		m.ovSel = 0
	}
	if m.ovSel >= len(m.ovRows) {
		m.ovSel = len(m.ovRows) - 1
	}
	if !m.ovRows[m.ovSel].Header {
		return
	}
	if direction >= 0 {
		for i := m.ovSel; i < len(m.ovRows); i++ {
			if !m.ovRows[i].Header {
				m.ovSel = i
				return
			}
		}
	}
	for i := m.ovSel; i >= 0; i-- {
		if !m.ovRows[i].Header {
			m.ovSel = i
			return
		}
	}
}

func (m *appModel) buildPaletteRows(query string) []overlayRow {
	type paletteGroup struct {
		header string
		items  []overlayRow
	}
	commandItems := make([]overlayRow, 0, 32)
	if m.a.engine != nil {
		for _, item := range m.a.engine.commands {
			commandItems = append(commandItems, overlayRow{
				ID:     "cmd:" + item.Token,
				Title:  item.Token,
				Detail: item.Description,
			})
		}
	}
	groups := []paletteGroup{
		{header: "Suggested", items: []overlayRow{
			{ID: "act:sessions", Title: "Switch session…", Detail: "Search and resume saved sessions", Shortcut: "ctrl+s"},
			{ID: "act:new-session", Title: "New session", Detail: "Start a fresh home screen"},
			{ID: "act:agents", Title: "Switch agent…", Detail: "Change the active agent for this session", Shortcut: "shift+tab"},
			{ID: "act:themes", Title: "Theme…", Detail: "Change the color theme"},
			{ID: "act:close-session", Title: "Close current tab", Detail: "Close the active session tab"},
		}},
		{header: "Prompt", items: []overlayRow{
			{ID: "act:copy", Title: "Copy last response", Detail: "Copy the latest assistant reply to clipboard", Shortcut: "ctrl+y"},
			{ID: "act:voice", Title: "Voice push-to-talk", Detail: "Toggle voice capture", Shortcut: "ctrl+space"},
			{ID: "act:clear", Title: "Clear conversation", Detail: "Clear the visible conversation"},
			{ID: "act:help", Title: "Help & shortcuts", Detail: "Open the help dialog", Shortcut: "?"},
		}},
		{header: "Session", items: []overlayRow{
			{ID: "act:mails", Title: "Intercepted mails", Detail: "Review emails intercepted by the watcher", Shortcut: "ctrl+e"},
			{ID: "act:logs", Title: "Logs (dev)", Detail: "View tool telemetry and system logs", Shortcut: "ctrl+o"},
			{ID: "act:history", Title: "Prompt history", Detail: "Search and reuse previous prompts", Shortcut: "ctrl+r"},
			{ID: "act:quit", Title: "Quit", Detail: "Exit the TUI"},
		}},
		{header: "Commands", items: commandItems},
	}

	if query != "" {
		var out []overlayRow
		for _, group := range groups {
			for _, it := range group.items {
				hay := strings.ToLower(it.Title + " " + it.Detail + " " + it.Shortcut)
				if strings.Contains(hay, query) {
					out = append(out, it)
				}
			}
		}
		return out
	}

	var rows []overlayRow
	for gi, group := range groups {
		if len(group.items) == 0 {
			continue
		}
		if gi > 0 {
			rows = append(rows, overlayRow{Header: true})
		}
		rows = append(rows, overlayRow{Title: group.header, Header: true})
		rows = append(rows, group.items...)
	}
	return rows
}

func (m *appModel) buildSessionRows(query string) []overlayRow {
	currentID := m.a.currentSessionID()
	var rows []overlayRow
	for _, sess := range m.sessions {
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
		if sess.HasInFlightTurn {
			meta += " · running"
		}
		if !sess.UpdatedAt.IsZero() {
			meta += " · " + sess.UpdatedAt.Local().Format("Jan 02 15:04")
		}
		if sess.SessionID == currentID {
			meta += " · current"
		}
		if query != "" && !strings.Contains(strings.ToLower(title+" "+agent), query) {
			continue
		}
		rows = append(rows, overlayRow{ID: sess.SessionID, Title: title, Detail: meta})
	}
	return rows
}

func (m *appModel) buildMailRows(query string) []overlayRow {
	var rows []overlayRow
	for i, item := range m.mails {
		ts := item.InterceptedAt
		if ts.IsZero() {
			ts = item.Date
		}
		kind := "[EXT]"
		if item.SelfMail {
			kind = "[SELF]"
		}
		subj := strings.TrimSpace(item.Subject)
		if subj == "" {
			subj = "(No Subject)"
		}
		from := strings.TrimSpace(item.From)
		if from == "" {
			from = "unknown"
		}
		title := fmt.Sprintf("%s %s %s — %s", ts.Local().Format("15:04"), kind, from, subj)
		if query != "" && !strings.Contains(strings.ToLower(title), query) {
			continue
		}
		rows = append(rows, overlayRow{
			ID:     strconv.Itoa(i),
			Title:  title,
			Detail: strings.TrimSpace(item.Account),
		})
	}
	return rows
}
