package tui

import (
	"strings"
	"sync"
	"time"

	"assistant/src/gateway"
	"assistant/src/gateway/watchers/gmail"
)

// ConversationRole identifies the author of a TUI conversation entry.
type ConversationRole string

const (
	RoleSystem    ConversationRole = "system"
	RoleUser      ConversationRole = "user"
	RoleAssistant ConversationRole = "assistant"
	RoleError     ConversationRole = "error"
)

// ConversationMessage stores a structured conversation turn for width-aware Markdown rendering.
type ConversationMessage struct {
	Role        ConversationRole
	Agent       string
	Content     string
	Timestamp   time.Time
	Activities  []ActivityItem
	cachedWidth int
	cachedTheme string
	cachedLines []string
}

// UIState is the central synchronized state for the TUI adapter.
type UIState struct {
	mu sync.Mutex

	// Dimensions
	Width  int
	Height int

	// View Controls
	ShowLogsPane  bool
	ShowMailsPane bool
	Focus         FocusPane

	// Intercepted Mails Viewer
	MailItems           []gmail.InterceptedEmail
	SelectedMail        int
	MailDetailScroll    int
	MaxMailDetailScroll int

	// Resume Session Picker
	ShowResumePane  bool
	ResumeSessions  []gateway.SessionInfo
	SelectedSession int

	// Conversation Viewport
	Messages          []ConversationMessage
	ConversationLines []string
	ActiveResponse    strings.Builder
	ResponseScroll    int
	MaxResponseScroll int
	IsGenerating      bool
	SpinnerTick       int
	TurnStartedAt     time.Time
	Activities        []ActivityItem

	// Telemetry & Logs
	Logs          []LogEntry
	LogsScroll    int
	MaxLogsScroll int

	// Input Bar & Editing
	InputBuffer  []rune
	CursorPos    int
	History      []string
	HistoryIndex int

	// Auto-Suggestion Popup
	Suggestions      []SuggestionItem
	SelectedSuggest  int
	IsSuggestVisible bool
	ActiveWordStart  int
	ActivePrefix     string
	SuggestNavigated bool

	// Interactive Human-in-the-Loop Approval
	PendingHITL *gateway.HITLApprovalPrompt

	// Status & Metadata
	SessionID     string
	SessionTitle  string
	ActiveAgent   string
	ActiveSkill   string
	AssignedModel string
	StatusMessage string
	ErrorMessage  string
	VoiceStatus   string
	LastActivity  time.Time
}

// NewUIState initializes default state values.
func NewUIState(sessionID string) *UIState {
	return &UIState{
		Width:         100,
		Height:        30,
		ShowLogsPane:  true,
		Focus:         FocusConversation,
		History:       []string{},
		HistoryIndex:  -1,
		SessionID:     sessionID,
		ActiveAgent:   "manager",
		AssignedModel: "auto",
		LastActivity:  time.Now(),
	}
}

// AppendMessage records a conversation message for width-aware Markdown rendering (thread-safe).
func (s *UIState) AppendMessage(role ConversationRole, content string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.appendMessageLocked(role, s.ActiveAgent, content)
}

func (s *UIState) appendMessageLocked(role ConversationRole, agent, content string) {
	s.appendMessageAtLocked(role, agent, content, time.Now())
}

func (s *UIState) appendMessageAtLocked(role ConversationRole, agent, content string, ts time.Time) {
	if strings.TrimSpace(content) == "" {
		return
	}
	if ts.IsZero() {
		ts = time.Now()
	}
	s.Messages = append(s.Messages, ConversationMessage{
		Role:      role,
		Agent:     agent,
		Content:   content,
		Timestamp: ts,
	})

	switch role {
	case RoleUser:
		s.ConversationLines = append(s.ConversationLines, "User: "+content)
	case RoleAssistant:
		lines := strings.Split(content, "\n")
		for i, line := range lines {
			if i == 0 {
				s.ConversationLines = append(s.ConversationLines, "Assistant: "+line)
			} else {
				s.ConversationLines = append(s.ConversationLines, "           "+line)
			}
		}
	case RoleError:
		s.ConversationLines = append(s.ConversationLines, "Error: "+content)
	default:
		s.ConversationLines = append(s.ConversationLines, strings.Split(content, "\n")...)
	}
	s.LastActivity = time.Now()
}

// ClearMessages clears conversation history and resets scroll (thread-safe).
func (s *UIState) ClearMessages() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.Messages = nil
	s.ConversationLines = nil
	s.ResponseScroll = 0
	s.MaxResponseScroll = 0
	s.Activities = nil
}

// OpenResumePane switches the UI into session-selection mode (thread-safe).
func (s *UIState) OpenResumePane(sessions []gateway.SessionInfo) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ResumeSessions = append([]gateway.SessionInfo(nil), sessions...)
	s.ShowResumePane = len(s.ResumeSessions) > 0
	s.ShowMailsPane = false
	s.IsSuggestVisible = false
	s.Suggestions = nil
	s.SuggestNavigated = false
	s.SelectedSession = 0
	for i := range s.ResumeSessions {
		if s.ResumeSessions[i].SessionID == s.SessionID {
			s.SelectedSession = i
			break
		}
	}
}

// CloseResumePane exits session-selection mode (thread-safe).
func (s *UIState) CloseResumePane() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ShowResumePane = false
	s.ResumeSessions = nil
	s.SelectedSession = 0
}

