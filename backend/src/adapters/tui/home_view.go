package tui

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/charmbracelet/lipgloss"
	"github.com/charmbracelet/x/ansi"
)

const homeLogo = `███╗   ███╗███████╗██████╗ 
████╗ ████║██╔════╝╚════██╗
██╔████╔██║█████╗   █████╔╝
██║╚██╔╝██║██╔══╝       ██╔╝
██║ ╚═╝ ██║███████╗██████╔╝
╚═╝     ╚═╝╚══════╝╚═════╝ `

type tabHit struct {
	start int
	end   int
	id    string
}

const newSessionTabID = "__new_session__"

func (m *appModel) isHomeState() bool {
	m.a.state.mu.Lock()
	defer m.a.state.mu.Unlock()
	return len(m.a.state.Messages) == 0 &&
		strings.TrimSpace(m.a.state.ActiveResponse.String()) == "" &&
		!m.a.state.IsGenerating &&
		m.a.state.PendingHITL == nil
}

func workspaceLabelForCwd() string {
	cwd, err := os.Getwd()
	if err != nil || cwd == "" {
		return ""
	}
	root := findGitRoot(cwd)
	if root == "" {
		root = cwd
	}
	base := filepath.Base(root)
	branch := gitBranchForDir(root)
	if branch == "" {
		return "…/" + base
	}
	return fmt.Sprintf("…/%s:%s", base, branch)
}

func findGitRoot(dir string) string {
	cur := dir
	for i := 0; i < 8; i++ {
		if _, err := os.Stat(filepath.Join(cur, ".git")); err == nil {
			return cur
		}
		parent := filepath.Dir(cur)
		if parent == cur {
			break
		}
		cur = parent
	}
	return ""
}

func gitBranchForDir(dir string) string {
	data, err := os.ReadFile(filepath.Join(dir, ".git", "HEAD"))
	if err != nil {
		return ""
	}
	head := strings.TrimSpace(string(data))
	if strings.HasPrefix(head, "ref: refs/heads/") {
		return strings.TrimPrefix(head, "ref: refs/heads/")
	}
	if len(head) >= 7 {
		return head[:7]
	}
	return head
}

func (m *appModel) renderHomeScreen(width, height int) string {
	top := m.renderHomeTabs(width)
	bottom := m.renderHomeBottom(width)
	bodyHeight := height - 2
	if bodyHeight < 1 {
		bodyHeight = 1
	}
	block := m.buildHomeLines(width)
	if len(block) > bodyHeight {
		block = block[:bodyHeight]
	}
	padTop := (bodyHeight - len(block)) / 2
	if padTop < 0 {
		padTop = 0
	}
	lines := make([]string, 0, height)
	lines = append(lines, top)
	for i := 0; i < padTop; i++ {
		lines = append(lines, "")
	}
	lines = append(lines, block...)
	for len(lines) < height-1 {
		lines = append(lines, "")
	}
	lines = append(lines, bottom)
	return clampScreen(strings.Join(lines, "\n"), width, height)
}

