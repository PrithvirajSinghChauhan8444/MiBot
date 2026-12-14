package web

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
)

var (
	// ErrConfigItemNotFound indicates a requested MCP server or safety rule does not exist.
	ErrConfigItemNotFound = errors.New("configuration item not found")
	// ErrInvalidConfigValue indicates an invalid configuration update payload.
	ErrInvalidConfigValue = errors.New("invalid configuration value")
)

// WebSystemConfig exposes safe, non-secret runtime settings to the web frontend.
type WebSystemConfig struct {
	UserName            string            `json:"user_name"`
	UserHandle          string            `json:"user_handle"`
	Provider            string            `json:"provider"`
	DefaultModel        string            `json:"default_model"`
	ActiveModel         string            `json:"active_model"`
	FallbackModels      []string          `json:"fallback_models"`
	ThinkingBudget      int               `json:"thinking_budget"`
	Timezone            string            `json:"timezone"`
	Persona             string            `json:"persona"`
	SafetyMode          string            `json:"safety_mode"`
	EnableMailWatcher   bool              `json:"enable_mail_watcher"`
	EnableScheduler     bool              `json:"enable_scheduler"`
	UseLocalOllama      bool              `json:"use_local_ollama"`
	HelperModels        map[string]string `json:"helper_models"`
	AvailableModels     []string          `json:"available_models,omitempty"`
}

// WebSystemConfigPatch specifies partial safe updates to system and per-agent configuration.
type WebSystemConfigPatch struct {
	UserName          *string           `json:"user_name,omitempty"`
	UserHandle        *string           `json:"user_handle,omitempty"`
	Provider          *string           `json:"provider,omitempty"`
	DefaultModel      *string           `json:"default_model,omitempty"`
	ActiveModel       *string           `json:"active_model,omitempty"`
	ThinkingBudget    *int              `json:"thinking_budget,omitempty"`
	Timezone          *string           `json:"timezone,omitempty"`
	Persona           *string           `json:"persona,omitempty"`
	SafetyMode        *string           `json:"safety_mode,omitempty"`
	EnableMailWatcher *bool             `json:"enable_mail_watcher,omitempty"`
	UseLocalOllama    *bool             `json:"use_local_ollama,omitempty"`
	HelperModels      map[string]string `json:"helper_models,omitempty"`
}

// WebSafetyRule describes a single tool safety policy rule.
type WebSafetyRule struct {
	ToolName           string `json:"tool_name"`
	Risk               string `json:"risk"`
	RequiresHITL       bool   `json:"require_approval"`
	RequiredCapability string `json:"required_capability,omitempty"`
}

// WebSafetyConfig summarizes the active safety mode and tool approval rules.
type WebSafetyConfig struct {
	SafetyMode string          `json:"safety_mode"`
	Rules      []WebSafetyRule `json:"rules"`
}

// WebSafetyPatch specifies updates to safety mode or per-tool approval requirements.
type WebSafetyPatch struct {
	SafetyMode      *string `json:"safety_mode,omitempty"`
	ToolName        *string `json:"tool_name,omitempty"`
	RequireApproval *bool   `json:"require_approval,omitempty"`
}

// RedactedAccount describes connected account presence with all credentials/tokens stripped.
type RedactedAccount struct {
	ID         string `json:"id"`
	Provider   string `json:"provider"`
	Label      string `json:"label"`
	Identifier string `json:"identifier"`
	Status     string `json:"status"` // connected, paused, setup_needed
	Configured bool   `json:"configured"`
	Detail     string `json:"detail"`
}

// MCPServerStatus describes a configured MCP server without exposing secret env values.
type MCPServerStatus struct {
	ID              string   `json:"id"`
	Name            string   `json:"name"`
	Command         string   `json:"command"`
	Enabled         bool     `json:"enabled"`
	EnvKeys         []string `json:"env_keys,omitempty"`
	RestartRequired bool     `json:"restart_required"`
}

