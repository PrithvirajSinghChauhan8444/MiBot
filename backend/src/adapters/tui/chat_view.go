package tui

import (
	"fmt"
	"strings"

	"github.com/charmbracelet/glamour"
	glamourstyles "github.com/charmbracelet/glamour/styles"
	"github.com/charmbracelet/x/ansi"
)

func (m *appModel) renderChat(width, height int) string {
	m.vp.Width = width
	m.vp.Height = height
	content := strings.Join(m.buildConversationLines(width), "\n")
	m.vp.SetContent(content)
	if m.followBottom {
		m.vp.GotoBottom()
	}
	view := m.vp.View()
	return padLines(view, height, width)
}

func (m *appModel) buildConversationLines(width int) []string {
	m.a.state.mu.Lock()
	messages := append([]ConversationMessage(nil), m.a.state.Messages...)
	active := m.a.state.ActiveResponse.String()
	generating := m.a.state.IsGenerating
	status := m.a.state.StatusMessage
	activities := append([]ActivityItem(nil), m.a.state.Activities...)
	m.a.state.mu.Unlock()

	var lines []string
	appendBlock := func(block []string) {
		if len(block) == 0 {
			return
		}
		if len(lines) > 0 {
			lines = append(lines, "")
		}
		lines = append(lines, block...)
	}

	for i := range messages {
		msg := messages[i]
		block := m.renderMessageBlock(&msg, width, i)
		appendBlock(block)
	}
	if generating || strings.TrimSpace(active) != "" {
		var block []string
		label := m.styles.AsstLabel.Render("◆ assistant")
		if generating {
			label += " " + m.spin.View()
		}
		block = append(block, label)
		if len(activities) > 0 {
			block = append(block, m.activityLines(activities, width)...)
		}
		trimmed := strings.TrimSpace(active)
		if trimmed != "" {
			rendered := m.renderMarkdown(trimmed, width)
			if rendered != "" {
				block = append(block, strings.Split(rendered, "\n")...)
			}
		} else if generating {
			text := status
			if text == "" {
				text = "Working…"
			}
			block = append(block, m.styles.Muted.Render(text))
		}
		appendBlock(block)
	}
	if len(lines) == 0 {
		lines = append(lines, m.styles.Muted.Render("Start a conversation — type below, or press Ctrl+P for the command menu."))
	}
	return lines
}

func (m *appModel) renderMessageBlock(msg *ConversationMessage, width, index int) []string {
	m.a.state.mu.Lock()
	cacheKey := fmt.Sprintf("%s:%d", m.theme.Name, width)
	cached := msg.cachedLines != nil && msg.cachedWidth == width && msg.cachedTheme == cacheKey
	m.a.state.mu.Unlock()
	if cached {
		return msg.cachedLines
	}
	var block []string
	switch msg.Role {
	case RoleUser:
		block = append(block, m.styles.UserLabel.Render("› you"))
		for _, line := range strings.Split(msg.Content, "\n") {
			for _, wrapped := range wrapANSI(line, maxInt(10, width-2)) {
				block = append(block, m.styles.Text.Render(wrapped))
			}
		}
	case RoleAssistant:
		label := "◆ assistant"
		if msg.Agent != "" && msg.Agent != "manager" {
			label = "◆ " + msg.Agent
		}
		block = append(block, m.styles.AsstLabel.Render(label))
		if len(msg.Activities) > 0 {
			block = append(block, m.activityLines(msg.Activities, width)...)
		}
		rendered := m.renderMarkdown(strings.TrimSpace(msg.Content), width)
		if rendered != "" {
			block = append(block, strings.Split(rendered, "\n")...)
		}
	case RoleError:
		block = append(block, m.styles.Error.Bold(true).Render("✖ error"))
		for _, line := range strings.Split(msg.Content, "\n") {
			for _, wrapped := range wrapANSI(line, maxInt(10, width-2)) {
				block = append(block, m.styles.Text.Render(wrapped))
			}
		}
	default:
		rendered := m.renderMarkdown(strings.TrimSpace(msg.Content), width)
		if rendered != "" {
			for _, line := range strings.Split(rendered, "\n") {
				block = append(block, line)
			}
		}
	}

	m.a.state.mu.Lock()
	if index < len(m.a.state.Messages) && m.a.state.Messages[index].Content == msg.Content {
		m.a.state.Messages[index].cachedLines = block
		m.a.state.Messages[index].cachedWidth = width
		m.a.state.Messages[index].cachedTheme = cacheKey
	}
	m.a.state.mu.Unlock()
	return block
}

