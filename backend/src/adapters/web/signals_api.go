package web

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"assistant/src/signals"
)

// SignalService exposes system signal state, custom signal tasks, and signal emission to the web adapter.
type SignalService interface {
	State(ctx context.Context) signals.AssistantState
	CreateTask(ctx context.Context, input signals.CreateTaskInput) (*signals.SignalTask, error)
	ListTasks(ctx context.Context, signalName string) ([]signals.SignalTask, error)
	UpdateTask(ctx context.Context, id string, patch signals.UpdateTaskInput) (*signals.SignalTask, error)
	DeleteTask(ctx context.Context, id string) error
	Emit(ctx context.Context, signalName, source string, payload map[string]string) ([]signals.SignalRunRecord, error)
}

// SetSignalService attaches a signal dispatcher service to the web adapter.
func (a *WebAdapter) SetSignalService(svc SignalService) {
	a.signalSvc = svc
}

// GET /api/signals/state - Inspect live assistant state.
func (a *WebAdapter) handleSignalState(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if a.signalSvc == nil {
		http.Error(w, "signal service not configured", http.StatusServiceUnavailable)
		return
	}
	writeJSON(w, http.StatusOK, a.signalSvc.State(r.Context()))
}

// GET/POST/PUT/PATCH/DELETE /api/signals/tasks - Manage signal-driven custom assistant tasks.
func (a *WebAdapter) handleSignalTasks(w http.ResponseWriter, r *http.Request) {
	if a.signalSvc == nil {
		http.Error(w, "signal service not configured", http.StatusServiceUnavailable)
		return
	}

	switch r.Method {
	case http.MethodGet:
		sig := r.URL.Query().Get("signal")
		tasks, err := a.signalSvc.ListTasks(r.Context(), sig)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{
			"state": a.signalSvc.State(r.Context()),
			"count": len(tasks),
			"tasks": tasks,
		})
	case http.MethodPost:
		var input signals.CreateTaskInput
		if err := json.NewDecoder(r.Body).Decode(&input); err != nil {
			http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
			return
		}
		created, err := a.signalSvc.CreateTask(r.Context(), input)
		if err != nil {
			writeSignalErr(w, err)
			return
		}
		writeJSON(w, http.StatusCreated, created)
	case http.MethodPut, http.MethodPatch:
		var payload struct {
			ID string `json:"id"`
			signals.UpdateTaskInput
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
			return
		}
		id := firstString(payload.ID, r.URL.Query().Get("id"))
		if id == "" {
			http.Error(w, "id is required", http.StatusBadRequest)
			return
		}
		updated, err := a.signalSvc.UpdateTask(r.Context(), id, payload.UpdateTaskInput)
		if err != nil {
			writeSignalErr(w, err)
			return
		}
		writeJSON(w, http.StatusOK, updated)
	case http.MethodDelete:
		id := strings.TrimSpace(r.URL.Query().Get("id"))
		if id == "" {
			http.Error(w, "id is required", http.StatusBadRequest)
			return
		}
		if err := a.signalSvc.DeleteTask(r.Context(), id); err != nil {
			writeSignalErr(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{"deleted": id})
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

// POST /api/signals/emit - Emit a system or custom signal.
func (a *WebAdapter) handleSignalEmit(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if a.signalSvc == nil {
		http.Error(w, "signal service not configured", http.StatusServiceUnavailable)
		return
	}
	var payload struct {
		Signal  string            `json:"signal"`
		Source  string            `json:"source"`
		Payload map[string]string `json:"payload"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
		return
	}
	if strings.TrimSpace(payload.Signal) == "" {
		http.Error(w, "signal is required", http.StatusBadRequest)
		return
	}
	runs, err := a.signalSvc.Emit(r.Context(), payload.Signal, payload.Source, payload.Payload)
	if err != nil {
		writeSignalErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"signal":    payload.Signal,
		"triggered": len(runs),
		"runs":      runs,
	})
}

func writeSignalErr(w http.ResponseWriter, err error) {
	if errors.Is(err, signals.ErrTaskNotFound) {
		http.Error(w, err.Error(), http.StatusNotFound)
		return
	}
	http.Error(w, err.Error(), http.StatusBadRequest)
}
