package tui

import (
	"context"
	"strings"

	"assistant/src/gateway"
	"assistant/src/gateway/watchers/gmail"
	"github.com/charmbracelet/bubbles/spinner"
	"github.com/charmbracelet/bubbles/textarea"
	"github.com/charmbracelet/bubbles/textinput"
	"github.com/charmbracelet/bubbles/viewport"
	tea "github.com/charmbracelet/bubbletea"
	"github.com/charmbracelet/glamour"
	"github.com/charmbracelet/lipgloss"
)

type overlayKind int

const (
	overlayNone overlayKind = iota
	overlayPalette
	overlaySessions
	overlayThemes
	overlayAgents
	overlayHelp
	overlayLogs
	overlayMails
	overlayHistory
)

type overlayRow struct {
	ID       string
	Title    string
	Detail   string
	Meta     string
	Shortcut string
	Header   bool
}

type agentChoice struct {
	ID      string
	Name    string
	Model   string
	Enabled bool
}

type refreshMsg struct{}
type opDoneMsg struct {
	err            error
	notice         string
	sessionChanged bool
	switchedID     string
}
type clipboardDoneMsg struct{}
type commandDoneMsg struct{ quit bool }
type sessionTitleMsg struct {
	sessionID string
	title     string
}

type openTab struct {
	SessionID string
	Title     string
}

type appModel struct {
	a      *TUIAdapter
	ctx    context.Context
	cfg    Config
	theme  Theme
	styles Styles

	width  int
	height int

	ta     textarea.Model
	vp     viewport.Model
	spin   spinner.Model
	secret textinput.Model

	followBottom  bool
	wasGenerating bool

	histBrowsing bool
	histIndex    int
	draft        string

	overlay      overlayKind
	ovFilter     textinput.Model
	ovRows       []overlayRow
	ovSelectable bool
	ovSel        int
	ovScroll     int

	sessions        []gateway.SessionInfo
	sessionRenaming bool
	sessionRenameID string
	sessionDeleteID string
	agentChoices    []agentChoice

	mails          []gmail.InterceptedEmail
	mailDetail     bool
	mailDetailRows []overlayRow

	secretActive bool

	mdRenderer    *glamour.TermRenderer
	mdRendererKey string

	toast string

	openTabs       []openTab
	workspaceLabel string
	tabHits        []tabHit
	tabCloseHits   []tabHit
	hoverTabID     string

	// Geometry captured during View for mouse hit-testing.
	ovContentTop   int
	ovVisibleStart int
	ovCloseY       int
	ovCloseStart   int
	ovCloseEnd     int
}

// newAppModel builds the Bubble Tea model bound to an adapter.
func newAppModel(ctx context.Context, a *TUIAdapter, cfg Config) *appModel {
	theme := ResolveTheme(cfg.Theme)
	styles := BuildStyles(theme)

	ta := textarea.New()
	ta.Placeholder = `Ask anything…  "What's on my schedule today?"`
	ta.ShowLineNumbers = false
	ta.CharLimit = 0
	ta.Prompt = ""
	ta.SetHeight(1)
	ta.KeyMap.InsertNewline = textarea.DefaultKeyMap.InsertNewline
	ta.KeyMap.InsertNewline.SetKeys("ctrl+j", "alt+enter", "shift+enter")
	ta.KeyMap.WordForward = textarea.DefaultKeyMap.WordForward
	ta.KeyMap.WordForward.SetKeys("alt+right", "alt+f", "ctrl+right")
	ta.KeyMap.WordBackward = textarea.DefaultKeyMap.WordBackward
	ta.KeyMap.WordBackward.SetKeys("alt+left", "alt+b", "ctrl+left")
	applyTextareaStyles(&ta, styles)

	vp := viewport.New(80, 20)
	vp.MouseWheelEnabled = true

	sp := spinner.New(spinner.WithSpinner(spinner.MiniDot), spinner.WithStyle(styles.Accent))

	secret := textinput.New()
	secret.Prompt = "password › "
	secret.EchoMode = textinput.EchoPassword
	secret.EchoCharacter = '•'

	filter := textinput.New()
	filter.Prompt = "› "
	filter.Placeholder = "Filter…"
	filter.CharLimit = 120
	applyInputStyles(&filter, styles)
	applyInputStyles(&secret, styles)

	m := &appModel{
		a:              a,
		ctx:            ctx,
		cfg:            cfg,
		theme:          theme,
		styles:         styles,
		width:          100,
		height:         28,
		ta:             ta,
		vp:             vp,
		spin:           sp,
		secret:         secret,
		ovFilter:       filter,
		followBottom:   true,
		workspaceLabel: workspaceLabelForCwd(),
	}
	a.state.mu.Lock()
	initialTitle := a.state.SessionTitle
	a.state.mu.Unlock()
	m.openTabs = []openTab{{SessionID: a.currentSessionID(), Title: initialTitle}}
	return m
}

