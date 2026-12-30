package web

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
)

var (
	// ErrTelegramLoginFailed indicates Telegram rejected the login attempt.
	ErrTelegramLoginFailed = errors.New("telegram login failed")
	// ErrTelegramLoginExpired indicates the pending login state was not found or has expired.
	ErrTelegramLoginExpired = errors.New("telegram login expired")
)

// TelegramSetupStatus describes the state of the managed Telegram MCP setup without secrets.
type TelegramSetupStatus struct {
	RepoURL               string `json:"repo_url"`
	RepoPath              string `json:"repo_path"`
	Installed             bool   `json:"installed"`
	Synced                bool   `json:"synced"`
	CredentialsConfigured bool   `json:"credentials_configured"`
	SessionConfigured     bool   `json:"session_configured"`
	McpConfigured         bool   `json:"mcp_configured"`
	McpEnabled            bool   `json:"mcp_enabled"`
	McpToolsRegistered    bool   `json:"mcp_tools_registered"`
	GitAvailable          bool   `json:"git_available"`
	UvAvailable           bool   `json:"uv_available"`
	CanSend               bool   `json:"can_send"`
	CanMarkRead           bool   `json:"can_mark_read"`
	Ready                 bool   `json:"ready"`
}

// TelegramPermissionsPatch updates optional write permissions for the Telegram MCP server.
type TelegramPermissionsPatch struct {
	AllowSend     bool `json:"allow_send"`
	AllowMarkRead bool `json:"allow_mark_read"`
}

// TelegramCredentialsRequest carries Telegram developer API credentials.
type TelegramCredentialsRequest struct {
	APIID   string `json:"api_id"`
	APIHash string `json:"api_hash"`
}

// TelegramSessionRequest carries an existing Telethon session string.
type TelegramSessionRequest struct {
	SessionString string `json:"session_string"`
}

// TelegramLoginStartRequest starts the phone-code login workflow.
type TelegramLoginStartRequest struct {
	Phone string `json:"phone"`
}

// TelegramLoginStartResponse returns the pending login handle and code delivery hint.
type TelegramLoginStartResponse struct {
	LoginID string `json:"login_id"`
	Hint    string `json:"hint"`
}

// TelegramLoginVerifyRequest submits a login code and optional 2FA password.
type TelegramLoginVerifyRequest struct {
	LoginID  string `json:"login_id"`
	Code     string `json:"code"`
	Password string `json:"password"`
}

// TelegramLoginVerifyResponse reports whether 2FA is still needed or setup completed.
type TelegramLoginVerifyResponse struct {
	NeedsPassword bool                 `json:"needs_password,omitempty"`
	LoginID       string               `json:"login_id,omitempty"`
	Status        *TelegramSetupStatus `json:"status,omitempty"`
	Message       string               `json:"message,omitempty"`
}

// TelegramInstallJob describes background telegram-mcp clone/sync progress and logs.
type TelegramInstallJob struct {
	ID         string   `json:"id"`
	Running    bool     `json:"running"`
	Phase      string   `json:"phase"`
	Progress   int      `json:"progress"`
	Message    string   `json:"message"`
	Logs       []string `json:"logs"`
	Error      string   `json:"error,omitempty"`
	StartedAt  string   `json:"started_at,omitempty"`
	FinishedAt string   `json:"finished_at,omitempty"`
}

// TelegramSetupService manages cloning, authenticating, and enabling the Telegram MCP server.
type TelegramSetupService interface {
	GetTelegramSetupStatus(ctx context.Context) (*TelegramSetupStatus, error)
	InstallTelegramMCPServer(ctx context.Context) (*TelegramSetupStatus, error)
	StartTelegramInstall(ctx context.Context) (*TelegramInstallJob, error)
	GetTelegramInstallJob(ctx context.Context) (*TelegramInstallJob, error)
	CancelTelegramInstall(ctx context.Context) (*TelegramInstallJob, error)
	StartTelegramCredentialAutomation(ctx context.Context) (*TelegramInstallJob, error)
	GetTelegramCredentialAutomation(ctx context.Context) (*TelegramInstallJob, error)
	CancelTelegramCredentialAutomation(ctx context.Context) (*TelegramInstallJob, error)
	UpdateTelegramPermissions(ctx context.Context, allowSend, allowMarkRead bool) (*TelegramSetupStatus, error)
	SaveTelegramCredentials(ctx context.Context, apiID, apiHash string) (*TelegramSetupStatus, error)
	SaveTelegramSessionString(ctx context.Context, sessionString string) (*TelegramSetupStatus, error)
	StartTelegramLogin(ctx context.Context, phone string) (*TelegramLoginStartResponse, error)
	VerifyTelegramLogin(ctx context.Context, loginID, code, password string) (*TelegramLoginVerifyResponse, error)
}

// SetTelegramSetupService attaches the Telegram MCP setup workflow to the web adapter.
func (a *WebAdapter) SetTelegramSetupService(svc TelegramSetupService) {
	a.telegramSetupSvc = svc
}

