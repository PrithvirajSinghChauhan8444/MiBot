package tui

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"

	"assistant/src/gateway"
	"assistant/src/skills"
	tea "github.com/charmbracelet/bubbletea"
	"github.com/google/uuid"
	"golang.org/x/term"
)

// TUIAdapter coordinates the single-pane Bubble Tea terminal interface.
type TUIAdapter struct {
	gw             *gateway.Gateway
	sessionMu      sync.RWMutex
	sessionID      string
	sessionEpoch   uint64
	draftSession   bool
	autonomousSess string
	in             io.Reader
	out            io.Writer
	state          *UIState
	engine         *SuggestionEngine
	demuxer        *EventDemuxer
	daemonProvider DaemonProvider

	turnMu        sync.Mutex
	cancelActive  context.CancelFunc
	activeToken   *tuiTurnCancel
	activePrompt  string
	queuedCancels []*tuiTurnCancel

	programMu     sync.Mutex
	program       *tea.Program
	redrawPending atomic.Bool

	voiceEnabled    bool
	speechMu        sync.Mutex
	speechGen       uint64
	speechCancel    context.CancelFunc
	voiceMu         sync.Mutex
	voicePTT        *tuiVoicePTTSession
	voiceLiveOn     bool
	voiceLiveGen    uint64
	voiceLiveCancel context.CancelFunc
	voicePending    *tuiVoicePendingFollowUp
}

type tuiTurnCancel struct {
	cancel context.CancelFunc
}

type tuiVoicePTTSession struct {
	cancel     context.CancelFunc
	result     <-chan tuiVoiceCaptureResult
	sampleRate int
}

type tuiVoiceCaptureResult struct {
	pcm []byte
	err error
}

type tuiVoicePendingFollowUp struct {
	transcript   string
	activePrompt string
}

// NewTUIAdapter instantiates the standalone TUI adapter.
func NewTUIAdapter(gw *gateway.Gateway, in io.Reader, out io.Writer, sessionID string) *TUIAdapter {
	if sessionID == "" {
		sessionID = uuid.NewString()
	}
	if in == nil {
		in = os.Stdin
	}
	if out == nil {
		out = os.Stdout
	}

	state := NewUIState(sessionID)
	state.History = loadHistory(sessionID)
	demuxer := NewEventDemuxer(state)

	var agentSuggestions []AgentSuggestion
	if gw != nil {
		if catalog, err := gw.GetAgentCatalog(); err == nil {
			for id, ag := range catalog.Agents {
				agentSuggestions = append(agentSuggestions, AgentSuggestion{
					ID:          id,
					DisplayName: ag.DisplayName,
				})
			}
			if mgr, ok := catalog.Agents["manager"]; ok && mgr.AssignedModel != "" {
				state.AssignedModel = mgr.AssignedModel
			}
		}
		if active := gw.GetActiveAgent(sessionID); active != "" {
			state.ActiveAgent = active
		}
	}
	var engine *SuggestionEngine
	if len(agentSuggestions) == 0 {
		engine = NewSuggestionEngine([]string{"system", "browser", "research", "productivity", "memory", "curiosity", "config"})
	} else {
		engine = NewSuggestionEngineWithAgents(agentSuggestions)
	}
	if initialSkills, err := skills.Discover(); err == nil {
		engine.SetSkills(initialSkills)
	}

	a := &TUIAdapter{
		gw:           gw,
		sessionID:    sessionID,
		sessionEpoch: 1,
		draftSession: true,
		in:           in,
		out:          out,
		state:        state,
		engine:       engine,
		demuxer:      demuxer,
	}
	a.syncAssignedModel()
	return a
}

// SetDaemonProvider binds the background daemon supervisor provider to the adapter.
func (a *TUIAdapter) SetDaemonProvider(dp DaemonProvider) {
	a.daemonProvider = dp
}

// SetVoiceEnabled enables or disables automatic local TTS playback of final turn responses.
func (a *TUIAdapter) SetVoiceEnabled(enabled bool) {
	a.turnMu.Lock()
	defer a.turnMu.Unlock()
	a.voiceEnabled = enabled
}

// IsVoiceEnabled reports whether automatic TTS playback is active.
func (a *TUIAdapter) IsVoiceEnabled() bool {
	a.turnMu.Lock()
	defer a.turnMu.Unlock()
	return a.voiceEnabled
}

