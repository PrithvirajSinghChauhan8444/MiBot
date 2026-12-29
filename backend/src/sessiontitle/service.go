package sessiontitle

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"
)

type scheduledRefinement struct {
	sessionID     string
	prompt        string
	expectedTitle string
	timer         *time.Timer
	started       bool
}

// Service assigns instant unique titles and runs delayed background refinement.
type Service struct {
	repo      Repository
	generator Generator
	cfg       Config

	writeMu sync.Mutex

	pendingMu sync.Mutex
	pending   map[string]*scheduledRefinement
	closed    bool
	wg        sync.WaitGroup
}

// NewService constructs a title service. A nil repository disables persistence;
// callers are expected to provide one in production.
func NewService(repo Repository, generator Generator, cfg Config) *Service {
	return &Service{
		repo:      repo,
		generator: generator,
		cfg:       cfg.withDefaults(),
		pending:   make(map[string]*scheduledRefinement),
	}
}

// AssignInitialTitle synchronously derives a unique title from the opening
// prompt. Existing explicit titles are preserved and reported with Auto=false.
func (s *Service) AssignInitialTitle(ctx context.Context, sessionID, prompt string) (InitialTitle, error) {
	if s == nil || s.repo == nil {
		return InitialTitle{}, ErrRepositoryUnavailable
	}
	if strings.TrimSpace(sessionID) == "" {
		return InitialTitle{}, ErrEmptySessionID
	}
	raw := DeriveTitle(prompt, s.cfg.MaxTitleRunes)
	persistCtx, cancel := context.WithTimeout(ctx, s.cfg.PersistTimeout)
	defer cancel()

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	current, err := s.repo.GetTitle(persistCtx, sessionID)
	if err != nil {
		return InitialTitle{}, err
	}
	if strings.TrimSpace(current) != "" && current != raw {
		return InitialTitle{Title: current, Auto: false}, nil
	}
	unique, err := s.uniqueTitleLocked(persistCtx, sessionID, raw)
	if err != nil {
		return InitialTitle{}, err
	}
	if unique != current {
		if err := s.repo.SetTitle(persistCtx, sessionID, unique); err != nil {
			return InitialTitle{}, err
		}
	}
	return InitialTitle{Title: unique, Auto: true}, nil
}

// SetUniqueTitle persists a normalized, globally unique title for a session.
// Manual renames and generated title updates share this serialization point.
func (s *Service) SetUniqueTitle(ctx context.Context, sessionID, desired string) (string, error) {
	if s == nil || s.repo == nil {
		return "", ErrRepositoryUnavailable
	}
	if strings.TrimSpace(sessionID) == "" {
		return "", ErrEmptySessionID
	}
	if strings.TrimSpace(desired) == "" {
		return "", ErrEmptyTitle
	}
	base := DeriveTitle(desired, s.cfg.MaxTitleRunes)
	persistCtx, cancel := context.WithTimeout(ctx, s.cfg.PersistTimeout)
	defer cancel()

	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	current, err := s.repo.GetTitle(persistCtx, sessionID)
	if err != nil {
		return "", err
	}
	unique, err := s.uniqueTitleLocked(persistCtx, sessionID, base)
	if err != nil {
		return "", err
	}
	if unique != current {
		if err := s.repo.SetTitle(persistCtx, sessionID, unique); err != nil {
			return "", err
		}
	}
	return unique, nil
}

// ScheduleRefinement queues a delayed background title refinement for the
// session's current title. The timer is replaced if called again for the same
// session before it fires.
func (s *Service) ScheduleRefinement(ctx context.Context, sessionID, prompt string) error {
	if s == nil || s.repo == nil {
		return ErrRepositoryUnavailable
	}
	if s.generator == nil {
		return ErrGeneratorUnavailable
	}
	if strings.TrimSpace(sessionID) == "" {
		return ErrEmptySessionID
	}
	if strings.TrimSpace(prompt) == "" {
		return ErrEmptyPrompt
	}
	persistCtx, cancel := context.WithTimeout(ctx, s.cfg.PersistTimeout)
	expectedTitle, err := s.repo.GetTitle(persistCtx, sessionID)
	cancel()
	if err != nil {
		return err
	}
	if strings.TrimSpace(expectedTitle) == "" {
		return ErrEmptyTitle
	}
	return s.schedule(scheduledRefinement{
		sessionID:     sessionID,
		prompt:        prompt,
		expectedTitle: expectedTitle,
	})
}

