package web

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
)

// GET /api/schedules/functions - List built-in composable script functions.
func (a *WebAdapter) handleScheduleFunctions(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if a.scheduleSvc == nil {
		http.Error(w, "scheduler service not configured", http.StatusServiceUnavailable)
		return
	}
	fns := a.scheduleSvc.Functions()
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"count":     len(fns),
		"functions": fns,
	})
}

// POST /api/schedules/events - Emit a custom event to trigger subscribed event-based scripts.
func (a *WebAdapter) handleScheduleEvents(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if a.scheduleSvc == nil {
		http.Error(w, "scheduler service not configured", http.StatusServiceUnavailable)
		return
	}
	var payload struct {
		EventName string            `json:"event_name"`
		Payload   map[string]string `json:"payload"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
		return
	}
	if strings.TrimSpace(payload.EventName) == "" {
		http.Error(w, "event_name is required", http.StatusBadRequest)
		return
	}
	runs, err := a.scheduleSvc.EmitEvent(r.Context(), payload.EventName, payload.Payload)
	if err != nil {
		writeSchedulerErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"event_name": payload.EventName,
		"triggered":  len(runs),
		"runs":       runs,
	})
}
