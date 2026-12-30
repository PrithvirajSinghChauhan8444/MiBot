package tui

import (
	"encoding/base64"
	"fmt"
	"strings"

	tea "github.com/charmbracelet/bubbletea"
)

func (m *appModel) copyLastResponse() tea.Cmd {
	m.a.state.mu.Lock()
	var text string
	for i := len(m.a.state.Messages) - 1; i >= 0; i-- {
		if m.a.state.Messages[i].Role == RoleAssistant {
			text = m.a.state.Messages[i].Content
			break
		}
	}
	if text == "" {
		text = strings.TrimSpace(m.a.state.ActiveResponse.String())
	}
	m.a.state.mu.Unlock()
	if text == "" {
		m.setToast("Nothing to copy yet")
		return nil
	}
	return m.copyText(text)
}

func (m *appModel) copyText(text string) tea.Cmd {
	encoded := base64.StdEncoding.EncodeToString([]byte(text))
	return func() tea.Msg {
		fmt.Fprintf(m.a.out, "\x1b]52;c;%s\x07", encoded)
		return clipboardDoneMsg{}
	}
}

func (m *appModel) clearSecretState() {
	if !m.secretActive {
		return
	}
	m.secretActive = false
	m.secret.Reset()
	m.secret.Blur()
	m.a.state.mu.Lock()
	if m.a.state.PendingHITL != nil {
		m.a.state.resetSecretInputLocked()
	}
	m.a.state.mu.Unlock()
}

func (m *appModel) handleSecretKey(msg tea.KeyMsg) (tea.Model, tea.Cmd) {
	switch msg.String() {
	case "esc":
		m.a.state.mu.Lock()
		pending := m.a.state.PendingHITL
		m.a.state.PendingHITL = nil
		m.a.state.resetSecretInputLocked()
		m.a.state.mu.Unlock()
		m.clearSecretState()
		if pending != nil {
			m.a.submitHITLResponse(m.ctx, pending, false, "")
		}
		m.a.triggerRedraw()
		return m, m.ta.Focus()
	case "enter":
		secret := strings.TrimSpace(m.secret.Value())
		if secret == "" {
			return m, nil
		}
		m.a.state.mu.Lock()
		pending := m.a.state.PendingHITL
		m.a.state.PendingHITL = nil
		m.a.state.resetSecretInputLocked()
		m.a.state.mu.Unlock()
		m.secretActive = false
		m.secret.Reset()
		m.secret.Blur()
		if pending != nil {
			m.a.submitHITLResponse(m.ctx, pending, true, secret)
		}
		m.a.triggerRedraw()
		return m, m.ta.Focus()
	}
	var cmd tea.Cmd
	m.secret, cmd = m.secret.Update(msg)
	return m, cmd
}

// View returns the rendered frame.