// RefineNow runs title generation synchronously, preserving any manual rename
// made while generation was in flight.
func (s *Service) RefineNow(ctx context.Context, sessionID, prompt string) (string, error) {
	if s == nil || s.repo == nil {
		return "", ErrRepositoryUnavailable
	}
	if s.generator == nil {
		return "", ErrGeneratorUnavailable
	}
	if strings.TrimSpace(sessionID) == "" {
		return "", ErrEmptySessionID
	}
	if strings.TrimSpace(prompt) == "" {
		return "", ErrEmptyPrompt
	}
	persistCtx, cancel := context.WithTimeout(ctx, s.cfg.PersistTimeout)
	expectedTitle, err := s.repo.GetTitle(persistCtx, sessionID)
	cancel()
	if err != nil {
		return "", err
	}
	title, _, err := s.refine(ctx, sessionID, prompt, expectedTitle)
	return title, err
}

// Close stops pending background timers and waits for in-flight refinements.
func (s *Service) Close() {
	if s == nil {
		return
	}
	s.pendingMu.Lock()
	s.closed = true
	for sessionID, job := range s.pending {
		if job.timer != nil {
			job.timer.Stop()
		}
		if !job.started {
			job.started = true
			s.wg.Done()
		}
		delete(s.pending, sessionID)
	}
	s.pendingMu.Unlock()
	s.wg.Wait()
}

func (s *Service) schedule(job scheduledRefinement) error {
	s.pendingMu.Lock()
	defer s.pendingMu.Unlock()
	if s.closed {
		return ErrServiceClosed
	}
	if existing, ok := s.pending[job.sessionID]; ok {
		if existing.timer != nil {
			existing.timer.Stop()
		}
		if !existing.started {
			existing.started = true
			s.wg.Done()
		}
		delete(s.pending, job.sessionID)
	}

	entry := &scheduledRefinement{
		sessionID:     job.sessionID,
		prompt:        job.prompt,
		expectedTitle: job.expectedTitle,
	}
	s.pending[job.sessionID] = entry
	s.wg.Add(1)
	entry.timer = time.AfterFunc(s.cfg.RefineDelay, func() {
		s.runScheduledEntry(entry)
	})
	return nil
}

func (s *Service) runScheduledEntry(entry *scheduledRefinement) {
	s.pendingMu.Lock()
	current, ok := s.pending[entry.sessionID]
	if !ok || current != entry || entry.started {
		s.pendingMu.Unlock()
		return
	}
	entry.started = true
	delete(s.pending, entry.sessionID)
	s.pendingMu.Unlock()
	defer s.wg.Done()

	if _, _, err := s.refine(context.Background(), entry.sessionID, entry.prompt, entry.expectedTitle); err != nil {
		s.cfg.OnError(fmt.Errorf("failed to refine session title for %q: %w", entry.sessionID, err))
	}
}

func (s *Service) refine(ctx context.Context, sessionID, prompt, expectedTitle string) (string, bool, error) {
	genCtx, genCancel := context.WithTimeout(ctx, s.cfg.RefineTimeout)
	raw, err := s.generator.GenerateTitle(genCtx, prompt)
	genCancel()
	if err != nil {
		return "", false, err
	}
	candidate := CleanGeneratedTitle(raw, s.cfg.MaxTitleRunes)
	if candidate == "" {
		return expectedTitle, false, nil
	}

	persistCtx, persistCancel := context.WithTimeout(context.WithoutCancel(ctx), s.cfg.PersistTimeout)
	defer persistCancel()
	s.writeMu.Lock()
	defer s.writeMu.Unlock()

	current, err := s.repo.GetTitle(persistCtx, sessionID)
	if err != nil {
		return "", false, err
	}
	if current != expectedTitle {
		return current, false, nil
	}
	unique, err := s.uniqueTitleLocked(persistCtx, sessionID, candidate)
	if err != nil {
		return "", false, err
	}
	if unique == current {
		return current, false, nil
	}
	if err := s.repo.SetTitle(persistCtx, sessionID, unique); err != nil {
		return "", false, err
	}
	return unique, true, nil
}

func (s *Service) uniqueTitleLocked(ctx context.Context, sessionID, base string) (string, error) {
	existing, err := s.repo.ListTitles(ctx, sessionID)
	if err != nil {
		return "", err
	}
	return uniqueTitleCandidate(base, existing, s.cfg.MaxTitleRunes), nil
}
