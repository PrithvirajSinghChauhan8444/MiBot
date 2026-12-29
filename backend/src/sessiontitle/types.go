package sessiontitle

import (
	"context"
	"errors"
	"time"
)

// Package sessiontitle owns session naming rules: instant first-input titles,
// delayed background refinement, and global title uniqueness.

var (
	// ErrEmptySessionID indicates a session identifier was omitted.
	ErrEmptySessionID = errors.New("session id is required")
	// ErrEmptyPrompt indicates a refinement prompt was omitted.
	ErrEmptyPrompt = errors.New("title prompt is required")
	// ErrEmptyTitle indicates a requested or generated title is empty.
	ErrEmptyTitle = errors.New("title cannot be empty")
	// ErrGeneratorUnavailable indicates no title generator was attached.
	ErrGeneratorUnavailable = errors.New("title generator is unavailable")
	// ErrRepositoryUnavailable indicates no title store adapter was attached.
	ErrRepositoryUnavailable = errors.New("title repository is unavailable")
	// ErrServiceClosed indicates the service is shutting down.
	ErrServiceClosed = errors.New("session title service is closed")
)

const (
	// DefaultMaxTitleRunes caps every generated or user-supplied title.
	DefaultMaxTitleRunes = 60
	// DefaultRefineDelay gives the conversation time to settle before repainting its title.
	DefaultRefineDelay = 5 * time.Second
	// DefaultRefineTimeout bounds the background generator call.
	DefaultRefineTimeout = 15 * time.Second
	// DefaultPersistTimeout bounds title store reads and writes.
	DefaultPersistTimeout = 3 * time.Second
)

// Config controls title generation and background refinement.
type Config struct {
	MaxTitleRunes  int
	RefineDelay    time.Duration
	RefineTimeout  time.Duration
	PersistTimeout time.Duration
	OnError        func(error)
}

func (c Config) withDefaults() Config {
	if c.MaxTitleRunes <= 0 {
		c.MaxTitleRunes = DefaultMaxTitleRunes
	}
	if c.RefineDelay <= 0 {
		c.RefineDelay = DefaultRefineDelay
	}
	if c.RefineTimeout <= 0 {
		c.RefineTimeout = DefaultRefineTimeout
	}
	if c.PersistTimeout <= 0 {
		c.PersistTimeout = DefaultPersistTimeout
	}
	if c.OnError == nil {
		c.OnError = func(error) {}
	}
	return c
}

// InitialTitle reports the title assigned synchronously from the first input.
type InitialTitle struct {
	Title string
	// Auto is true when the title was derived from the prompt rather than
	// preserved from a user-supplied prior title.
	Auto bool
}

// Repository is the narrow title persistence contract consumed by Service.
type Repository interface {
	GetTitle(ctx context.Context, sessionID string) (string, error)
	ListTitles(ctx context.Context, excludeSessionID string) ([]string, error)
	SetTitle(ctx context.Context, sessionID, title string) error
}

// Generator produces a concise title candidate from a user prompt.
type Generator interface {
	GenerateTitle(ctx context.Context, prompt string) (string, error)
}
