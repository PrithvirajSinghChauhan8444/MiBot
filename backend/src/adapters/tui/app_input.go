package tui

import (
	"strings"

	tea "github.com/charmbracelet/bubbletea"
)

func (m *appModel) handleKey(msg tea.KeyMsg) (tea.Model, tea.Cmd) {
	m.toast = ""
	// Ctrl+C is the global cancel / quit gesture.
	if msg.String() == "ctrl+c" {
		if m.overlay != overlayNone {
			return m.closeOverlay(), nil
		}
		shouldExit := m.a.handleCtrlC()
		m.clearSecretState()
		if shouldExit {
			return m, tea.Quit
		}
		m.syncTextareaFromState()
		m.a.triggerRedraw()
		return m, m.ta.Focus()
	}

	if msg.String() == "ctrl+d" && m.overlay == overlayNone && !m.secretActive && strings.TrimSpace(m.ta.Value()) == "" {
		return m, tea.Quit
	}

	if m.overlay != overlayNone {
		return m.handleOverlayKey(msg)
	}

	if m.secretActive {
		return m.handleSecretKey(msg)
	}

	// Global menu shortcuts.
	switch msg.String() {
	case "shift+tab":
		return m.openOverlay(overlayAgents)
	case "ctrl+p":
		return m.openOverlay(overlayPalette)
	case "ctrl+s":
		return m.openOverlay(overlaySessions)
	case "ctrl+o", "ctrl+l":
		return m.openOverlay(overlayLogs)
	case "ctrl+e":
		return m.openOverlay(overlayMails)
	case "ctrl+r":
		return m.openOverlay(overlayHistory)
	case "ctrl+space", "f2":
		m.a.handleVoiceHotkey(m.ctx)
		return m, nil
	case "ctrl+y":
		return m, m.copyLastResponse()
	case "?":
		if strings.TrimSpace(m.ta.Value()) == "" {
			return m.openOverlay(overlayHelp)
		}
	}

	switch msg.String() {
	case "esc":
		m.a.state.mu.Lock()
		if m.a.state.IsSuggestVisible {
			m.a.state.IsSuggestVisible = false
			m.a.state.SuggestNavigated = false
		}
		m.a.state.mu.Unlock()
		return m, nil

	case "tab":
		if m.suggestionsVisible() {
			m.syncStateFromTextarea()
			m.a.acceptCurrentSuggestion()
			m.syncTextareaFromState()
			m.a.triggerRedraw()
		}
		return m, nil

	case "enter", "shift+enter", "alt+enter":
		if msg.String() != "enter" {
			m.ta.InsertString("\n")
			m.syncStateFromTextarea()
			m.resizeComposer()
			return m, nil
		}
		return m.submitComposer()

	case "up":
		if m.suggestionsVisible() {
			m.moveSuggestion(-1)
			return m, nil
		}
		if m.ta.Line() == 0 && m.navigateHistoryUi(-1) {
			return m, nil
		}

	case "down":
		if m.suggestionsVisible() {
			m.moveSuggestion(1)
			return m, nil
		}
		if m.ta.Line() == m.ta.LineCount()-1 && m.navigateHistoryUi(1) {
			return m, nil
		}

	case "pgup":
		m.vp.PageUp()
		m.followBottom = m.vp.AtBottom()
		return m, nil
	case "pgdown":
		m.vp.PageDown()
		m.followBottom = m.vp.AtBottom()
		return m, nil
	case "ctrl+u", "ctrl+k": // ensure composer shortcuts remain available
	}

	// Approval hotkeys when the prompt is empty.
	if runes := msg.Runes; len(runes) == 1 && strings.TrimSpace(m.ta.Value()) == "" {
		if m.a.tryHandleHITLHotkey(m.ctx, runes[0]) {
			m.a.triggerRedraw()
			return m, nil
		}
	}

	var cmd tea.Cmd
	m.ta, cmd = m.ta.Update(msg)
	m.syncStateFromTextarea()
	m.resizeComposer()
	return m, cmd
}

func (m *appModel) submitComposer() (tea.Model, tea.Cmd) {
	m.syncStateFromTextarea()
	m.a.state.mu.Lock()
	suggestVisible := m.a.state.IsSuggestVisible && len(m.a.state.Suggestions) > 0
	selected := SuggestionItem{}
	exact := false
	if suggestVisible {
		selected = m.a.state.Suggestions[m.a.state.SelectedSuggest]
		exact = strings.EqualFold(m.a.state.ActivePrefix, selected.Token)
	}
	navigated := m.a.state.SuggestNavigated
	pending := m.a.state.PendingHITL
	empty := strings.TrimSpace(string(m.a.state.InputBuffer)) == ""
	m.a.state.mu.Unlock()

	if suggestVisible && (navigated || !exact) {
		m.a.acceptCurrentSuggestion()
		m.syncTextareaFromState()
		m.a.triggerRedraw()
		return m, nil
	}
	if pending != nil && !pending.RequiresSecret && empty {
		m.a.tryHandleHITLHotkey(m.ctx, 'y')
		return m, nil
	}

	prompt := strings.TrimSpace(m.ta.Value())
	if prompt == "" {
		return m, nil
	}
	if cmd := m.handleOverlayCommand(prompt); cmd != nil {
		m.ta.Reset()
		m.ta.CursorEnd()
		m.syncStateFromTextarea()
		m.resizeComposer()
		return m, cmd
	}

	beforeSession := m.a.currentSessionID()
	quit := m.a.handleEnter(m.ctx)
	if m.a.currentSessionID() != beforeSession {
		m.openCurrentTab()
		m.resetForSessionChange()
	} else {
		m.syncTextareaFromState()
		m.resizeComposer()
		m.maybePersistHistory()
	}
	m.a.triggerRedraw()
	if quit {
		return m, tea.Quit
	}
	return m, nil
}

