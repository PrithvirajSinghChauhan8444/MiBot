package tui

import (
	"fmt"
	"strings"
	"time"

	tuiconfig "assistant/src/adapters/tui/config"
	"assistant/src/gateway"
	"github.com/charmbracelet/lipgloss"
	"github.com/charmbracelet/x/ansi"
)

func helpMarkdown() string {
	return tuiconfig.HelpMarkdown
}

func formatElapsed(d time.Duration) string {
	if d < 0 {
		d = 0
	}
	secs := int(d.Seconds())
	if secs < 60 {
		return fmt.Sprintf("%ds", secs)
	}
	return fmt.Sprintf("%dm%02ds", secs/60, secs%60)
}

type footerHint struct{ key, desc string }

func (m *appModel) renderFooter(width int) string {
	if m.toast != "" {
		return truncateANSI(" "+m.styles.Accent.Render(m.toast), width)
	}
	if m.overlay != overlayNone {
		return m.renderOverlayHints(width)
	}
	return m.renderConversationFooter(width)
}

func (m *appModel) renderConversationFooter(width int) string {
	leftText := m.workspaceLabel
	if leftText == "" {
		leftText = "Me2"
	}
	left := " " + m.styles.Muted.Render(leftText)

	m.a.state.mu.Lock()
	generating := m.a.state.IsGenerating
	status := m.a.state.StatusMessage
	turnStarted := m.a.state.TurnStartedAt
	pending := m.a.state.PendingHITL
	voice := m.a.state.VoiceStatus
	m.a.state.mu.Unlock()

	rightParts := []string{m.styles.KeyCap.Render("ctrl+p") + " " + m.styles.Muted.Render("commands")}
	if pending != nil {
		rightParts = append(rightParts, m.styles.Warn.Render("approval needed"))
	}
	if generating {
		if !m.followBottom {
			rightParts = append(rightParts, m.styles.Warn.Render("↓ new"))
		}
		label := status
		if label == "" {
			label = "working"
		}
		if len([]rune(label)) > 28 {
			label = string([]rune(label)[:27]) + "…"
		}
		elapsed := ""
		if !turnStarted.IsZero() {
			elapsed = m.styles.Muted.Render(" · " + formatElapsed(time.Since(turnStarted)))
		}
		rightParts = append(rightParts, m.spin.View()+" "+m.styles.Accent.Render(label)+elapsed)
	} else if voice != "" {
		rightParts = append(rightParts, m.styles.Accent.Render(voice))
	} else {
		rightParts = append(rightParts, m.styles.Muted.Render("ready"))
	}
	right := strings.Join(rightParts, m.styles.Muted.Render(" · ")) + " "
	rightW := lipgloss.Width(right)
	if lipgloss.Width(left)+rightW+1 > width {
		left = truncateANSI(left, maxInt(0, width-rightW-1))
	}
	pad := width - lipgloss.Width(left) - rightW
	if pad < 1 {
		pad = 1
	}
	return truncateANSI(left+strings.Repeat(" ", pad)+right, width)
}

func (m *appModel) renderOverlayHints(width int) string {
	var hints []footerHint
	switch m.overlay {
	case overlaySessions:
		if m.sessionDeleteID != "" {
			hints = []footerHint{{"y", "confirm delete"}, {"Esc", "cancel"}}
		} else if m.sessionRenaming {
			hints = []footerHint{{"Enter", "save name"}, {"Esc", "cancel"}}
		} else {
			hints = []footerHint{
				{"↑↓", "select"}, {"Enter", "open"}, {"Ctrl+N", "new"},
				{"Ctrl+R", "rename"}, {"Ctrl+D", "delete"}, {"Esc", "close"},
			}
		}
	case overlayPalette:
		hints = []footerHint{{"↑↓", "move"}, {"Enter", "run"}, {"Esc", "close"}}
	case overlayThemes:
		hints = []footerHint{{"↑↓", "select"}, {"Enter", "apply"}, {"Esc", "close"}}
	case overlayAgents:
		hints = []footerHint{{"↑↓", "select"}, {"Enter", "switch"}, {"Esc", "close"}}
	case overlayLogs:
		hints = []footerHint{{"↑↓", "select"}, {"PgUp/PgDn", "page"}, {"Enter", "copy line"}, {"Esc", "close"}}
	case overlayMails:
		if m.mailDetail {
			hints = []footerHint{{"↑↓", "scroll"}, {"Esc", "back"}}
		} else {
			hints = []footerHint{{"↑↓", "select"}, {"Enter", "read"}, {"PgUp/PgDn", "page"}, {"Esc", "close"}}
		}
	case overlayHistory:
		hints = []footerHint{{"↑↓", "select"}, {"Enter", "reuse"}, {"Esc", "close"}}
	case overlayHelp:
		hints = []footerHint{{"↑↓", "scroll"}, {"PgUp/PgDn", "page"}, {"Esc", "close"}}
	}
	return m.renderHints(hints, width)
}

func (m *appModel) renderHints(hints []footerHint, width int) string {
	parts := make([]string, 0, len(hints))
	for _, h := range hints {
		parts = append(parts, m.styles.KeyCap.Render(h.key)+" "+m.styles.Muted.Render(h.desc))
	}
	line := " " + strings.Join(parts, m.styles.Muted.Render(" · "))
	return truncateANSI(line, width)
}

