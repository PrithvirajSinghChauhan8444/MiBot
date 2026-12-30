package tui

import (
	"os"
	"strings"

	"github.com/charmbracelet/lipgloss"
)

// Theme defines the semantic color palette for the TUI. A minimal palette is
// intentional: one accent color, muted secondary text, and semantic status
// colors used only where they carry meaning.
type Theme struct {
	Name string

	Text    lipgloss.TerminalColor
	Muted   lipgloss.TerminalColor
	Accent  lipgloss.TerminalColor
	Border  lipgloss.TerminalColor
	Success lipgloss.TerminalColor
	Warn    lipgloss.TerminalColor
	Error   lipgloss.TerminalColor

	SelBg lipgloss.TerminalColor
	SelFg lipgloss.TerminalColor

	// Tab bar palette.
	BarBg         lipgloss.TerminalColor
	TabActiveBg   lipgloss.TerminalColor
	TabActiveFg   lipgloss.TerminalColor
	TabInactiveFg lipgloss.TerminalColor

	// Dialog palette.
	DialogBg         lipgloss.TerminalColor
	DialogBorder     lipgloss.TerminalColor
	DialogSelectedBg lipgloss.TerminalColor
	DialogSelectedFg lipgloss.TerminalColor

	// Mono disables color entirely (NO_COLOR / monochrome terminals).
	Mono bool
	// PlainMarkdown selects a colorless Markdown renderer (terminal-native theme).
	PlainMarkdown bool
	// DarkBackground tells Glamour which built-in style to use.
	DarkBackground bool
}

// ThemeNames lists the built-in themes exposed in the theme picker.
func ThemeNames() []string {
	return []string{"terminal", "dark", "light"}
}

// ResolveTheme returns the palette for name. Unknown names fall back to terminal.
func ResolveTheme(name string) Theme {
	clean := strings.ToLower(strings.TrimSpace(name))
	if clean == "" {
		clean = "dark"
	}
	if os.Getenv("NO_COLOR") != "" {
		return Theme{Name: clean, Mono: true, PlainMarkdown: true, DarkBackground: true}
	}
	switch clean {
	case "dark":
		return Theme{
			Name:             "dark",
			Text:             lipgloss.Color("#E9E7E2"),
			Muted:            lipgloss.Color("#8E8880"),
			Accent:           lipgloss.Color("#E08A5B"),
			Border:           lipgloss.Color("#2F2C28"),
			Success:          lipgloss.Color("#7CBF93"),
			Warn:             lipgloss.Color("#E3B341"),
			Error:            lipgloss.Color("#E06C75"),
			SelBg:            lipgloss.Color("#2B2926"),
			SelFg:            lipgloss.Color("#FFFFFF"),
			BarBg:            lipgloss.Color("#1B1A18"),
			TabActiveBg:      lipgloss.Color("#0F0E0D"),
			TabActiveFg:      lipgloss.Color("#FFFFFF"),
			TabInactiveFg:    lipgloss.Color("#9A948C"),
			DialogBg:         lipgloss.Color("#2A211D"),
			DialogBorder:     lipgloss.Color("#3D3028"),
			DialogSelectedBg: lipgloss.Color("#5A3A24"),
			DialogSelectedFg: lipgloss.Color("#FFF8F0"),
			DarkBackground:   true,
		}
	case "light":
		return Theme{
			Name:             "light",
			Text:             lipgloss.Color("#1E1D1A"),
			Muted:            lipgloss.Color("#6B665F"),
			Accent:           lipgloss.Color("#B85C38"),
			Border:           lipgloss.Color("#D5D0C8"),
			Success:          lipgloss.Color("#2F7D4F"),
			Warn:             lipgloss.Color("#A16207"),
			Error:            lipgloss.Color("#B91C1C"),
			SelBg:            lipgloss.Color("#E9E5DF"),
			SelFg:            lipgloss.Color("#1E1D1A"),
			BarBg:            lipgloss.Color("#EFEBE4"),
			TabActiveBg:      lipgloss.Color("#FFFFFF"),
			TabActiveFg:      lipgloss.Color("#1E1D1A"),
			TabInactiveFg:    lipgloss.Color("#6B665F"),
			DialogBg:         lipgloss.Color("#FBF7F1"),
			DialogBorder:     lipgloss.Color("#D6C7B8"),
			DialogSelectedBg: lipgloss.Color("#EBD9C8"),
			DialogSelectedFg: lipgloss.Color("#1E1D1A"),
			DarkBackground:   false,
		}
	default: // terminal-native: uses the user's terminal palette via ANSI colors
		return Theme{
			Name:             "terminal",
			Text:             lipgloss.NoColor{},
			Muted:            lipgloss.Color("8"),
			Accent:           lipgloss.Color("6"),
			Border:           lipgloss.Color("8"),
			Success:          lipgloss.Color("2"),
			Warn:             lipgloss.Color("3"),
			Error:            lipgloss.Color("1"),
			SelBg:            lipgloss.NoColor{},
			SelFg:            lipgloss.NoColor{},
			BarBg:            lipgloss.NoColor{},
			TabActiveBg:      lipgloss.NoColor{},
			TabActiveFg:      lipgloss.Color("7"),
			TabInactiveFg:    lipgloss.Color("8"),
			DialogBg:         lipgloss.NoColor{},
			DialogBorder:     lipgloss.Color("8"),
			DialogSelectedBg: lipgloss.NoColor{},
			DialogSelectedFg: lipgloss.Color("7"),
			PlainMarkdown:    true,
			DarkBackground:   true,
		}
	}
}

