package context

import (
	stdctx "context"
	"fmt"
	"strings"
	"unicode/utf8"
)

// SessionStore is the narrow persistence contract this package depends on.
// It is implemented by an adapter over the concrete session store, wired
// at the composition root, so src/context never imports orchestrator code.
type SessionStore interface {
	GetOrCreateSession(ctx stdctx.Context, sessionID, userID, channel string) (*SessionContext, error)
	GetSession(ctx stdctx.Context, sessionID string) (*SessionContext, error)
	ListSessions(ctx stdctx.Context, filter ContextFilter) ([]SessionContext, error)
	UpdateSession(ctx stdctx.Context, sessionID string, patch ContextPatch) (*SessionContext, error)
	DeleteSession(ctx stdctx.Context, sessionID string) error
	ForkSession(ctx stdctx.Context, sourceSessionID, newSessionID, userID, channel string, upToMessageID int64) (*SessionContext, error)
	AppendMessage(ctx stdctx.Context, msg ChatMessage) error
	GetSessionHistory(ctx stdctx.Context, sessionID string, limit int) ([]ChatMessage, error)
	GetSessionHistoryAfter(ctx stdctx.Context, sessionID string, afterMessageID int64, limit int) ([]ChatMessage, error)
	GetLatestSessionForUser(ctx stdctx.Context, userID, channel string) (*SessionContext, error)
	SaveCheckpoint(ctx stdctx.Context, cp Checkpoint) error
	GetCheckpoint(ctx stdctx.Context, requestID string) (*Checkpoint, error)
	GetPendingCheckpointsBySession(ctx stdctx.Context, sessionID string) ([]Checkpoint, error)
	UpdateCheckpointStatus(ctx stdctx.Context, requestID string, status CheckpointStatus) error
}

// Service is the context store lifecycle API (spec §3.1). It owns title
// derivation and history-window defaults on top of a SessionStore.
type Service struct {
	store SessionStore
	cfg   Config
}

// NewService returns a Service backed by store, applying config defaults.
func NewService(store SessionStore, cfg Config) *Service {
	return &Service{store: store, cfg: cfg.withDefaults()}
}

// CreateContext gets or creates a persistent session, initializing its
// working state from storage and deriving a title from initialPrompt
// when the session is unnamed.
func (s *Service) CreateContext(ctx stdctx.Context, sessionID, userID, channel, initialPrompt string) (*SessionContext, error) {
	sess, err := s.store.GetOrCreateSession(ctx, sessionID, userID, channel)
	if err != nil {
		return nil, fmt.Errorf("create context %q: %w", sessionID, err)
	}
	if strings.TrimSpace(sess.Title) != "" {
		return sess, nil
	}
	title := DeriveTitleWithLimit(initialPrompt, s.cfg.Session.MaxTitleRunes)
	updated, err := s.store.UpdateSession(ctx, sess.SessionID, ContextPatch{Title: &title})
	if err != nil {
		return nil, fmt.Errorf("derive title for context %q: %w", sessionID, err)
	}
	if updated != nil {
		return updated, nil
	}
	sess.Title = title
	return sess, nil
}

// FindContext loads a session (by ID, or latest for user/channel) plus up
// to cfg.Session.DefaultHistoryWindow messages of history.
func (s *Service) FindContext(ctx stdctx.Context, query FindContextQuery) (*ContextLookupResult, error) {
	sess, err := s.resolveSession(ctx, query)
	if err != nil {
		return nil, err
	}
	limit := query.HistoryLimit
	if limit <= 0 {
		limit = s.cfg.Session.DefaultHistoryWindow
	}
	messages, err := s.store.GetSessionHistory(ctx, sess.SessionID, limit)
	if err != nil {
		return nil, fmt.Errorf("load history for context %q: %w", sess.SessionID, err)
	}
	return &ContextLookupResult{Session: sess, Messages: messages}, nil
}

func (s *Service) resolveSession(ctx stdctx.Context, query FindContextQuery) (*SessionContext, error) {
	if strings.TrimSpace(query.SessionID) != "" {
		sess, err := s.store.GetSession(ctx, query.SessionID)
		if err != nil {
			return nil, fmt.Errorf("find context %q: %w", query.SessionID, err)
		}
		return sess, nil
	}
	if strings.TrimSpace(query.UserID) != "" {
		sess, err := s.store.GetLatestSessionForUser(ctx, query.UserID, query.Channel)
		if err != nil {
			return nil, fmt.Errorf("find latest context for user %q: %w", query.UserID, err)
		}
		return sess, nil
	}
	if strings.TrimSpace(query.TurnID) != "" {
		return nil, fmt.Errorf("find context by turn_id %q: persistence has no turn index; pass session_id or user_id", query.TurnID)
	}
	return nil, fmt.Errorf("find context: session_id or user_id is required")
}

