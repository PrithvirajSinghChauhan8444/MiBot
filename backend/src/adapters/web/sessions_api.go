package web

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"assistant/src/gateway"
)

func (a *WebAdapter) registerSessionRoutes() {
	a.mux.HandleFunc("GET /api/sessions", a.handleListSessions)
	a.mux.HandleFunc("POST /api/sessions", a.handleCreateSession)
	a.mux.HandleFunc("GET /api/sessions/{id}", a.handleGetSession)
	a.mux.HandleFunc("PATCH /api/sessions/{id}", a.handlePatchSession)
	a.mux.HandleFunc("DELETE /api/sessions/{id}", a.handleDeleteSession)
	a.mux.HandleFunc("GET /api/sessions/{id}/history", a.handleGetSessionHistory)
}

func (a *WebAdapter) handleListSessions(w http.ResponseWriter, r *http.Request) {
	tab := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("tab")))
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	limit := parsePositiveInt(r.URL.Query().Get("limit"), 50)
	offset := parsePositiveInt(r.URL.Query().Get("offset"), 0)

	filter := gateway.SessionListFilter{
		Query:  query,
		Limit:  limit,
		Offset: offset,
	}
	switch tab {
	case "archived":
		filter.Status = gateway.SessionStatusArchived
		filter.IncludeArchived = true
	case "active":
		filter.Status = gateway.SessionStatusActive
	case "needs_approval":
		filter.NeedsApproval = true
	}

	sessions, err := a.gw.ListSessions(r.Context(), filter)
	if err != nil {
		writeSessionErr(w, err)
		return
	}

	if tab == "needs_approval" {
		filtered := make([]gateway.SessionInfo, 0, len(sessions))
		for _, sess := range sessions {
			if sess.PendingApprovals > 0 {
				filtered = append(filtered, sess)
			}
		}
		sessions = filtered
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"sessions": sessions,
	})
}

func (a *WebAdapter) handleCreateSession(w http.ResponseWriter, r *http.Request) {
	var payload struct {
		SessionID   string `json:"session_id,omitempty"`
		UserID      string `json:"user_id,omitempty"`
		Title       string `json:"title,omitempty"`
		ActiveAgent string `json:"active_agent,omitempty"`
	}
	if r.Body != nil {
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil && !isEOF(err) {
			writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
			return
		}
	}

	created, err := a.gw.CreateSession(r.Context(), gateway.CreateSessionRequest{
		SessionID:   strings.TrimSpace(payload.SessionID),
		UserID:      strings.TrimSpace(payload.UserID),
		Channel:     gateway.ClientTypeWeb,
		Title:       strings.TrimSpace(payload.Title),
		ActiveAgent: strings.TrimSpace(payload.ActiveAgent),
	})
	if err != nil {
		writeSessionErr(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (a *WebAdapter) handleGetSession(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	limit := parsePositiveInt(r.URL.Query().Get("history_limit"), 100)

	detail, err := a.gw.GetSession(r.Context(), id, limit)
	if err != nil {
		writeSessionErr(w, err)
		return
	}

	resp := map[string]interface{}{
		"session":             detail.Session,
		"history":             detail.History,
		"working_state":       detail.WorkingState,
		"pending_checkpoints": detail.PendingCheckpoints,
	}
	if snap, snapErr := a.gw.GetSnapshot(id); snapErr == nil && snap != nil {
		resp["snapshot"] = snap
	}
	writeJSON(w, http.StatusOK, resp)
}

func (a *WebAdapter) handleGetSessionHistory(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	limit := parsePositiveInt(r.URL.Query().Get("limit"), 100)

	history, err := a.gw.GetSessionHistory(r.Context(), id, limit)
	if err != nil {
		writeSessionErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"session_id": id,
		"history":    history,
	})
}

func (a *WebAdapter) handlePatchSession(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	var payload struct {
		Title       *string                `json:"title,omitempty"`
		Status      *gateway.SessionStatus `json:"status,omitempty"`
		ActiveAgent *string                `json:"active_agent,omitempty"`
		Pinned      *bool                  `json:"pinned,omitempty"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}

	if payload.Status != nil && *payload.Status == gateway.SessionStatusArchived &&
		payload.Title == nil && payload.ActiveAgent == nil && payload.Pinned == nil {
		if err := a.gw.ArchiveSession(r.Context(), id); err != nil {
			writeSessionErr(w, err)
			return
		}
		detail, err := a.gw.GetSession(r.Context(), id, 0)
		if err != nil {
			writeJSON(w, http.StatusOK, map[string]string{"status": "archived", "session_id": id})
			return
		}
		writeJSON(w, http.StatusOK, detail.Session)
		return
	}

	update := gateway.SessionStateUpdate{
		Title:       payload.Title,
		Status:      payload.Status,
		ActiveAgent: payload.ActiveAgent,
	}
	if payload.Pinned != nil {
		detail, err := a.gw.GetSession(r.Context(), id, 0)
		if err != nil {
			writeSessionErr(w, err)
			return
		}
		ws := detail.WorkingState
		if ws.Metadata == nil {
			ws.Metadata = make(map[string]string)
		}
		ws.Metadata["pinned"] = strconv.FormatBool(*payload.Pinned)
		update.WorkingState = &ws
	}

	updated, err := a.gw.SaveSessionState(r.Context(), id, update)
	if err != nil {
		writeSessionErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (a *WebAdapter) handleDeleteSession(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimSpace(r.PathValue("id"))
	if err := a.gw.DeleteSession(r.Context(), id); err != nil {
		writeSessionErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"status":     "deleted",
		"session_id": id,
	})
}

func writeSessionErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, gateway.ErrSessionNotFound):
		writeAPIError(w, http.StatusNotFound, "session_not_found", err.Error())
	case errors.Is(err, gateway.ErrSessionManagementUnavailable):
		writeAPIError(w, http.StatusServiceUnavailable, "sessions_unavailable", err.Error())
	case errors.Is(err, gateway.ErrInvalidSessionTitle), errors.Is(err, gateway.ErrEmptySessionID):
		writeAPIError(w, http.StatusBadRequest, "invalid_session_request", err.Error())
	default:
		writeAPIError(w, http.StatusInternalServerError, "session_error", err.Error())
	}
}

func parsePositiveInt(raw string, fallback int) int {
	val, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil || val <= 0 {
		return fallback
	}
	return val
}

func isEOF(err error) bool {
	return err != nil && strings.Contains(err.Error(), "EOF")
}
