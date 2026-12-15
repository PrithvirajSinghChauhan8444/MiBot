package web

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"assistant/src/gateway"
	"assistant/src/notify"
	"github.com/google/uuid"
)

const maxStoredNotifications = 100

// WebNotification represents an activity or alert entry rendered by the web notification feed.
type WebNotification struct {
	ID          string    `json:"id"`
	Kind        string    `json:"kind"` // approval, inbox, calendar, system
	Title       string    `json:"title"`
	Description string    `json:"description"`
	CreatedAt   time.Time `json:"created_at"`
	Unread      bool      `json:"unread"`
	SessionID   string    `json:"session_id,omitempty"`
}

func (a *WebAdapter) registerNotificationRoutes() {
	a.mux.HandleFunc("GET /api/notifications", a.handleListNotifications)
	a.mux.HandleFunc("POST /api/notifications/read", a.handleMarkNotificationsRead)
}

func (a *WebAdapter) recordNotification(n WebNotification) {
	if n.ID == "" {
		n.ID = "notif_" + uuid.NewString()[:8]
	}
	if n.CreatedAt.IsZero() {
		n.CreatedAt = time.Now().UTC()
	}

	a.notifMu.Lock()
	defer a.notifMu.Unlock()
	a.notifications = append([]WebNotification{n}, a.notifications...)
	if len(a.notifications) > maxStoredNotifications {
		a.notifications = a.notifications[:maxStoredNotifications]
	}
}

func (a *WebAdapter) recordNotificationFromEvent(ev gateway.OutboundEvent) {
	switch ev.Type {
	case gateway.EventHITLRequest:
		if ev.HITL == nil {
			return
		}
		a.recordNotification(WebNotification{
			ID:          "hitl_" + ev.HITL.RequestID,
			Kind:        "approval",
			Title:       fmt.Sprintf("Approval needed: %s", ev.HITL.ToolName),
			Description: ev.HITL.Reason,
			CreatedAt:   ev.Timestamp,
			Unread:      true,
			SessionID:   ev.SessionID,
		})
	case gateway.EventSystemLog:
		if ev.Log == nil {
			return
		}
		comp := strings.ToLower(ev.Log.Component)
		if comp != "scheduler" && !strings.Contains(comp, "gmail") && !strings.Contains(comp, "signal") {
			return
		}
		kind := "system"
		if comp == "scheduler" {
			kind = "calendar"
		} else if strings.Contains(comp, "gmail") {
			kind = "inbox"
		}
		a.recordNotification(WebNotification{
			Kind:        kind,
			Title:       ev.AgentName,
			Description: ev.Log.Message,
			CreatedAt:   ev.Timestamp,
			Unread:      true,
			SessionID:   ev.SessionID,
		})
	}
}

func (a *WebAdapter) handleListNotifications(w http.ResponseWriter, _ *http.Request) {
	a.notifMu.RLock()
	items := make([]WebNotification, len(a.notifications))
	copy(items, a.notifications)
	a.notifMu.RUnlock()

	unread := 0
	for _, item := range items {
		if item.Unread {
			unread++
		}
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"notifications": items,
		"unread_count":  unread,
	})
}

func (a *WebAdapter) handleMarkNotificationsRead(w http.ResponseWriter, r *http.Request) {
	var payload struct {
		ID  string `json:"id,omitempty"`
		All bool   `json:"all,omitempty"`
	}
	if r.Body != nil {
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil && !isEOF(err) {
			writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
			return
		}
	}

	targetID := strings.TrimSpace(payload.ID)
	if !payload.All && targetID == "" {
		writeAPIError(w, http.StatusBadRequest, "invalid_request", "either id or all=true is required")
		return
	}
	a.notifMu.Lock()
	for i := range a.notifications {
		if payload.All || (targetID != "" && a.notifications[i].ID == targetID) {
			a.notifications[i].Unread = false
		}
	}
	a.notifMu.Unlock()

	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// POST /api/notify - Dispatch an immediate OS toast or test alarm alert.
func (a *WebAdapter) handleNotify(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if a.notifySvc == nil {
		http.Error(w, "notify service not configured", http.StatusServiceUnavailable)
		return
	}

	var payload struct {
		Mode         string         `json:"mode,omitempty"` // "toast" (default) or "alarm"
		Title        string         `json:"title,omitempty"`
		Body         string         `json:"body,omitempty"`
		Message      string         `json:"message,omitempty"`
		Label        string         `json:"label,omitempty"`
		Urgency      notify.Urgency `json:"urgency,omitempty"`
		DurationMs   int            `json:"duration_ms,omitempty"`
		PlayChime    bool           `json:"play_chime,omitempty"`
		SoundEnabled *bool          `json:"sound_enabled,omitempty"`
		SpeakEnabled bool           `json:"speak_enabled,omitempty"`
		SpeakText    string         `json:"speak_text,omitempty"`
		RepeatChimes int            `json:"repeat_chimes,omitempty"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, fmt.Sprintf("invalid JSON body: %v", err), http.StatusBadRequest)
		return
	}

	if strings.EqualFold(strings.TrimSpace(payload.Mode), "alarm") {
		soundOn := true
		if payload.SoundEnabled != nil {
			soundOn = *payload.SoundEnabled
		}
		label := firstString(payload.Label, payload.Title, "Alarm")
		msg := firstString(payload.Message, payload.Body, payload.Label)
		res, err := a.notifySvc.TriggerAlarm(r.Context(), notify.AlarmAlertRequest{
			Label:        label,
			Message:      msg,
			SpeakText:    payload.SpeakText,
			SoundEnabled: soundOn,
			SpeakEnabled: payload.SpeakEnabled,
			RepeatChimes: payload.RepeatChimes,
		})
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		a.recordNotification(WebNotification{
			Kind:        "calendar",
			Title:       label,
			Description: msg,
			Unread:      true,
		})
		writeJSON(w, http.StatusOK, res)
		return
	}

	body := firstString(payload.Body, payload.Message)
	res, err := a.notifySvc.SendToast(r.Context(), notify.ToastRequest{
		Title:      payload.Title,
		Body:       body,
		Urgency:    payload.Urgency,
		DurationMs: payload.DurationMs,
		PlayChime:  payload.PlayChime,
	})
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	a.recordNotification(WebNotification{
		Kind:        "system",
		Title:       firstString(payload.Title, "Notification"),
		Description: body,
		Unread:      true,
	})
	writeJSON(w, http.StatusOK, res)
}
