package web

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
)

var (
	// ErrArtifactNotFound indicates the requested artifact does not exist.
	ErrArtifactNotFound = errors.New("artifact not found")
	// ErrInvalidArtifactPath indicates a path traversal or invalid artifact identifier.
	ErrInvalidArtifactPath = errors.New("invalid artifact path")
	// ErrArtifactNotEditable indicates the artifact is not a text-based editable file.
	ErrArtifactNotEditable = errors.New("artifact is not editable")
	// ErrTelegramNotConfigured indicates Telegram bot credentials/chat ID are not configured.
	ErrTelegramNotConfigured = errors.New("telegram bot is not configured")
)

// WebArtifact describes a saved artifact file inside artifacts_dir.
type WebArtifact struct {
	ID               string `json:"id"`
	Title            string `json:"title"`
	Filename         string `json:"filename"`
	Kind             string `json:"kind"` // diagram | document | transcript | report
	SizeBytes        int64  `json:"size_bytes"`
	SizeLabel        string `json:"size_label"`
	CreatedAt        string `json:"created_at"`
	Summary          string `json:"summary"`
	SourceHelper     string `json:"source_helper"`
	SharedToTelegram bool   `json:"shared_to_telegram"`
}

// WebArtifactContent holds raw bytes and content type for artifact retrieval.
type WebArtifactContent struct {
	Artifact    WebArtifact
	ContentType string
	Data        []byte
}

// ArtifactsService decouples web handlers from artifact storage and dispatch.
type ArtifactsService interface {
	ListArtifacts(ctx context.Context) ([]WebArtifact, error)
	ReadArtifact(ctx context.Context, id string) (*WebArtifactContent, error)
	UpdateArtifact(ctx context.Context, id string, content []byte) (*WebArtifact, error)
	ShareToTelegram(ctx context.Context, id string) (*WebArtifact, error)
}

const maxArtifactEditBytes = 10 << 20

// SetArtifactsService attaches an artifacts service to the web adapter.
func (a *WebAdapter) SetArtifactsService(svc ArtifactsService) {
	a.artifactsSvc = svc
}

func (a *WebAdapter) registerArtifactRoutes() {
	a.mux.HandleFunc("GET /api/artifacts", a.handleListArtifacts)
	a.mux.HandleFunc("GET /api/artifacts/{id}", a.handleGetArtifact)
	a.mux.HandleFunc("PUT /api/artifacts/{id}/content", a.handleUpdateArtifact)
	a.mux.HandleFunc("POST /api/artifacts/{id}/share-telegram", a.handleShareArtifactTelegram)
}

func (a *WebAdapter) handleListArtifacts(w http.ResponseWriter, r *http.Request) {
	if a.artifactsSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "artifacts_unavailable", "artifacts service not configured")
		return
	}
	items, err := a.artifactsSvc.ListArtifacts(r.Context())
	if err != nil {
		writeArtifactErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"artifacts": items})
}

func (a *WebAdapter) handleGetArtifact(w http.ResponseWriter, r *http.Request) {
	if a.artifactsSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "artifacts_unavailable", "artifacts service not configured")
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	content, err := a.artifactsSvc.ReadArtifact(r.Context(), id)
	if err != nil {
		writeArtifactErr(w, err)
		return
	}
	if r.URL.Query().Get("download") == "1" {
		w.Header().Set("Content-Type", content.ContentType)
		w.Header().Set("Content-Disposition", "attachment; filename=\""+content.Artifact.Filename+"\"")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(content.Data)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"artifact":     content.Artifact,
		"content_type": content.ContentType,
		"content":      string(content.Data),
	})
}

func (a *WebAdapter) handleUpdateArtifact(w http.ResponseWriter, r *http.Request) {
	if a.artifactsSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "artifacts_unavailable", "artifacts service not configured")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxArtifactEditBytes)
	var payload struct {
		Content string `json:"content"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_request", "invalid artifact content payload")
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	updated, err := a.artifactsSvc.UpdateArtifact(r.Context(), id, []byte(payload.Content))
	if err != nil {
		writeArtifactErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (a *WebAdapter) handleShareArtifactTelegram(w http.ResponseWriter, r *http.Request) {
	if a.artifactsSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "artifacts_unavailable", "artifacts service not configured")
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	updated, err := a.artifactsSvc.ShareToTelegram(r.Context(), id)
	if err != nil {
		writeArtifactErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func writeArtifactErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrArtifactNotFound):
		writeAPIError(w, http.StatusNotFound, "artifact_not_found", err.Error())
	case errors.Is(err, ErrInvalidArtifactPath):
		writeAPIError(w, http.StatusBadRequest, "invalid_artifact_path", err.Error())
	case errors.Is(err, ErrArtifactNotEditable):
		writeAPIError(w, http.StatusUnsupportedMediaType, "artifact_not_editable", err.Error())
	case errors.Is(err, ErrTelegramNotConfigured):
		writeAPIError(w, http.StatusServiceUnavailable, "telegram_not_configured", err.Error())
	default:
		writeAPIError(w, http.StatusInternalServerError, "artifact_error", err.Error())
	}
}