// ConfigService decouples web HTTP handlers from configuration file I/O and secret redaction.
type ConfigService interface {
	GetConfig(ctx context.Context) (*WebSystemConfig, error)
	UpdateConfig(ctx context.Context, patch WebSystemConfigPatch) (*WebSystemConfig, error)
	GetSafetyConfig(ctx context.Context) (*WebSafetyConfig, error)
	UpdateSafetyConfig(ctx context.Context, patch WebSafetyPatch) (*WebSafetyConfig, error)
	GetAccounts(ctx context.Context) ([]RedactedAccount, error)
	ListMCPServers(ctx context.Context) ([]MCPServerStatus, error)
	ToggleMCPServer(ctx context.Context, id string, enabled bool) (*MCPServerStatus, error)
}

// SetConfigService attaches a configuration management service to the web adapter.
func (a *WebAdapter) SetConfigService(svc ConfigService) {
	a.configSvc = svc
}

func (a *WebAdapter) registerConfigRoutes() {
	a.mux.HandleFunc("GET /api/config", a.handleGetConfig)
	a.mux.HandleFunc("PATCH /api/config", a.handlePatchConfig)
	a.mux.HandleFunc("GET /api/config/safety", a.handleGetSafety)
	a.mux.HandleFunc("PATCH /api/config/safety", a.handlePatchSafety)
	a.mux.HandleFunc("GET /api/config/accounts", a.handleGetAccounts)
	a.mux.HandleFunc("GET /api/integrations/mcp", a.handleListMCP)
	a.mux.HandleFunc("PATCH /api/integrations/mcp/{id}", a.handleToggleMCP)
}

func (a *WebAdapter) handleGetConfig(w http.ResponseWriter, r *http.Request) {
	if a.configSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "config_unavailable", "config service not configured")
		return
	}
	cfg, err := a.configSvc.GetConfig(r.Context())
	if err != nil {
		writeConfigErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, cfg)
}

func (a *WebAdapter) handlePatchConfig(w http.ResponseWriter, r *http.Request) {
	if a.configSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "config_unavailable", "config service not configured")
		return
	}
	var patch WebSystemConfigPatch
	if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	updated, err := a.configSvc.UpdateConfig(r.Context(), patch)
	if err != nil {
		writeConfigErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (a *WebAdapter) handleGetSafety(w http.ResponseWriter, r *http.Request) {
	if a.configSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "config_unavailable", "config service not configured")
		return
	}
	safetyCfg, err := a.configSvc.GetSafetyConfig(r.Context())
	if err != nil {
		writeConfigErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, safetyCfg)
}

func (a *WebAdapter) handlePatchSafety(w http.ResponseWriter, r *http.Request) {
	if a.configSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "config_unavailable", "config service not configured")
		return
	}
	var patch WebSafetyPatch
	if err := json.NewDecoder(r.Body).Decode(&patch); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	updated, err := a.configSvc.UpdateSafetyConfig(r.Context(), patch)
	if err != nil {
		writeConfigErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func (a *WebAdapter) handleGetAccounts(w http.ResponseWriter, r *http.Request) {
	if a.configSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "config_unavailable", "config service not configured")
		return
	}
	accounts, err := a.configSvc.GetAccounts(r.Context())
	if err != nil {
		writeConfigErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"accounts": accounts,
	})
}

func (a *WebAdapter) handleListMCP(w http.ResponseWriter, r *http.Request) {
	if a.configSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "config_unavailable", "config service not configured")
		return
	}
	servers, err := a.configSvc.ListMCPServers(r.Context())
	if err != nil {
		writeConfigErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"servers": servers,
	})
}

func (a *WebAdapter) handleToggleMCP(w http.ResponseWriter, r *http.Request) {
	if a.configSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "config_unavailable", "config service not configured")
		return
	}
	id := strings.TrimSpace(r.PathValue("id"))
	var payload struct {
		Enabled bool `json:"enabled"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_json", "invalid JSON body")
		return
	}
	updated, err := a.configSvc.ToggleMCPServer(r.Context(), id, payload.Enabled)
	if err != nil {
		writeConfigErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, updated)
}

func writeConfigErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrConfigItemNotFound):
		writeAPIError(w, http.StatusNotFound, "config_not_found", err.Error())
	case errors.Is(err, ErrInvalidConfigValue):
		writeAPIError(w, http.StatusBadRequest, "invalid_config", err.Error())
	default:
		writeAPIError(w, http.StatusInternalServerError, "config_error", err.Error())
	}
}
