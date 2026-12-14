package web

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
)

var (
	// ErrMemoryItemNotFound indicates a requested memory entry, vault doc, or curiosity item was not found.
	ErrMemoryItemNotFound = errors.New("memory item not found")
	// ErrInvalidMemoryPath indicates an unsafe or invalid vault path.
	ErrInvalidMemoryPath = errors.New("invalid memory path")
)

// WebMemoryEntry represents a structured memory item exposed to the web UI.
type WebMemoryEntry struct {
	ID        string `json:"id"`
	Tier      string `json:"tier"` // preference | account | fact
	Title     string `json:"title"`
	Detail    string `json:"detail"`
	Source    string `json:"source"`
	UpdatedAt string `json:"updated_at"`
}

// WebVaultDocument represents a Markdown file inside the Layer 5 Memory Vault.
type WebVaultDocument struct {
	ID          string `json:"id"`
	Filename    string `json:"filename"`
	Title       string `json:"title"`
	Description string `json:"description"`
	UpdatedAt   string `json:"updated_at"`
	Content     string `json:"content"`
}

// WebCuriosityQuestion represents a proactive discovery question and optional user answer.
type WebCuriosityQuestion struct {
	ID            string   `json:"id"`
	Question      string   `json:"question"`
	Context       string   `json:"context"`
	Suggestions   []string `json:"suggestions"`
	AnsweredValue string   `json:"answered_value,omitempty"`
}

// MemoryService decouples web handlers from Layer 5 SQLite and Markdown vault persistence.
type MemoryService interface {
	ListEntries(ctx context.Context) ([]WebMemoryEntry, error)
	CreateEntry(ctx context.Context, tier, title, detail string) (*WebMemoryEntry, error)
	DeleteEntry(ctx context.Context, id string) error
	ListVaultDocs(ctx context.Context) ([]WebVaultDocument, error)
	UpdateVaultDoc(ctx context.Context, id, content string) (*WebVaultDocument, error)
	ListCuriosityQuestions(ctx context.Context) ([]WebCuriosityQuestion, error)
	AnswerCuriosityQuestion(ctx context.Context, id, answer string) (*WebCuriosityQuestion, error)
}

// SetMemoryService attaches a memory vault service to the web adapter.
func (a *WebAdapter) SetMemoryService(svc MemoryService) {
	a.memorySvc = svc
}

func (a *WebAdapter) registerMemoryRoutes() {
	a.mux.HandleFunc("GET /api/memory/entries", a.handleListMemoryEntries)
	a.mux.HandleFunc("POST /api/memory/entries", a.handleCreateMemoryEntry)
	a.mux.HandleFunc("DELETE /api/memory/entries/{id}", a.handleDeleteMemoryEntry)
	a.mux.HandleFunc("GET /api/memory/vault", a.handleListVaultDocs)
	a.mux.HandleFunc("PUT /api/memory/vault/{id}", a.handleUpdateVaultDoc)
	a.mux.HandleFunc("GET /api/memory/curiosity", a.handleListCuriosity)
	a.mux.HandleFunc("POST /api/memory/curiosity/{id}/answer", a.handleAnswerCuriosity)
}

func (a *WebAdapter) handleListMemoryEntries(w http.ResponseWriter, r *http.Request) {
	if a.memorySvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "memory_unavailable", "memory service not configured")
		return
	}
	entries, err := a.memorySvc.ListEntries(r.Context())
	if err != nil {
		writeMemoryErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"entries": entries})
}

func (a *WebAdapter) handleCreateMemoryEntry(w http.ResponseWriter, r *http.Request) {
	if a.memorySvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "memory_unavailable", "memory service not configured")
		return
	}
	var payload struct {
		Tier   string `json:"tier"`
		Title  string `json:"title"`
		Detail string `json:"detail"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	if strings.TrimSpace(payload.Title) == "" || strings.TrimSpace(payload.Detail) == "" {
		writeAPIError(w, http.StatusBadRequest, "invalid_memory", "title and detail are required")
		return
	}
	created, err := a.memorySvc.CreateEntry(r.Context(), payload.Tier, payload.Title, payload.Detail)
	if err != nil {
		writeMemoryErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (a *WebAdapter) handleDeleteMemoryEntry(w http.ResponseWriter, r *http.Request) {
	if a.memorySvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "memory_unavailable", "memory service not configured")
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	if err := a.memorySvc.DeleteEntry(r.Context(), id); err != nil {
		writeMemoryErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted", "id": id})
}

func (a *WebAdapter) handleListVaultDocs(w http.ResponseWriter, r *http.Request) {
	if a.memorySvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "memory_unavailable", "memory service not configured")
		return
	}
	docs, err := a.memorySvc.ListVaultDocs(r.Context())
	if err != nil {
		writeMemoryErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"documents": docs})
}

func (a *WebAdapter) handleUpdateVaultDoc(w http.ResponseWriter, r *http.Request) {
	if a.memorySvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "memory_unavailable", "memory service not configured")
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	var payload struct {
		Content string `json:"content"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	updated, err := a.memorySvc.UpdateVaultDoc(r.Context(), id, payload.Content)
	if err != nil {
		writeMemoryErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (a *WebAdapter) handleListCuriosity(w http.ResponseWriter, r *http.Request) {
	if a.memorySvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "memory_unavailable", "memory service not configured")
		return
	}
	questions, err := a.memorySvc.ListCuriosityQuestions(r.Context())
	if err != nil {
		writeMemoryErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"questions": questions})
}

func (a *WebAdapter) handleAnswerCuriosity(w http.ResponseWriter, r *http.Request) {
	if a.memorySvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "memory_unavailable", "memory service not configured")
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	var payload struct {
		Answer string `json:"answer"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	if strings.TrimSpace(payload.Answer) == "" {
		writeAPIError(w, http.StatusBadRequest, "invalid_answer", "answer is required")
		return
	}
	updated, err := a.memorySvc.AnswerCuriosityQuestion(r.Context(), id, payload.Answer)
	if err != nil {
		writeMemoryErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func writeMemoryErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrMemoryItemNotFound):
		writeAPIError(w, http.StatusNotFound, "memory_not_found", err.Error())
	case errors.Is(err, ErrInvalidMemoryPath):
		writeAPIError(w, http.StatusBadRequest, "invalid_memory_path", err.Error())
	default:
		writeAPIError(w, http.StatusInternalServerError, "memory_error", err.Error())
	}
}