func applyTextareaStyles(ta *textarea.Model, st Styles) {
	ta.FocusedStyle = textarea.Style{
		Base:        st.Text,
		Text:        st.Text,
		CursorLine:  lipgloss.NewStyle(),
		Placeholder: st.Muted,
		Prompt:      st.AccentBold,
	}
	ta.BlurredStyle = ta.FocusedStyle
	ta.Cursor.SetChar("▏")
	ta.SetWidth(96)
}

func applyInputStyles(in *textinput.Model, st Styles) {
	in.PromptStyle = st.AccentBold
	in.PlaceholderStyle = st.Muted
	in.TextStyle = st.Text
	in.Cursor.Style = st.Accent
}

func applyOverlayInputStyles(in *textinput.Model, st Styles) {
	in.PromptStyle = st.DialogText
	in.PlaceholderStyle = st.DialogKey
	in.TextStyle = st.DialogText
	in.Cursor.Style = st.DialogSelected
}

func (m *appModel) applyTheme(name string) {
	m.theme = ResolveTheme(name)
	m.styles = BuildStyles(m.theme)
	applyTextareaStyles(&m.ta, m.styles)
	applyInputStyles(&m.ovFilter, m.styles)
	applyInputStyles(&m.secret, m.styles)
	m.spin.Style = m.styles.Accent
	m.a.state.mu.Lock()
	for i := range m.a.state.Messages {
		m.a.state.Messages[i].cachedLines = nil
		m.a.state.Messages[i].cachedWidth = 0
	}
	m.a.state.mu.Unlock()
}

// Init starts textarea focus and the spinner ticker.
func (m *appModel) Init() tea.Cmd {
	return tea.Batch(m.ta.Focus(), m.spin.Tick)
}

// Update is the central Bubble Tea update loop.
func (m *appModel) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.width = msg.Width
		m.height = msg.Height
		m.vp.Width = msg.Width
		m.ta.SetWidth(maxInt(20, msg.Width-2))
		if m.overlay != overlayNone {
			m.rebuildOverlayRows()
		}
		return m, nil

	case refreshMsg:
		return m.handleRefresh()

	case spinner.TickMsg:
		if m.cfg.AnimationsEnabled() && m.isAnimating() {
			var cmd tea.Cmd
			m.spin, cmd = m.spin.Update(msg)
			return m, cmd
		}
		return m, nil

	case clipboardDoneMsg:
		m.setToast("Copied to clipboard")
		return m, nil

	case sessionTitleMsg:
		title := strings.TrimSpace(msg.title)
		if title != "" {
			if msg.sessionID == "" || msg.sessionID == m.a.currentSessionID() {
				m.a.state.mu.Lock()
				m.a.state.SessionTitle = title
				m.a.state.mu.Unlock()
			}
			m.updateTabTitle(msg.sessionID, title)
		}
		return m, nil

	case commandDoneMsg:
		if msg.quit {
			return m, tea.Quit
		}
		m.a.triggerRedraw()
		return m, nil

	case opDoneMsg:
		if msg.err != nil {
			m.a.state.AppendMessage(RoleError, msg.err.Error())
			m.a.state.AppendLog("ERROR", msg.err.Error(), true)
			m.setToast("Operation failed")
		} else {
			if msg.sessionChanged {
				if msg.switchedID != "" {
					m.a.state.mu.Lock()
					title := m.a.state.SessionTitle
					m.a.state.mu.Unlock()
					m.ensureOpenTab(msg.switchedID, title)
				}
				m.resetForSessionChange()
			}
			if msg.notice != "" {
				m.setToast(msg.notice)
			}
		}
		m.a.triggerRedraw()
		if m.overlay == overlaySessions {
			m.reloadSessions()
			m.rebuildOverlayRows()
		}
		return m, nil

	case tea.MouseMsg:
		return m.handleMouse(msg)

	case tea.KeyMsg:
		return m.handleKey(msg)
	}
	return m, nil
}

