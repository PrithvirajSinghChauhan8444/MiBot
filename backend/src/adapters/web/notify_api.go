package web

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"

	"assistant/src/notify"
)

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
		res, err := a.notifySvc.TriggerAlarm(r.Context(), notify.AlarmAlertRequest{
			Label:        firstString(payload.Label, payload.Title, "Alarm"),
			Message:      firstString(payload.Message, payload.Body, payload.Label),
			SpeakText:    payload.SpeakText,
			SoundEnabled: soundOn,
			SpeakEnabled: payload.SpeakEnabled,
			RepeatChimes: payload.RepeatChimes,
		})
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		writeJSON(w, http.StatusOK, res)
		return
	}

	res, err := a.notifySvc.SendToast(r.Context(), notify.ToastRequest{
		Title:      payload.Title,
		Body:       firstString(payload.Body, payload.Message),
		Urgency:    payload.Urgency,
		DurationMs: payload.DurationMs,
		PlayChime:  payload.PlayChime,
	})
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, http.StatusOK, res)
}