func (m *appModel) activityLines(items []ActivityItem, width int) []string {
	const maxVisible = 6
	var lines []string
	start := 0
	if len(items) > maxVisible {
		start = len(items) - maxVisible
		lines = append(lines, m.styles.Muted.Render(fmt.Sprintf("  … %d earlier steps · Ctrl+O for logs", start)))
	}
	for _, item := range items[start:] {
		detail := strings.Join(strings.Fields(item.Detail), " ")
		if len([]rune(detail)) > maxInt(10, width-18) {
			detail = string([]rune(detail)[:maxInt(10, width-18)]) + "…"
		}
		switch item.Kind {
		case ActivityToolCall:
			line := "  " + m.styles.Accent.Render("⏺") + " " + m.styles.Text.Render(item.Title)
			if detail != "" {
				line += " " + m.styles.Muted.Render(detail)
			}
			lines = append(lines, truncateANSI(line, width))
		case ActivityToolDone:
			icon := m.styles.Success.Render("✓")
			style := m.styles.Success
			if item.IsError {
				icon = m.styles.Error.Render("✗")
				style = m.styles.Error
			}
			line := "  " + icon + " " + m.styles.Text.Render(item.Title)
			if detail != "" {
				line += " " + style.Render("· "+detail)
			}
			lines = append(lines, truncateANSI(line, width))
		default:
			lines = append(lines, truncateANSI("  "+m.styles.Muted.Render(detail), width))
		}
	}
	return lines
}

func (m *appModel) markdownRenderer(width int) *glamour.TermRenderer {
	key := fmt.Sprintf("%s:%d", m.theme.Name, width)
	if m.mdRenderer != nil && m.mdRendererKey == key {
		return m.mdRenderer
	}
	var cfg = glamourstyles.DarkStyleConfig
	switch {
	case m.theme.PlainMarkdown || m.theme.Mono:
		cfg = glamourstyles.NoTTYStyleConfig
	case !m.theme.DarkBackground:
		cfg = glamourstyles.LightStyleConfig
	}
	zero := uint(0)
	cfg.Document.Margin = &zero
	renderer, err := glamour.NewTermRenderer(
		glamour.WithStyles(cfg),
		glamour.WithWordWrap(maxInt(20, width)),
	)
	if err != nil {
		return nil
	}
	m.mdRenderer = renderer
	m.mdRendererKey = key
	return renderer
}

func (m *appModel) renderMarkdown(text string, width int) string {
	if strings.TrimSpace(text) == "" {
		return ""
	}
	renderer := m.markdownRenderer(width)
	if renderer == nil {
		return m.styles.Text.Render(strings.Join(wrapPlain(text, maxInt(20, width)), "\n"))
	}
	out, err := renderer.Render(text)
	if err != nil {
		return m.styles.Text.Render(strings.Join(wrapPlain(text, maxInt(20, width)), "\n"))
	}
	out = strings.Trim(out, "\n")
	// Glamour emits trailing spaces on some lines; trim them for clean panels.
	lines := strings.Split(out, "\n")
	for i := range lines {
		lines[i] = strings.TrimRight(lines[i], " ")
	}
	return strings.Join(lines, "\n")
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func lineCount(s string) int {
	if s == "" {
		return 0
	}
	return strings.Count(s, "\n") + 1
}

func truncateANSI(s string, width int) string {
	if width <= 0 {
		return ""
	}
	return ansi.Truncate(s, width, "…")
}