// handleOverlayCommand routes menu-oriented slash commands to overlays.
func (m *appModel) handleOverlayCommand(prompt string) tea.Cmd {
	lower := strings.ToLower(prompt)
	switch lower {
	case "/help":
		m.a.recordHistoryInput(prompt)
		_, cmd := m.openOverlay(overlayHelp)
		return cmd
	case "/mails", "/mail", "/inbox":
		m.a.recordHistoryInput(prompt)
		_, cmd := m.openOverlay(overlayMails)
		return cmd
	case "/mails close", "/mail close":
		m.a.recordHistoryInput(prompt)
		return func() tea.Msg { return refreshMsg{} }
	case "/resume":
		if m.a.gw == nil {
			return nil
		}
		m.a.recordHistoryInput(prompt)
		_, cmd := m.openOverlay(overlaySessions)
		return cmd
	case "/logs":
		m.a.recordHistoryInput(prompt)
		_, cmd := m.openOverlay(overlayLogs)
		return cmd
	case "/theme":
		m.a.recordHistoryInput(prompt)
		_, cmd := m.openOverlay(overlayThemes)
		return cmd
	case "/history":
		m.a.recordHistoryInput(prompt)
		_, cmd := m.openOverlay(overlayHistory)
		return cmd
	}
	return nil
}

func (m *appModel) syncStateFromTextarea() {
	value := m.ta.Value()
	m.a.state.mu.Lock()
	m.a.state.InputBuffer = []rune(value)
	m.a.state.CursorPos = len(m.a.state.InputBuffer)
	m.a.state.mu.Unlock()
	m.a.updateSuggestions()
}

func (m *appModel) syncTextareaFromState() {
	m.a.state.mu.Lock()
	value := string(m.a.state.InputBuffer)
	m.a.state.mu.Unlock()
	if m.ta.Value() != value {
		m.ta.SetValue(value)
		m.ta.CursorEnd()
	}
}

func (m *appModel) resizeComposer() {
	h := m.ta.LineCount()
	if h < 1 {
		h = 1
	}
	if h > 6 {
		h = 6
	}
	if m.ta.Height() != h {
		m.ta.SetHeight(h)
	}
}

func (m *appModel) suggestionsVisible() bool {
	m.a.state.mu.Lock()
	defer m.a.state.mu.Unlock()
	return m.a.state.IsSuggestVisible && len(m.a.state.Suggestions) > 0
}

func (m *appModel) moveSuggestion(delta int) {
	m.a.state.mu.Lock()
	defer m.a.state.mu.Unlock()
	count := len(m.a.state.Suggestions)
	if count == 0 {
		return
	}
	next := m.a.state.SelectedSuggest + delta
	if next < 0 {
		next = 0
	}
	if next >= count {
		next = count - 1
	}
	m.a.state.SelectedSuggest = next
	m.a.state.SuggestNavigated = true
}

func (m *appModel) navigateHistoryUi(delta int) bool {
	m.a.state.mu.Lock()
	history := append([]string(nil), m.a.state.History...)
	m.a.state.mu.Unlock()
	if len(history) == 0 {
		return false
	}
	if !m.histBrowsing {
		if delta > 0 {
			return false
		}
		m.draft = m.ta.Value()
		m.histBrowsing = true
		m.histIndex = 0
	} else {
		if delta < 0 {
			m.histIndex++
		} else {
			m.histIndex--
		}
		if m.histIndex < 0 {
			m.histBrowsing = false
			m.histIndex = 0
			m.ta.SetValue(m.draft)
			m.ta.CursorEnd()
			m.syncStateFromTextarea()
			m.resizeComposer()
			return true
		}
		if m.histIndex >= len(history) {
			m.histIndex = len(history) - 1
		}
	}
	m.ta.SetValue(history[len(history)-1-m.histIndex])
	m.ta.CursorEnd()
	m.syncStateFromTextarea()
	m.resizeComposer()
	return true
}

func (m *appModel) maybePersistHistory() {
	m.a.state.mu.Lock()
	history := append([]string(nil), m.a.state.History...)
	sessionID := m.a.currentSessionID()
	m.a.state.mu.Unlock()
	if err := saveHistory(sessionID, history); err != nil {
		m.a.state.AppendLog("WARN", "Failed to persist history: "+err.Error(), true)
	}
}
