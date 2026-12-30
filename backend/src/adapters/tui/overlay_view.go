package tui

import (
	"fmt"
	"strings"

	"github.com/charmbracelet/lipgloss"
	"github.com/charmbracelet/x/ansi"
)

func (m *appModel) renderOverlay(bodyWidth, bodyHeight int) string {
	boxW := 64
	if m.overlay == overlayHelp || m.overlay == overlayLogs ||
		(m.overlay == overlayMails && m.mailDetail) {
		boxW = 84
	}
	boxW = minInt(boxW, bodyWidth-6)
	if boxW < 34 {
		boxW = bodyWidth - 2
	}
	if boxW < 16 {
		boxW = 16
	}
	contentW := boxW - 4
	if contentW < 8 {
		contentW = 8
	}

	rows := m.ovRows
	const menuMaxRows = 10
	maxContentRows := maxInt(1, bodyHeight-7)
	if maxContentRows > menuMaxRows && !(m.overlay == overlayHelp || m.overlay == overlayLogs || (m.overlay == overlayMails && m.mailDetail)) {
		maxContentRows = menuMaxRows
	}
	contentRows := minInt(len(rows), maxContentRows)
	if contentRows < 1 {
		contentRows = 1
	}
	boxH := contentRows + 5
	if boxH > bodyHeight {
		boxH = bodyHeight
		contentRows = maxInt(1, boxH-5)
	}
	topMargin := maxInt(0, (bodyHeight-boxH)/2)
	leftMargin := maxInt(0, (bodyWidth-boxW)/2)

	filterShown := m.overlayFilterVisible() || m.sessionRenaming
	esc := m.styles.DialogKey.Render("esc")
	escW := lipgloss.Width(esc)
	var headerLeft string
	if filterShown {
		applyOverlayInputStyles(&m.ovFilter, m.styles)
		m.ovFilter.Prompt = ""
		m.ovFilter.Width = maxInt(8, contentW-escW-2)
		headerLeft = m.ovFilter.View()
	} else {
		title := m.overlayTitle()
		if m.overlay == overlayMails && m.mailDetail {
			title = "Mail"
		}
		headerLeft = m.styles.DialogText.Bold(true).Render(title)
	}
	headerLine := m.joinDialogHeader(headerLeft, esc, contentW)

	contentStart := 1 + topMargin + 3
	m.ovContentTop = contentStart
	m.ovCloseY = 1 + topMargin + 1
	m.ovCloseStart = leftMargin + 2 + contentW - escW
	m.ovCloseEnd = m.ovCloseStart + escW

	displayRows := make([]string, 0, contentRows)
	if m.ovSelectable {
		if len(rows) == 0 {
			displayRows = append(displayRows, m.renderOverlayRow(overlayRow{Title: "Nothing here yet."}, false, contentW))
			m.ovVisibleStart = 0
		} else {
			start := 0
			if m.ovSel >= contentRows {
				start = m.ovSel - contentRows + 1
			}
			if start+contentRows > len(rows) {
				start = len(rows) - contentRows
			}
			if start < 0 {
				start = 0
			}
			m.ovVisibleStart = start
			end := minInt(len(rows), start+contentRows)
			for i := start; i < end; i++ {
				displayRows = append(displayRows, m.renderOverlayRow(rows[i], i == m.ovSel, contentW))
			}
		}
	} else {
		maxScroll := maxInt(0, len(rows)-contentRows)
		if m.ovScroll > maxScroll {
			m.ovScroll = maxScroll
		}
		if m.ovScroll < 0 {
			m.ovScroll = 0
		}
		m.ovVisibleStart = m.ovScroll
		end := minInt(len(rows), m.ovScroll+contentRows)
		for i := m.ovScroll; i < end; i++ {
			displayRows = append(displayRows, m.renderOverlayRow(rows[i], false, contentW))
		}
	}
	for len(displayRows) < contentRows {
		displayRows = append(displayRows, "")
	}

	border := m.styles.DialogBorder.Render
	bg := m.styles.DialogBg.Render
	pad := func(content string) string {
		content = truncateANSI(content, contentW)
		w := lipgloss.Width(content)
		if w < contentW {
			content += bg(strings.Repeat(" ", contentW-w))
		}
		return content
	}
	borderLine := func(content string) string {
		return border("│") + bg(" ") + pad(content) + bg(" ") + border("│")
	}
	topBorder := border("╭" + strings.Repeat("─", boxW-2) + "╮")
	bottomBorder := border("╰" + strings.Repeat("─", boxW-2) + "╯")

	dialogLines := []string{
		topBorder,
		borderLine(headerLine),
		borderLine(""),
	}
	for _, rowLine := range displayRows {
		dialogLines = append(dialogLines, borderLine(rowLine))
	}
	dialogLines = append(dialogLines, borderLine(""), bottomBorder)

	blank := strings.Repeat(" ", bodyWidth)
	indent := strings.Repeat(" ", leftMargin)
	out := make([]string, 0, bodyHeight)
	for i := 0; i < topMargin && i < bodyHeight; i++ {
		out = append(out, blank)
	}
	for _, dl := range dialogLines {
		if len(out) >= bodyHeight {
			break
		}
		out = append(out, indent+dl)
	}
	for len(out) < bodyHeight {
		out = append(out, blank)
	}
	return strings.Join(out, "\n")
}

