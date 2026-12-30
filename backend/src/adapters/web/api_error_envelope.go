package web

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"

	"assistant/src/auditlog"
	"assistant/src/errcodes"
)

const maxCapturedErrorBodyBytes = 64 * 1024

// SetAuditLogger attaches the structured server-side error/audit logger.
func (a *WebAdapter) SetAuditLogger(logger *auditlog.Logger) {
	if a == nil {
		return
	}
	a.auditLog = logger
}

// logServerError appends a server-side error record with its stable code.
func (a *WebAdapter) logServerError(r *http.Request, status int, code, detail string) {
	if a == nil || a.auditLog == nil {
		return
	}
	record := auditlog.ErrorRecord{
		Code:      code,
		Status:    status,
		Component: "web",
		Detail:    strings.TrimSpace(detail),
	}
	if r != nil {
		record.Method = r.Method
		record.Path = r.URL.Path
	}
	if err := a.auditLog.LogError(record); err != nil {
		_, _ = fmt.Fprintf(os.Stderr, "Warning: failed to persist web error log: %v\n", err)
	}
}

// apiErrorMiddleware guarantees every non-streaming API error is returned as
// structured JSON with a stable code and safe user-facing message, while the
// raw detail is recorded in server-side error logs.
func (a *WebAdapter) apiErrorMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !shouldEnvelopeAPIError(r) {
			next.ServeHTTP(w, r)
			return
		}
		writer := &apiErrorEnvelopeWriter{ResponseWriter: w}
		next.ServeHTTP(writer, r)
		if !writer.intercepted {
			return
		}
		detail, code := parseCapturedError(writer.status, writer.body.Bytes())
		if code == "" {
			code = errcodes.DefaultCodeForStatus(writer.status)
		}
		safeMessage := errcodes.UserMessage(code)
		response, err := json.Marshal(map[string]string{
			"code":  string(code),
			"error": safeMessage,
		})
		if err != nil {
			response = []byte(`{"code":"internal_error","error":"An unexpected server error occurred. Please try again."}`)
		}
		_, _ = writer.ResponseWriter.Write(append(response, '\n'))
		a.logServerError(r, writer.status, string(code), detail)
	})
}

func shouldEnvelopeAPIError(r *http.Request) bool {
	if r == nil || r.URL == nil {
		return false
	}
	path := r.URL.Path
	return strings.HasPrefix(path, "/api/") && !isStreamingPath(path)
}

type apiErrorEnvelopeWriter struct {
	http.ResponseWriter
	status      int
	wroteHeader bool
	intercepted bool
	body        bytes.Buffer
}

func (w *apiErrorEnvelopeWriter) WriteHeader(status int) {
	if w.wroteHeader {
		return
	}
	w.status = status
	w.wroteHeader = true
	if status >= 400 {
		w.intercepted = true
		w.Header().Set("Content-Type", "application/json")
	}
	w.ResponseWriter.WriteHeader(status)
}

func (w *apiErrorEnvelopeWriter) Write(payload []byte) (int, error) {
	if !w.wroteHeader {
		w.WriteHeader(http.StatusOK)
	}
	if w.intercepted {
		if w.body.Len()+len(payload) <= maxCapturedErrorBodyBytes {
			_, _ = w.body.Write(payload)
		}
		return len(payload), nil
	}
	return w.ResponseWriter.Write(payload)
}

func (w *apiErrorEnvelopeWriter) Flush() {
	if w.intercepted {
		return
	}
	if flusher, ok := w.ResponseWriter.(http.Flusher); ok {
		flusher.Flush()
	}
}

func parseCapturedError(status int, body []byte) (detail string, code errcodes.Code) {
	raw := strings.TrimSpace(string(body))
	if raw == "" {
		return http.StatusText(status), errcodes.DefaultCodeForStatus(status)
	}
	var parsed struct {
		Code    string `json:"code"`
		Error   string `json:"error"`
		Message string `json:"message"`
		Detail  string `json:"detail"`
	}
	if err := json.Unmarshal(body, &parsed); err == nil {
		detail = firstNonEmptyString(parsed.Detail, parsed.Error, parsed.Message, raw)
		if parsed.Code != "" {
			return detail, errcodes.Code(parsed.Code)
		}
		return detail, errcodes.DefaultCodeForStatus(status)
	}
	return raw, errcodes.DefaultCodeForStatus(status)
}

func firstNonEmptyString(values ...string) string {
	for _, value := range values {
		if strings.TrimSpace(value) != "" {
			return value
		}
	}
	return ""
}
