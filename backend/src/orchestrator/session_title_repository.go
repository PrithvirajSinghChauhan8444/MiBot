package orchestrator

import (
	"context"

	"assistant/src/orchestrator/controller"
	"assistant/src/orchestrator/session"
	"assistant/src/sessiontitle"
)

type sessionTitleRepository struct {
	store session.Store
}

var _ sessiontitle.Repository = (*sessionTitleRepository)(nil)

func newSessionTitleRepository(store session.Store) *sessionTitleRepository {
	return &sessionTitleRepository{store: store}
}

func (r *sessionTitleRepository) GetTitle(ctx context.Context, sessionID string) (string, error) {
	sess, err := r.store.GetSession(ctx, sessionID)
	if err != nil {
		return "", err
	}
	return sess.Title, nil
}

func (r *sessionTitleRepository) ListTitles(ctx context.Context, excludeSessionID string) ([]string, error) {
	return r.store.ListSessionTitles(ctx, excludeSessionID)
}

func (r *sessionTitleRepository) SetTitle(ctx context.Context, sessionID, title string) error {
	_, err := r.store.UpdateSession(ctx, sessionID, session.SessionPatch{Title: &title})
	return err
}

type controllerTitleGenerator struct {
	controller *controller.Controller
}

var _ sessiontitle.Generator = controllerTitleGenerator{}

func (g controllerTitleGenerator) GenerateTitle(ctx context.Context, prompt string) (string, error) {
	if g.controller == nil {
		return "", sessiontitle.ErrGeneratorUnavailable
	}
	return g.controller.GenerateSessionTitle(ctx, prompt)
}