func (m *appModel) renderComposer(width int) string {
	if m.secretActive {
		label := m.styles.Warn.Render("Approval requires a secret") + m.styles.Muted.Render(" · Enter submit · Esc deny")
		m.secret.Width = maxInt(10, width-12)
		return label + "\n" + " " + m.secret.View()
	}
	contentW := maxInt(20, width-3)
	m.ta.SetWidth(contentW)
	bar := m.styles.Accent.Render("│")
	prefix := " " + bar + " "
	lines := make([]string, 0, m.ta.Height()+1)
	for _, taLine := range strings.Split(m.ta.View(), "\n") {
		lines = append(lines, truncateANSI(prefix+truncateANSI(taLine, contentW), width))
	}
	m.a.state.mu.Lock()
	agent := m.a.state.ActiveAgent
	model := m.a.state.AssignedModel
	m.a.state.mu.Unlock()
	if agent == "" {
		agent = "manager"
	}
	if model == "" {
		model = "auto"
	}
	modelLine := prefix + m.styles.Accent.Render("@"+agent) + m.styles.Muted.Render(" · "+model)
	lines = append(lines, truncateANSI(modelLine, width))
	return strings.Join(lines, "\n")
}

func (m *appModel) renderApprovalCard(width int, pending *gateway.HITLApprovalPrompt) string {
	bar := m.styles.Warn.Render("│ ")
	lines := []string{
		bar + m.styles.Warn.Bold(true).Render("Approval required") + m.styles.Muted.Render(" · ") + m.styles.Text.Render(pending.ToolName),
	}
	if pending.Reason != "" {
		for _, l := range wrapPlain(pending.Reason, maxInt(20, width-4)) {
			lines = append(lines, bar+m.styles.Muted.Render(l))
		}
	}
	if strings.TrimSpace(pending.ArgumentsJSON) != "" {
		args := strings.Join(strings.Fields(strings.ReplaceAll(pending.ArgumentsJSON, "\n", " ")), " ")
		argsLines := wrapPlain(args, maxInt(20, width-4))
		if len(argsLines) > 3 {
			argsLines = argsLines[:3]
			argsLines[2] = strings.TrimSuffix(argsLines[2], "…") + "…"
		}
		for _, l := range argsLines {
			lines = append(lines, bar+m.styles.Muted.Render(l))
		}
	}
	lines = append(lines, bar+m.styles.Success.Render("[y] approve")+m.styles.Muted.Render("   ")+m.styles.Error.Render("[n] deny"))
	return strings.Join(lines, "\n")
}

func (m *appModel) renderSuggestionBar(width int) string {
	m.a.state.mu.Lock()
	suggestions := append([]SuggestionItem(nil), m.a.state.Suggestions...)
	selected := m.a.state.SelectedSuggest
	m.a.state.mu.Unlock()
	if len(suggestions) == 0 {
		return ""
	}
	const maxShow = 5
	start := 0
	if selected >= maxShow {
		start = selected - maxShow + 1
	}
	if start+maxShow > len(suggestions) {
		start = maxInt(0, len(suggestions)-maxShow)
	}
	end := minInt(len(suggestions), start+maxShow)
	var lines []string
	for i := start; i < end; i++ {
		item := suggestions[i]
		desc := ansi.Truncate(item.Description, maxInt(8, width-24), "…")
		if i == selected {
			plain := fmt.Sprintf(" ▸ %-14s %s", item.Token, desc)
			lines = append(lines, m.styles.Selected.Width(width).Render(truncateANSI(plain, width)))
		} else {
			line := "   " + m.styles.Accent.Render(fmt.Sprintf("%-14s", item.Token)) + " " + m.styles.Muted.Render(desc)
			lines = append(lines, truncateANSI(line, width))
		}
	}
	return strings.Join(lines, "\n")
}

func (m *appModel) View() string {
	width := m.width
	height := m.height
	if width <= 0 || height <= 0 {
		return ""
	}
	if width < 40 || height < 10 {
		return m.styles.Muted.Render("Terminal too small — resize to at least 40x10.")
	}
	if m.overlay == overlayNone && m.isHomeState() {
		return m.renderHomeScreen(width, height)
	}

	header := m.renderHomeTabs(width)
	footer := m.renderFooter(width)

	if m.overlay != overlayNone {
		bodyHeight := height - 1 - 1
		if bodyHeight < 3 {
			bodyHeight = 3
		}
		overlay := m.renderOverlay(width, bodyHeight)
		return clampScreen(header+"\n"+overlay+"\n"+footer, width, height)
	}

	composer := m.renderComposer(width)
	composerHeight := lineCount(composer)

	hitl := ""
	if pending := m.currentHITL(); pending != nil && !pending.RequiresSecret {
		hitl = m.renderApprovalCard(width, pending)
	}
	hitlHeight := lineCount(hitl)

	suggest := ""
	if m.suggestionsVisible() && hitl == "" {
		suggest = m.renderSuggestionBar(width)
	}
	suggestHeight := lineCount(suggest)

	chatHeight := height - 1 - 1 - composerHeight - hitlHeight - suggestHeight
	if chatHeight < 3 {
		chatHeight = 3
	}

	chat := m.renderChat(width, chatHeight)

	sections := []string{header, chat}
	if hitl != "" {
		sections = append(sections, hitl)
	}
	if suggest != "" {
		sections = append(sections, suggest)
	}
	sections = append(sections, composer, footer)
	return clampScreen(strings.Join(sections, "\n"), width, height)
}

func clampScreen(screen string, width, height int) string {
	lines := strings.Split(screen, "\n")
	if len(lines) > height {
		lines = lines[:height]
	}
	for len(lines) < height {
		lines = append(lines, "")
	}
	for i, l := range lines {
		if lipgloss.Width(l) > width {
			lines[i] = truncateANSI(l, width)
		}
	}
	return strings.Join(lines, "\n")
}

func (m *appModel) currentHITL() *gateway.HITLApprovalPrompt {
	m.a.state.mu.Lock()
	defer m.a.state.mu.Unlock()
	return m.a.state.PendingHITL
}