func (m *appModel) isAnimating() bool {
	m.a.state.mu.Lock()
	defer m.a.state.mu.Unlock()
	return m.a.state.IsGenerating || m.a.state.VoiceStatus != ""
}

func (m *appModel) setToast(text string) {
	m.toast = text
}

func (m *appModel) handleRefresh() (tea.Model, tea.Cmd) {
	m.syncCurrentTabTitle()
	m.a.state.mu.Lock()
	generating := m.a.state.IsGenerating
	pending := m.a.state.PendingHITL
	m.a.state.mu.Unlock()

	var cmds []tea.Cmd
	if generating && !m.wasGenerating {
		m.followBottom = true
		if m.cfg.AnimationsEnabled() {
			cmds = append(cmds, m.spin.Tick)
		}
	}
	if !generating && m.wasGenerating && m.a.gw != nil {
		cmds = append(cmds, m.fetchSessionTitleCmd())
	}
	m.wasGenerating = generating

	if pending != nil && pending.RequiresSecret && !m.secretActive {
		m.secretActive = true
		m.secret.Reset()
		m.ta.Blur()
		cmds = append(cmds, m.secret.Focus())
	} else if m.secretActive && (pending == nil || !pending.RequiresSecret) {
		m.secretActive = false
		m.secret.Blur()
		cmds = append(cmds, m.ta.Focus())
	}
	return m, tea.Batch(cmds...)
}

func (m *appModel) fetchSessionTitleCmd() tea.Cmd {
	if m.a.gw == nil {
		return nil
	}
	sessionID := m.a.currentSessionID()
	return func() tea.Msg {
		detail, err := m.a.gw.GetSession(m.ctx, sessionID, 0)
		if err != nil || detail == nil {
			return nil
		}
		return sessionTitleMsg{sessionID: sessionID, title: detail.Session.Title}
	}
}

func (m *appModel) findTabIndex(id string) int {
	for i := range m.openTabs {
		if m.openTabs[i].SessionID == id {
			return i
		}
	}
	return -1
}

// ensureOpenTab appends a tab at the end when opening a session that is not
// already present; existing tabs never change position.
func (m *appModel) ensureOpenTab(id, title string) {
	if strings.TrimSpace(id) == "" {
		return
	}
	if idx := m.findTabIndex(id); idx >= 0 {
		if t := strings.TrimSpace(title); t != "" {
			m.openTabs[idx].Title = t
		}
		return
	}
	m.openTabs = append(m.openTabs, openTab{SessionID: id, Title: strings.TrimSpace(title)})
}

func (m *appModel) updateTabTitle(id, title string) {
	title = strings.TrimSpace(title)
	if title == "" {
		return
	}
	if id == "" {
		id = m.a.currentSessionID()
	}
	if idx := m.findTabIndex(id); idx >= 0 {
		m.openTabs[idx].Title = title
	}
}

func (m *appModel) syncCurrentTabTitle() {
	m.a.state.mu.Lock()
	title := strings.TrimSpace(m.a.state.SessionTitle)
	m.a.state.mu.Unlock()
	if title != "" {
		m.updateTabTitle(m.a.currentSessionID(), title)
	}
}