func (m *appModel) joinDialogHeader(left, right string, width int) string {
	left = truncateANSI(left, maxInt(0, width-lipgloss.Width(right)-1))
	gap := width - lipgloss.Width(left) - lipgloss.Width(right)
	if gap < 1 {
		gap = 1
	}
	return left + m.styles.DialogBg.Render(strings.Repeat(" ", gap)) + right
}

func (m *appModel) renderOverlayRow(row overlayRow, selected bool, width int) string {
	if row.Header {
		return m.styles.DialogHeader.Render(truncateANSI(" "+row.Title, width))
	}
	right := ""
	if m.overlay == overlayPalette {
		right = row.Shortcut
	} else {
		parts := make([]string, 0, 2)
		if row.Detail != "" {
			parts = append(parts, row.Detail)
		}
		if row.Meta != "" {
			parts = append(parts, row.Meta)
		}
		right = strings.Join(parts, " · ")
	}

	if selected {
		plainLeft := ansi.Strip(row.Title)
		plainRight := ansi.Strip(right)
		line := " " + plainLeft
		if plainRight != "" {
			gap := width - lipgloss.Width(line) - lipgloss.Width(plainRight) - 1
			if gap < 1 {
				gap = 1
			}
			line += strings.Repeat(" ", gap) + plainRight
		}
		line = truncateANSI(line, width)
		if pad := width - lipgloss.Width(line); pad > 0 {
			line += strings.Repeat(" ", pad)
		}
		return m.styles.DialogSelected.Render(line)
	}

	left := " " + m.styles.DialogText.Render(row.Title)
	if right != "" {
		rightText := m.styles.DialogKey.Render(right)
		gap := width - lipgloss.Width(left) - lipgloss.Width(rightText) - 1
		if gap >= 1 {
			left += m.styles.DialogBg.Render(strings.Repeat(" ", gap)) + rightText
		} else {
			avail := width - lipgloss.Width(left) - 1
			if avail > 0 {
				left += m.styles.DialogBg.Render(" ") + m.styles.DialogKey.Render(truncateANSI(right, avail))
			}
		}
	}
	return truncateANSI(left, width)
}

func (m *appModel) overlayTitle() string {
	switch m.overlay {
	case overlayPalette:
		return "Commands & actions"
	case overlaySessions:
		if m.sessionRenaming {
			return "Rename session"
		}
		if m.sessionDeleteID != "" {
			return "Delete session?"
		}
		return "Sessions"
	case overlayThemes:
		return "Theme"
	case overlayAgents:
		return "Agents"
	case overlayLogs:
		return fmt.Sprintf("Logs (%d)", len(m.ovRows))
	case overlayMails:
		return "Intercepted mails"
	case overlayHistory:
		return "Prompt history"
	case overlayHelp:
		return "Help & shortcuts"
	}
	return ""
}

func wrapANSI(line string, width int) []string {
	if strings.TrimSpace(line) == "" {
		return []string{""}
	}
	if width <= 0 {
		return []string{line}
	}
	wrapped := ansi.Wrap(line, width, "")
	return strings.Split(wrapped, "\n")
}

func padLines(block string, height, width int) string {
	lines := strings.Split(block, "\n")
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

func (m *appModel) buildHelpRows() []overlayRow {
	rendered := m.renderMarkdown(helpMarkdown(), maxInt(30, m.width-6))
	var rows []overlayRow
	for _, line := range strings.Split(rendered, "\n") {
		rows = append(rows, overlayRow{Title: line})
	}
	return rows
}