// Styles holds pre-built Lip Gloss styles for one theme.
type Styles struct {
	Theme Theme

	Text        lipgloss.Style
	Bold        lipgloss.Style
	Muted       lipgloss.Style
	Accent      lipgloss.Style
	AccentBold  lipgloss.Style
	Success     lipgloss.Style
	Warn        lipgloss.Style
	Error       lipgloss.Style
	Selected    lipgloss.Style
	Panel       lipgloss.Style
	KeyCap      lipgloss.Style
	UserLabel   lipgloss.Style
	AsstLabel   lipgloss.Style
	TabBar      lipgloss.Style
	TabActive   lipgloss.Style
	TabInactive lipgloss.Style
	TabNew      lipgloss.Style

	DialogBg       lipgloss.Style
	DialogBorder   lipgloss.Style
	DialogSelected lipgloss.Style
	DialogHeader   lipgloss.Style
	DialogKey      lipgloss.Style
	DialogText     lipgloss.Style
}

func isNoColor(c lipgloss.TerminalColor) bool {
	if c == nil {
		return true
	}
	_, ok := c.(lipgloss.NoColor)
	return ok
}

// BuildStyles constructs the style set for a theme.
func BuildStyles(t Theme) Styles {
	s := Styles{Theme: t}
	s.Text = lipgloss.NewStyle().Foreground(t.Text)
	s.Bold = lipgloss.NewStyle().Bold(true).Foreground(t.Text)
	s.Muted = lipgloss.NewStyle().Foreground(t.Muted)
	s.Accent = lipgloss.NewStyle().Foreground(t.Accent)
	s.AccentBold = lipgloss.NewStyle().Bold(true).Foreground(t.Accent)
	s.Success = lipgloss.NewStyle().Foreground(t.Success)
	s.Warn = lipgloss.NewStyle().Foreground(t.Warn)
	s.Error = lipgloss.NewStyle().Foreground(t.Error)
	s.KeyCap = lipgloss.NewStyle().Bold(true).Foreground(t.Text)

	if t.Mono {
		s.Selected = lipgloss.NewStyle().Reverse(true)
	} else if !isNoColor(t.SelBg) || !isNoColor(t.SelFg) {
		s.Selected = lipgloss.NewStyle().Bold(true)
		if !isNoColor(t.SelFg) {
			s.Selected = s.Selected.Foreground(t.SelFg)
		}
		if !isNoColor(t.SelBg) {
			s.Selected = s.Selected.Background(t.SelBg)
		}
	} else {
		s.Selected = lipgloss.NewStyle().Reverse(true)
	}

	border := lipgloss.RoundedBorder()
	if t.Mono {
		border = lipgloss.NormalBorder()
	}
	s.Panel = lipgloss.NewStyle().Border(border).BorderForeground(t.Border)
	s.UserLabel = lipgloss.NewStyle().Bold(true).Foreground(t.Muted)
	s.AsstLabel = lipgloss.NewStyle().Bold(true).Foreground(t.Accent)

	if t.Mono || isNoColor(t.TabActiveBg) {
		s.TabBar = lipgloss.NewStyle()
		s.TabActive = lipgloss.NewStyle().Reverse(true).Bold(true)
		s.TabInactive = lipgloss.NewStyle().Foreground(t.Muted)
		s.TabNew = lipgloss.NewStyle().Bold(true)
	} else {
		s.TabBar = lipgloss.NewStyle().Background(t.BarBg).Foreground(t.Muted)
		s.TabActive = lipgloss.NewStyle().Bold(true).Background(t.TabActiveBg).Foreground(t.TabActiveFg)
		s.TabInactive = lipgloss.NewStyle().Background(t.BarBg).Foreground(t.TabInactiveFg)
		s.TabNew = lipgloss.NewStyle().Bold(true).Background(t.BarBg).Foreground(t.TabActiveFg)
	}

	if t.Mono || isNoColor(t.DialogBg) {
		s.DialogBg = lipgloss.NewStyle()
		s.DialogBorder = lipgloss.NewStyle().Foreground(t.Border)
		s.DialogSelected = lipgloss.NewStyle().Reverse(true).Bold(true)
		s.DialogHeader = lipgloss.NewStyle().Bold(true).Foreground(t.Muted)
		s.DialogKey = lipgloss.NewStyle().Foreground(t.Muted)
		s.DialogText = lipgloss.NewStyle().Foreground(t.Text)
	} else {
		s.DialogBg = lipgloss.NewStyle().Background(t.DialogBg)
		s.DialogBorder = lipgloss.NewStyle().Background(t.DialogBg).Foreground(t.DialogBorder)
		s.DialogSelected = lipgloss.NewStyle().Bold(true).Background(t.DialogSelectedBg).Foreground(t.DialogSelectedFg)
		s.DialogHeader = lipgloss.NewStyle().Bold(true).Background(t.DialogBg).Foreground(t.Muted)
		s.DialogKey = lipgloss.NewStyle().Background(t.DialogBg).Foreground(t.Muted)
		s.DialogText = lipgloss.NewStyle().Background(t.DialogBg).Foreground(t.Text)
	}
	return s
}
