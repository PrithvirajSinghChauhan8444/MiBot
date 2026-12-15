package bootstrap

import (
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"

	"assistant/src/bridge/supervisor"
)

const (
	DefaultWebAddr     = "127.0.0.1:8080"
	DefaultWebTokenEnv = "ME2_WEB_AUTH_TOKEN"
)

// WebConfig defines HTTP/SSE server settings and security safeguards for the web adapter.
type WebConfig struct {
	Enabled        bool     `json:"enabled"`
	Addr           string   `json:"addr"`
	AllowedOrigins []string `json:"allowed_origins"`
	AuthRequired   bool     `json:"auth_required"`
	AuthTokenEnv   string   `json:"auth_token_env"`
	ServeStatic    bool     `json:"serve_static"`
	StaticDir      string   `json:"static_dir"`
	EnableWS       bool     `json:"enable_ws"`
}

// DefaultWebConfig returns loopback-only, default-safe settings for the web adapter.
func DefaultWebConfig() WebConfig {
	return WebConfig{
		Enabled: false,
		Addr:    DefaultWebAddr,
		AllowedOrigins: []string{
			"http://127.0.0.1:5173",
			"http://localhost:5173",
		},
		AuthRequired: false,
		AuthTokenEnv: DefaultWebTokenEnv,
		ServeStatic:  false,
		StaticDir:    defaultStaticDir(),
		EnableWS:     false,
	}
}

func defaultStaticDir() string {
	if backendRoot := supervisor.FindBackendRoot(); backendRoot != "" {
		return filepath.Join(filepath.Dir(backendRoot), "apps", "web", "dist")
	}
	if _, err := os.Stat(filepath.Join("apps", "web", "dist")); err == nil {
		return filepath.Join("apps", "web", "dist")
	}
	return "../apps/web/dist"
}

// NormalizeWebConfig fills unset web configuration fields with safe defaults and WEB_HOST/WEB_PORT env overrides.
func NormalizeWebConfig(cfg WebConfig) WebConfig {
	addr := strings.TrimSpace(cfg.Addr)
	envHost := strings.TrimSpace(os.Getenv("WEB_HOST"))
	envPort := strings.TrimSpace(os.Getenv("WEB_PORT"))
	if (addr == "" || addr == DefaultWebAddr) && (envHost != "" || envPort != "") {
		if envHost == "" {
			envHost = "127.0.0.1"
		}
		if envPort == "" {
			envPort = "8080"
		}
		addr = net.JoinHostPort(envHost, envPort)
	}
	if addr == "" {
		addr = DefaultWebAddr
	}
	cfg.Addr = addr
	if strings.TrimSpace(cfg.AuthTokenEnv) == "" {
		cfg.AuthTokenEnv = DefaultWebTokenEnv
	}
	if len(cfg.AllowedOrigins) == 0 {
		cfg.AllowedOrigins = []string{
			"http://127.0.0.1:5173",
			"http://localhost:5173",
		}
	}
	if strings.TrimSpace(cfg.StaticDir) == "" {
		cfg.StaticDir = defaultStaticDir()
	}
	return cfg
}

// ValidateWebConfig enforces loopback-by-default binding and token auth invariants.
func ValidateWebConfig(cfg WebConfig) (string, error) {
	cfg = NormalizeWebConfig(cfg)
	host, _, err := net.SplitHostPort(cfg.Addr)
	if err != nil {
		return "", fmt.Errorf("invalid web.addr %q: %w", cfg.Addr, err)
	}

	token := strings.TrimSpace(os.Getenv(cfg.AuthTokenEnv))
	loopback := isLoopbackHost(host)

	if !loopback && !cfg.AuthRequired {
		return "", fmt.Errorf("refusing non-loopback web.addr %q without web.auth_required=true", cfg.Addr)
	}
	if (cfg.AuthRequired || !loopback) && token == "" {
		return "", fmt.Errorf("web auth requires non-empty %s environment variable", cfg.AuthTokenEnv)
	}

	return token, nil
}

func isLoopbackHost(host string) bool {
	trimmed := strings.TrimSpace(host)
	if strings.EqualFold(trimmed, "localhost") {
		return true
	}
	ip := net.ParseIP(trimmed)
	return ip != nil && ip.IsLoopback()
}