// ListContexts lists sessions ordered by most recently updated.
func (s *Service) ListContexts(ctx stdctx.Context, filter ContextFilter) ([]SessionContext, error) {
	sessions, err := s.store.ListSessions(ctx, filter)
	if err != nil {
		return nil, fmt.Errorf("list contexts: %w", err)
	}
	return sessions, nil
}

// ForkContext duplicates a session, its messages up to upToMessageID,
// summary, and working state into a new session.
func (s *Service) ForkContext(ctx stdctx.Context, sourceSessionID, newSessionID, userID, channel string, upToMessageID int64) (*SessionContext, error) {
	sess, err := s.store.ForkSession(ctx, sourceSessionID, newSessionID, userID, channel, upToMessageID)
	if err != nil {
		return nil, fmt.Errorf("fork context %q -> %q: %w", sourceSessionID, newSessionID, err)
	}
	return sess, nil
}

// DeleteContext permanently removes a session and its messages/checkpoints.
func (s *Service) DeleteContext(ctx stdctx.Context, sessionID string) error {
	if err := s.store.DeleteSession(ctx, sessionID); err != nil {
		return fmt.Errorf("delete context %q: %w", sessionID, err)
	}
	return nil
}

// PatchContext applies a partial metadata/working-state update.
func (s *Service) PatchContext(ctx stdctx.Context, sessionID string, patch ContextPatch) (*SessionContext, error) {
	updated, err := s.store.UpdateSession(ctx, sessionID, patch)
	if err != nil {
		return nil, fmt.Errorf("patch context %q: %w", sessionID, err)
	}
	return updated, nil
}

// AppendTurn persists a user or assistant message to the session timeline.
func (s *Service) AppendTurn(ctx stdctx.Context, sessionID string, msg ChatMessage) error {
	if strings.TrimSpace(msg.SessionID) == "" {
		msg.SessionID = sessionID
	}
	if err := s.store.AppendMessage(ctx, msg); err != nil {
		return fmt.Errorf("append turn to context %q: %w", sessionID, err)
	}
	return nil
}

// SaveCheckpoint persists a HITL approval checkpoint.
func (s *Service) SaveCheckpoint(ctx stdctx.Context, cp Checkpoint) error {
	if err := s.store.SaveCheckpoint(ctx, cp); err != nil {
		return fmt.Errorf("save checkpoint %q: %w", cp.RequestID, err)
	}
	return nil
}

// GetCheckpoint loads one checkpoint by request ID.
func (s *Service) GetCheckpoint(ctx stdctx.Context, requestID string) (*Checkpoint, error) {
	cp, err := s.store.GetCheckpoint(ctx, requestID)
	if err != nil {
		return nil, fmt.Errorf("get checkpoint %q: %w", requestID, err)
	}
	return cp, nil
}

// ResolveCheckpoint transitions a checkpoint to its resolved status.
func (s *Service) ResolveCheckpoint(ctx stdctx.Context, requestID string, status CheckpointStatus) error {
	if err := s.store.UpdateCheckpointStatus(ctx, requestID, status); err != nil {
		return fmt.Errorf("resolve checkpoint %q: %w", requestID, err)
	}
	return nil
}

// DeriveTitle normalizes whitespace and truncates cleanly at a word
// boundary to MaxSessionTitleRunes runes ("New Session" if empty).
func DeriveTitle(prompt string) string {
	return DeriveTitleWithLimit(prompt, MaxSessionTitleRunes)
}

// DeriveTitleWithLimit is DeriveTitle with an explicit rune cap.
func DeriveTitleWithLimit(prompt string, maxRunes int) string {
	if maxRunes <= 0 {
		maxRunes = MaxSessionTitleRunes
	}
	trimmed := strings.TrimSpace(prompt)
	if trimmed == "" {
		return "New Session"
	}
	if idx := strings.IndexAny(trimmed, "\r\n"); idx >= 0 {
		trimmed = strings.TrimSpace(trimmed[:idx])
	}
	trimmed = strings.Join(strings.Fields(trimmed), " ")
	if utf8.RuneCountInString(trimmed) <= maxRunes {
		return trimmed
	}
	runes := []rune(trimmed)
	cut := string(runes[:maxRunes])
	if lastSpace := strings.LastIndex(cut, " "); lastSpace > maxRunes/2 {
		cut = cut[:lastSpace]
	}
	return strings.TrimSpace(cut) + "..."
}