// MoveSessionSelection moves the resume-pane highlight by delta rows (thread-safe).
func (s *UIState) MoveSessionSelection(delta int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.ResumeSessions) == 0 {
		s.SelectedSession = 0
		return
	}
	next := s.SelectedSession + delta
	if next < 0 {
		next = 0
	}
	if next >= len(s.ResumeSessions) {
		next = len(s.ResumeSessions) - 1
	}
	s.SelectedSession = next
}

// ApplyDraftSession resets the UI to a fresh, unpersisted session home screen.
func (s *UIState) ApplyDraftSession(sessionID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.SessionID = sessionID
	s.SessionTitle = ""
	s.ActiveAgent = "manager"
	s.ActiveSkill = ""
	s.Messages = nil
	s.ConversationLines = nil
	s.ActiveResponse.Reset()
	s.ResponseScroll = 0
	s.MaxResponseScroll = 0
	s.IsGenerating = false
	s.TurnStartedAt = time.Time{}
	s.Activities = nil
	s.StatusMessage = ""
	s.ErrorMessage = ""
	s.PendingHITL = nil
	s.ShowMailsPane = false
	s.ShowResumePane = false
	s.ResumeSessions = nil
	s.SelectedSession = 0
	s.History = loadHistory(sessionID)
	s.HistoryIndex = -1
	s.clearInputBufferLocked()
	s.LastActivity = time.Now()
}

// ApplySessionResume hydrates the viewport from a resumed session's persisted history (thread-safe).
func (s *UIState) ApplySessionResume(sessionID, sessionTitle, activeAgent, notice string, history []gateway.SessionMessage, pending *gateway.HITLApprovalPrompt) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.applySessionResumeLocked(sessionID, sessionTitle, activeAgent, notice, history, pending)
}

// applySessionResumeLocked replaces conversation state with hydrated session history.
func (s *UIState) applySessionResumeLocked(sessionID, sessionTitle, activeAgent, notice string, history []gateway.SessionMessage, pending *gateway.HITLApprovalPrompt) {
	s.SessionID = sessionID
	s.SessionTitle = strings.TrimSpace(sessionTitle)
	agent := strings.TrimSpace(activeAgent)
	if agent == "" || agent == "auto" {
		agent = "manager"
	}
	s.ActiveAgent = agent
	s.Messages = nil
	s.ConversationLines = nil
	s.ActiveResponse.Reset()
	s.ResponseScroll = 0
	s.MaxResponseScroll = 0
	s.IsGenerating = false
	s.TurnStartedAt = time.Time{}
	s.Activities = nil
	s.StatusMessage = ""
	s.ErrorMessage = ""
	s.History = loadHistory(sessionID)
	s.HistoryIndex = -1
	s.PendingHITL = pending
	s.ShowResumePane = false
	s.ResumeSessions = nil
	s.SelectedSession = 0
	s.ShowMailsPane = false
	s.clearInputBufferLocked()

	if notice != "" {
		s.appendMessageAtLocked(RoleSystem, agent, notice, time.Now())
	}
	for _, msg := range history {
		role := conversationRoleFromHistory(msg.Role)
		msgAgent := strings.TrimSpace(msg.AgentName)
		if role == RoleAssistant && (msgAgent == "" || msgAgent == "user") {
			msgAgent = agent
		}
		s.appendMessageAtLocked(role, msgAgent, msg.Content, msg.CreatedAt)
	}
	s.LastActivity = time.Now()
}

func conversationRoleFromHistory(role string) ConversationRole {
	switch strings.ToLower(strings.TrimSpace(role)) {
	case "user":
		return RoleUser
	case "assistant":
		return RoleAssistant
	case "error":
		return RoleError
	default:
		return RoleSystem
	}
}

// SetMailItems updates the intercepted mail snapshot and clamps the active selection (thread-safe).
func (s *UIState) SetMailItems(items []gmail.InterceptedEmail) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.MailItems = items
	if len(s.MailItems) == 0 {
		s.SelectedMail = 0
		s.MailDetailScroll = 0
		return
	}
	if s.SelectedMail >= len(s.MailItems) {
		s.SelectedMail = len(s.MailItems) - 1
	}
	if s.SelectedMail < 0 {
		s.SelectedMail = 0
	}
}

// AppendLog adds an operational telemetry log entry (thread-safe).
func (s *UIState) AppendLog(category, message string, isError bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.appendLogLocked(category, message, isError)
}

func (s *UIState) appendLogLocked(category, message string, isError bool) {
	clean := strings.TrimSpace(strings.ReplaceAll(message, "\r", ""))
	if clean == "" {
		return
	}
	entry := LogEntry{
		Timestamp: time.Now(),
		Category:  category,
		Message:   clean,
		IsError:   isError,
	}
	s.Logs = append(s.Logs, entry)
	if len(s.Logs) > 400 {
		s.Logs = s.Logs[len(s.Logs)-400:]
	}
	s.LastActivity = time.Now()
}

// ResetInput clears the input prompt after submission.
func (s *UIState) ResetInput() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.resetInputLocked()
}

func (s *UIState) resetInputLocked() {
	if len(s.InputBuffer) > 0 {
		text := string(s.InputBuffer)
		if len(s.History) == 0 || s.History[len(s.History)-1] != text {
			s.History = append(s.History, text)
		}
	}
	s.clearInputBufferLocked()
}

func (s *UIState) resetSecretInputLocked() {
	clear(s.InputBuffer)
	s.clearInputBufferLocked()
}

func (s *UIState) clearInputBufferLocked() {
	s.InputBuffer = nil
	s.CursorPos = 0
	s.HistoryIndex = -1
	s.IsSuggestVisible = false
	s.Suggestions = nil
	s.SelectedSuggest = 0
	s.SuggestNavigated = false
}