// StartInteractive launches the Bubble Tea application loop.
func (a *TUIAdapter) StartInteractive(ctx context.Context) error {
	file, ok := a.in.(*os.File)
	if !ok || !term.IsTerminal(int(file.Fd())) {
		return errors.New("tui adapter requires an interactive TTY input")
	}

	cfg, cfgErr := LoadConfig()
	if cfgErr != nil {
		a.state.AppendLog("WARN", "TUI config ignored: "+cfgErr.Error(), true)
		cfg = DefaultConfig()
	}

	// Capture stderr writes (e.g. background Gmail watcher or MCP warnings) into Logs
	// so they never corrupt the terminal UI.
	restoreStderr := a.captureStderr()
	defer restoreStderr()

	if a.daemonProvider != nil {
		for _, d := range a.daemonProvider.ListDaemons() {
			if d.Name == "gmail-watcher" {
				isErr := d.State == "STOPPED" || d.State == "DISABLED"
				a.state.AppendLog("WATCHER", fmt.Sprintf("%s [%s] — %s", d.Name, d.State, d.Detail), isErr)
			}
		}
	}

	defer a.ShutdownVoice()

	if a.gw != nil {
		sessionID, epoch := a.currentSessionSnapshot()
		if detail, err := a.gw.GetSession(ctx, sessionID, 0); err == nil && detail != nil {
			a.state.mu.Lock()
			a.state.SessionTitle = detail.Session.Title
			a.state.mu.Unlock()
		}
		a.bindAutonomousConsumer(ctx, sessionID, epoch)
		defer a.unbindAutonomousConsumer()
	}

	model := newAppModel(ctx, a, cfg)
	opts := []tea.ProgramOption{tea.WithMouseAllMotion(), tea.WithInput(file)}
	if outFile, ok := a.out.(*os.File); ok {
		opts = append(opts, tea.WithOutput(outFile))
	}
	if cfg.AltScreenEnabled() {
		opts = append(opts, tea.WithAltScreen())
	}
	program := tea.NewProgram(model, opts...)
	a.setProgram(program)
	defer a.setProgram(nil)

	done := make(chan struct{})
	defer close(done)
	go func() {
		select {
		case <-ctx.Done():
			program.Quit()
		case <-done:
		}
	}()

	_, err := program.Run()
	return err
}

func (a *TUIAdapter) setProgram(p *tea.Program) {
	a.programMu.Lock()
	a.program = p
	a.programMu.Unlock()
}

func (a *TUIAdapter) captureStderr() func() {
	origStderr := os.Stderr
	origFd, err := syscall.Dup(int(origStderr.Fd()))
	if err != nil {
		return func() {}
	}

	rPipe, wPipe, err := os.Pipe()
	if err != nil {
		_ = syscall.Close(origFd)
		return func() {}
	}

	if err := syscall.Dup2(int(wPipe.Fd()), int(origStderr.Fd())); err != nil {
		_ = rPipe.Close()
		_ = wPipe.Close()
		_ = syscall.Close(origFd)
		return func() {}
	}

	os.Stderr = wPipe
	log.SetOutput(wPipe)

	done := make(chan struct{})
	go func() {
		defer close(done)
		scanner := bufio.NewScanner(rPipe)
		scanner.Buffer(make([]byte, 4096), 64*1024)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" {
				continue
			}
			lower := strings.ToLower(line)
			isErr := strings.Contains(lower, "error") ||
				strings.Contains(lower, "failed") ||
				strings.Contains(lower, "expired") ||
				strings.Contains(lower, "revoked") ||
				strings.Contains(lower, "warning") ||
				strings.Contains(line, "⚠️")
			a.state.AppendLog("STDERR", line, isErr)
			a.triggerRedraw()
		}
	}()

	return func() {
		_ = syscall.Dup2(origFd, int(origStderr.Fd()))
		_ = syscall.Close(origFd)
		os.Stderr = origStderr
		log.SetOutput(origStderr)
		_ = wPipe.Close()
		_ = rPipe.Close()
		<-done
	}
}

func (a *TUIAdapter) syncAssignedModel() {
	if a.gw == nil {
		return
	}
	catalog, err := a.gw.GetAgentCatalog()
	if err != nil || catalog == nil {
		return
	}
	a.state.mu.Lock()
	target := a.state.ActiveAgent
	if target == "" || target == "auto" {
		target = "manager"
	}
	if ag, ok := catalog.Agents[target]; ok && ag.AssignedModel != "" {
		a.state.AssignedModel = ag.AssignedModel
	}
	a.state.mu.Unlock()
}

func (a *TUIAdapter) triggerRedraw() {
	a.programMu.Lock()
	p := a.program
	a.programMu.Unlock()
	if p == nil {
		return
	}
	// Program.Send can block when invoked from inside Update; dispatch
	// asynchronously and coalesce bursts of redraw requests.
	if !a.redrawPending.CompareAndSwap(false, true) {
		return
	}
	go func() {
		defer a.redrawPending.Store(false)
		p.Send(refreshMsg{})
	}()
}
