package web

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"assistant/src/errcodes"
)

const (
	defaultMaxBodyBytes   int64 = 1 << 20 // 1 MiB
	defaultRequestTimeout       = 60 * time.Second
	sessionCookieName           = "me2_session"
)

// SecurityConfig defines HTTP hardening, CORS, auth, and static serving behavior.
type SecurityConfig struct {
	AllowedOrigins []string
	AuthRequired   bool
	AuthToken      string
	EnableWS       bool
	MaxBodyBytes   int64
	RequestTimeout time.Duration
	ServeStatic    bool
	StaticDir      string
}

func defaultSecurityConfig() SecurityConfig {
	return SecurityConfig{
		AllowedOrigins: []string{
			"http://127.0.0.1:5173",
			"http://localhost:5173",
		},
		MaxBodyBytes:   defaultMaxBodyBytes,
		RequestTimeout: defaultRequestTimeout,
	}
}

func normalizeSecurityConfig(cfg SecurityConfig) SecurityConfig {
	if len(cfg.AllowedOrigins) == 0 {
		cfg.AllowedOrigins = defaultSecurityConfig().AllowedOrigins
	}
	if cfg.MaxBodyBytes <= 0 {
		cfg.MaxBodyBytes = defaultMaxBodyBytes
	}
	if cfg.RequestTimeout <= 0 {
		cfg.RequestTimeout = defaultRequestTimeout
	}
	return cfg
}

// ConfigureSecurity applies HTTP security, CORS, auth, and static SPA settings to the adapter.
func (a *WebAdapter) ConfigureSecurity(cfg SecurityConfig) {
	a.security = normalizeSecurityConfig(cfg)
	a.staticHandler = newSPAHandler(a.security.ServeStatic, a.security.StaticDir)
}

func (a *WebAdapter) buildHandlerChain(next http.Handler) http.Handler {
	h := a.timeoutMiddleware(next)
	h = a.bodyLimitMiddleware(h)
	h = a.authMiddleware(h)
	h = a.corsAndOriginMiddleware(h)
	h = a.apiErrorMiddleware(h)
	return a.recoverMiddleware(h)
}

func (a *WebAdapter) recoverMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		defer func() {
			if rec := recover(); rec != nil {
				a.logServerError(r, http.StatusInternalServerError, string(errcodes.CodeInternal), fmt.Sprintf("panic: %v", rec))
				writeAPIError(w, http.StatusInternalServerError, string(errcodes.CodeInternal), errcodes.UserMessage(errcodes.CodeInternal))
			}
		}()
		next.ServeHTTP(w, r)
	})
}

func (a *WebAdapter) corsAndOriginMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := strings.TrimSpace(r.Header.Get("Origin"))
		w.Header().Add("Vary", "Origin")

		if origin == "" {
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			next.ServeHTTP(w, r)
			return
		}

		allowed := isAllowedOrigin(origin, r.Host, a.security.AllowedOrigins)
		if allowed {
			setCORSHeaders(w, origin)
		}

		if r.Method == http.MethodOptions {
			if !allowed {
				writeAPIError(w, http.StatusForbidden, "origin_forbidden", "origin not allowed")
				return
			}
			w.WriteHeader(http.StatusNoContent)
			return
		}

		if !allowed && requiresOriginCheck(r) {
			writeAPIError(w, http.StatusForbidden, "origin_forbidden", "origin not allowed")
			return
		}

		next.ServeHTTP(w, r)
	})
}

func (a *WebAdapter) authMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !a.security.AuthRequired {
			next.ServeHTTP(w, r)
			return
		}
		if r.Method == http.MethodOptions {
			next.ServeHTTP(w, r)
			return
		}
		if !strings.HasPrefix(r.URL.Path, "/api/") && r.URL.Path != "/ws" {
			next.ServeHTTP(w, r)
			return
		}

		token := extractRequestToken(r)
		if !tokensMatch(token, a.security.AuthToken) {
			writeAPIError(w, http.StatusUnauthorized, "unauthorized", "missing or invalid authentication token")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a *WebAdapter) bodyLimitMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Body != nil && isMutatingMethod(r.Method) {
			limit := a.security.MaxBodyBytes
			if r.URL.Path == "/api/attachments" && limit < maxAttachmentUploadBytes {
				limit = maxAttachmentUploadBytes
			}
			if r.URL.Path == "/api/speech/transcribe" && limit < maxVoiceAudioUploadBytes {
				limit = maxVoiceAudioUploadBytes
			}
			r.Body = http.MaxBytesReader(w, r.Body, limit)
		}
		next.ServeHTTP(w, r)
	})
}

func (a *WebAdapter) timeoutMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if isStreamingPath(r.URL.Path) {
			next.ServeHTTP(w, r)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), a.security.RequestTimeout)
		defer cancel()
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func isAllowedOrigin(origin, reqHost string, allowlist []string) bool {
	for _, candidate := range allowlist {
		if strings.EqualFold(strings.TrimSpace(candidate), origin) {
			return true
		}
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Host == "" || reqHost == "" {
		return false
	}
	return strings.EqualFold(parsed.Host, reqHost)
}

func setCORSHeaders(w http.ResponseWriter, origin string) {
	w.Header().Set("Access-Control-Allow-Origin", origin)
	w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, Last-Event-ID")
	w.Header().Set("Access-Control-Allow-Credentials", "true")
}

func requiresOriginCheck(r *http.Request) bool {
	if isMutatingMethod(r.Method) {
		return true
	}
	return isStreamingPath(r.URL.Path)
}

func isMutatingMethod(method string) bool {
	switch method {
	case http.MethodPost, http.MethodPut, http.MethodPatch, http.MethodDelete:
		return true
	default:
		return false
	}
}

func isStreamingPath(path string) bool {
	return path == "/api/stream" || path == "/ws" || path == "/api/voice/live"
}

func isArtifactDownloadRequest(r *http.Request) bool {
	return r.Method == http.MethodGet &&
		strings.HasPrefix(r.URL.Path, "/api/artifacts/") &&
		r.URL.Query().Get("download") == "1"
}

func extractRequestToken(r *http.Request) string {
	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(auth), "bearer ") {
		return strings.TrimSpace(auth[7:])
	}
	if cookie, err := r.Cookie(sessionCookieName); err == nil && strings.TrimSpace(cookie.Value) != "" {
		return strings.TrimSpace(cookie.Value)
	}
	if isArtifactDownloadRequest(r) {
		return strings.TrimSpace(r.URL.Query().Get("token"))
	}
	if r.URL.Path == "/api/voice/live" {
		return strings.TrimSpace(r.URL.Query().Get("token"))
	}
	return ""
}

func tokensMatch(provided, expected string) bool {
	if expected == "" || provided == "" {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(provided), []byte(expected)) == 1
}

func writeAPIError(w http.ResponseWriter, status int, code, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{
		"error": message,
		"code":  code,
	})
}