func (a *WebAdapter) registerTelegramSetupRoutes() {
	a.mux.HandleFunc("GET /api/integrations/telegram/setup", a.handleGetTelegramSetup)
	a.mux.HandleFunc("POST /api/integrations/telegram/setup/install", a.handleInstallTelegramSetup)
	a.mux.HandleFunc("POST /api/integrations/telegram/setup/install/start", a.handleStartTelegramInstall)
	a.mux.HandleFunc("GET /api/integrations/telegram/setup/install/status", a.handleGetTelegramInstallJob)
	a.mux.HandleFunc("POST /api/integrations/telegram/setup/install/cancel", a.handleCancelTelegramInstall)
	a.mux.HandleFunc("POST /api/integrations/telegram/setup/credentials", a.handleSaveTelegramCredentials)
	a.mux.HandleFunc("POST /api/integrations/telegram/setup/credentials/playwright/start", a.handleStartTelegramCredentialAutomation)
	a.mux.HandleFunc("GET /api/integrations/telegram/setup/credentials/playwright/status", a.handleGetTelegramCredentialAutomation)
	a.mux.HandleFunc("POST /api/integrations/telegram/setup/credentials/playwright/cancel", a.handleCancelTelegramCredentialAutomation)
	a.mux.HandleFunc("PATCH /api/integrations/telegram/permissions", a.handleUpdateTelegramPermissions)
	a.mux.HandleFunc("POST /api/integrations/telegram/setup/session", a.handleSaveTelegramSession)
	a.mux.HandleFunc("POST /api/integrations/telegram/setup/login/start", a.handleStartTelegramLogin)
	a.mux.HandleFunc("POST /api/integrations/telegram/setup/login/verify", a.handleVerifyTelegramLogin)
}

func (a *WebAdapter) requireTelegramSetupService(w http.ResponseWriter) bool {
	if a.telegramSetupSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "telegram_setup_unavailable", "telegram setup service not configured")
		return false
	}
	return true
}

func (a *WebAdapter) handleGetTelegramSetup(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	status, err := a.telegramSetupSvc.GetTelegramSetupStatus(r.Context())
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (a *WebAdapter) handleInstallTelegramSetup(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	status, err := a.telegramSetupSvc.InstallTelegramMCPServer(r.Context())
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (a *WebAdapter) handleStartTelegramInstall(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	job, err := a.telegramSetupSvc.StartTelegramInstall(r.Context())
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusAccepted, job)
}

func (a *WebAdapter) handleGetTelegramInstallJob(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	job, err := a.telegramSetupSvc.GetTelegramInstallJob(r.Context())
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, job)
}

func (a *WebAdapter) handleCancelTelegramInstall(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	job, err := a.telegramSetupSvc.CancelTelegramInstall(r.Context())
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, job)
}

func (a *WebAdapter) handleSaveTelegramCredentials(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	var req TelegramCredentialsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	status, err := a.telegramSetupSvc.SaveTelegramCredentials(r.Context(), req.APIID, req.APIHash)
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (a *WebAdapter) handleStartTelegramCredentialAutomation(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	job, err := a.telegramSetupSvc.StartTelegramCredentialAutomation(r.Context())
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusAccepted, job)
}

func (a *WebAdapter) handleGetTelegramCredentialAutomation(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	job, err := a.telegramSetupSvc.GetTelegramCredentialAutomation(r.Context())
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, job)
}

func (a *WebAdapter) handleCancelTelegramCredentialAutomation(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	job, err := a.telegramSetupSvc.CancelTelegramCredentialAutomation(r.Context())
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, job)
}

func (a *WebAdapter) handleUpdateTelegramPermissions(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	var patch TelegramPermissionsPatch
	if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	status, err := a.telegramSetupSvc.UpdateTelegramPermissions(r.Context(), patch.AllowSend, patch.AllowMarkRead)
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (a *WebAdapter) handleSaveTelegramSession(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	var req TelegramSessionRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	status, err := a.telegramSetupSvc.SaveTelegramSessionString(r.Context(), req.SessionString)
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (a *WebAdapter) handleStartTelegramLogin(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	var req TelegramLoginStartRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	resp, err := a.telegramSetupSvc.StartTelegramLogin(r.Context(), req.Phone)
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (a *WebAdapter) handleVerifyTelegramLogin(w http.ResponseWriter, r *http.Request) {
	if !a.requireTelegramSetupService(w) {
		return
	}
	var req TelegramLoginVerifyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	resp, err := a.telegramSetupSvc.VerifyTelegramLogin(r.Context(), req.LoginID, req.Code, req.Password)
	if err != nil {
		writeTelegramSetupErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func writeTelegramSetupErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrInvalidConfigValue):
		writeAPIError(w, http.StatusBadRequest, "invalid_config", err.Error())
	case errors.Is(err, ErrTelegramLoginFailed):
		writeAPIError(w, http.StatusBadRequest, "telegram_login_failed", err.Error())
	case errors.Is(err, ErrTelegramLoginExpired):
		writeAPIError(w, http.StatusNotFound, "telegram_login_expired", err.Error())
	case errors.Is(err, ErrConfigItemNotFound):
		writeAPIError(w, http.StatusNotFound, "config_not_found", err.Error())
	default:
		writeAPIError(w, http.StatusInternalServerError, "telegram_setup_failed", err.Error())
	}
}