func (m *appModel) renderHomeTabs(width int) string {
	m.tabHits = nil
	m.tabCloseHits = nil
	currentID := m.a.currentSessionID()
	tabs := append([]openTab(nil), m.openTabs...)
	currentIdx := -1
	for i := range tabs {
		if tabs[i].SessionID == currentID {
			currentIdx = i
			break
		}
	}
	if currentIdx == -1 {
		// New draft session is always appended as the last tab.
		tabs = append(tabs, openTab{SessionID: currentID, Title: "New chat"})
		currentIdx = len(tabs) - 1
	}

	const tabW = 18
	newLabel := "+ New session"
	newW := lipgloss.Width(newLabel)
	maxTabs := maxInt(1, (width-newW-2)/tabW)
	if len(tabs) > maxTabs {
		start := currentIdx - maxTabs + 1
		if start < 0 {
			start = 0
		}
		if start+maxTabs > len(tabs) {
			start = len(tabs) - maxTabs
		}
		tabs = tabs[start : start+maxTabs]
		currentIdx -= start
	}

	var b strings.Builder
	col := 0
	for i, sess := range tabs {
		isCurrent := sess.SessionID == currentID
		title := strings.TrimSpace(sess.Title)
		if title == "" {
			if isCurrent {
				title = "New chat"
			} else {
				title = "Untitled"
			}
		}
		showClose := isCurrent || sess.SessionID == m.hoverTabID
		titleMax := tabW - 2
		if showClose {
			titleMax = tabW - 4
		}
		title = ansi.Truncate(title, titleMax, "")
		text := " " + title
		style := m.styles.TabInactive
		if isCurrent {
			style = m.styles.TabActive
		}
		if showClose {
			if pad := tabW - 2 - lipgloss.Width(text); pad > 0 {
				text += strings.Repeat(" ", pad)
			}
			text += "× "
		} else if pad := tabW - lipgloss.Width(text); pad > 0 {
			text += strings.Repeat(" ", pad)
		}
		rendered := style.Render(text)
		start := col
		col += lipgloss.Width(rendered)
		b.WriteString(rendered)
		m.tabHits = append(m.tabHits, tabHit{start: start, end: col, id: sess.SessionID})
		if showClose {
			m.tabCloseHits = append(m.tabCloseHits, tabHit{start: start + tabW - 2, end: start + tabW, id: sess.SessionID})
		}
		b.WriteString(m.styles.TabBar.Render(" "))
		col++
		_ = i
	}

	newStart := width - newW - 2
	if newStart < col {
		newStart = col
	}
	if pad := newStart - col; pad > 0 {
		b.WriteString(m.styles.TabBar.Render(strings.Repeat(" ", pad)))
		col += pad
	}
	if col+newW+2 <= width {
		b.WriteString(m.styles.TabNew.Render(" " + newLabel + " "))
		m.tabHits = append(m.tabHits, tabHit{start: newStart, end: newStart + newW + 2, id: newSessionTabID})
		col += newW + 2
	}
	if pad := width - col; pad > 0 {
		b.WriteString(m.styles.TabBar.Render(strings.Repeat(" ", pad)))
	}
	return truncateANSI(b.String(), width)
}

func (m *appModel) renderHomeBottom(width int) string {
	leftText := m.workspaceLabel
	if leftText == "" {
		leftText = "Me2"
	}
	left := " " + m.styles.Muted.Render(leftText)
	right := m.styles.KeyCap.Render("shift+tab") + " " + m.styles.Muted.Render("agents") +
		"   " + m.styles.KeyCap.Render("ctrl+p") + " " + m.styles.Muted.Render("commands") + " "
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

func (m *appModel) buildHomeLines(width int) []string {
	var lines []string
	for _, logoLine := range strings.Split(homeLogo, "\n") {
		lines = append(lines, centerLine(m.styles.Bold.Render(logoLine), width))
	}
	subtitle := m.styles.Accent.Render("/help") + m.styles.Muted.Render(" for commands  ·  ") +
		m.styles.Accent.Render("/theme") + m.styles.Muted.Render(" for colors")
	lines = append(lines, centerLine(subtitle, width))
	lines = append(lines, "")

	boxW := minInt(76, width-10)
	if boxW < 36 {
		boxW = 36
	}
	if boxW > width-2 {
		boxW = width - 2
	}
	contentW := boxW - 2
	start := (width - boxW) / 2
	if start < 0 {
		start = 0
	}

	m.ta.SetWidth(contentW)
	m.resizeComposer()
	taLines := strings.Split(m.ta.View(), "\n")
	if len(taLines) == 0 {
		taLines = []string{""}
	}
	bar := m.styles.Accent.Render("│")
	for _, taLine := range taLines {
		inner := truncateANSI(taLine, contentW)
		if pad := contentW - lipgloss.Width(inner); pad > 0 {
			inner += strings.Repeat(" ", pad)
		}
		lines = append(lines, strings.Repeat(" ", start)+bar+" "+inner)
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
	modelInner := m.styles.Accent.Render("@"+agent) + m.styles.Muted.Render("  ·  "+model)
	if pad := contentW - lipgloss.Width(modelInner); pad > 0 {
		modelInner += strings.Repeat(" ", pad)
	}
	lines = append(lines, strings.Repeat(" ", start)+bar+" "+modelInner)

	if m.suggestionsVisible() {
		suggest := strings.Split(m.renderSuggestionBar(boxW), "\n")
		for _, s := range suggest {
			lines = append(lines, strings.Repeat(" ", start)+truncateANSI(s, boxW))
		}
	}

	return lines
}

func centerLine(line string, width int) string {
	if width <= 0 {
		return line
	}
	w := lipgloss.Width(line)
	if w >= width {
		return truncateANSI(line, width)
	}
	return strings.Repeat(" ", (width-w)/2) + line
}
