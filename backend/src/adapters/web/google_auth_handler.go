package web

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"time"

	"assistant/src/connectors/google_connector"
	"assistant/src/gateway"
)

// WebSessionAuthHandler forwards Google OAuth lifecycle notifications to the
// web event stream and updates the session snapshot with pending auth state.
type WebSessionAuthHandler struct {
	adapter   *WebAdapter
	sessionID string
	mu        sync.Mutex
	lastNotif *googleconnector.AuthNotification
}

// NewWebSessionAuthHandler constructs a session-scoped web auth handler.
func NewWebSessionAuthHandler(adapter *WebAdapter, sessionID string) *WebSessionAuthHandler {
	return &WebSessionAuthHandler{adapter: adapter, sessionID: sessionID}
}

// OnAuthRequired publishes the pending authorization link and target account.
func (h *WebSessionAuthHandler) OnAuthRequired(ctx context.Context, notif googleconnector.AuthNotification) error {
	h.mu.Lock()
	copied := notif
	h.lastNotif = &copied
	h.mu.Unlock()

	h.publish(ctx, gateway.EventAuthRequired, buildWebAuthInfo(notif, "pending", ""))
	return nil
}

// OnAuthSuccess marks the verification as completed and clears pending state.
func (h *WebSessionAuthHandler) OnAuthSuccess(ctx context.Context, account string) error {
	notif := h.storedNotification()
	if strings.TrimSpace(notif.Account) == "" {
		notif.Account = account
	}
	h.publish(ctx, gateway.EventAuthSuccess, buildWebAuthInfo(notif, "success", ""))
	return nil
}

// OnAuthFailed marks the verification as failed and clears pending state.
func (h *WebSessionAuthHandler) OnAuthFailed(ctx context.Context, account string, err error) error {
	notif := h.storedNotification()
	if strings.TrimSpace(notif.Account) == "" {
		notif.Account = account
	}
	errMsg := "Google verification failed"
	if err != nil {
		errMsg = err.Error()
	}
	h.publish(ctx, gateway.EventAuthFailed, buildWebAuthInfo(notif, "failed", errMsg))
	return nil
}

func (h *WebSessionAuthHandler) storedNotification() googleconnector.AuthNotification {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.lastNotif == nil {
		return googleconnector.AuthNotification{}
	}
	return *h.lastNotif
}

func (h *WebSessionAuthHandler) publish(ctx context.Context, evType gateway.EventType, info *gateway.AuthInfo) {
	if h.adapter == nil || h.adapter.gw == nil {
		return
	}
	if ctx == nil {
		ctx = context.Background()
	}
	h.adapter.gw.PublishEvent(ctx, gateway.OutboundEvent{
		SessionID: h.sessionID,
		Timestamp: time.Now().UTC(),
		Type:      evType,
		Auth:      info,
	})
}

func buildWebAuthInfo(notif googleconnector.AuthNotification, status, message string) *gateway.AuthInfo {
	return &gateway.AuthInfo{
		Provider:      "google",
		Account:       notif.Account,
		ResolvedEmail: notif.ResolvedEmail,
		AuthURL:       notif.AuthURL,
		Port:          notif.Port,
		Status:        status,
		Message:       message,
	}
}

func (a *WebAdapter) registerGoogleAuthRoutes() {
	a.mux.HandleFunc("POST /api/workspace/auth/callback", a.handleGoogleAuthCallback)
}

// POST /api/workspace/auth/callback forwards a pasted OAuth redirect URL or
// authorization code to the pending local callback listener for the session.
func (a *WebAdapter) handleGoogleAuthCallback(w http.ResponseWriter, r *http.Request) {
	var payload struct {
		SessionID   string `json:"session_id"`
		Input       string `json:"input"`
		CallbackURL string `json:"callback_url"`
		Code        string `json:"code"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil && !isEOF(err) {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}

	sessionID := firstString(payload.SessionID)
	input := firstString(payload.Input, payload.CallbackURL, payload.Code)
	if sessionID == "" || input == "" {
		writeAPIError(w, http.StatusBadRequest, "invalid_request", "session_id and input are required")
		return
	}

	pending, ok := googleconnector.GetPendingAuth(sessionID)
	if !ok {
		writeAPIError(w, http.StatusNotFound, "no_pending_auth", "no pending Google verification for this session")
		return
	}
	if err := googleconnector.ForwardOAuthCallback(pending.Port, input); err != nil {
		writeAPIError(w, http.StatusBadGateway, "oauth_callback_failed", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "forwarded"})
}
