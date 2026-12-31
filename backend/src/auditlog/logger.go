package auditlog

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"assistant/src/redaction"
)

// ConfigChange describes one auditable configuration mutation.
type ConfigChange struct {
	Timestamp time.Time `json:"timestamp"`
	Actor     string    `json:"actor"`
	SessionID string    `json:"session_id,omitempty"`
	Target    string    `json:"target"`
	Field     string    `json:"field"`
	OldValue  string    `json:"old_value,omitempty"`
	NewValue  string    `json:"new_value,omitempty"`
	Status    string    `json:"status"`
	ErrorCode string    `json:"error_code,omitempty"`
	Detail    string    `json:"detail,omitempty"`
}

// ErrorRecord describes one server-side error with its stable error code.
type ErrorRecord struct {
	Timestamp time.Time `json:"timestamp"`
	Code      string    `json:"code"`
	Status    int       `json:"status,omitempty"`
	Component string    `json:"component"`
	SessionID string    `json:"session_id,omitempty"`
	TurnID    string    `json:"turn_id,omitempty"`
	Method    string    `json:"method,omitempty"`
	Path      string    `json:"path,omitempty"`
	Detail    string    `json:"detail"`
}

// Sink accepts configuration change audit records.
type Sink interface {
	RecordConfigChange(ctx context.Context, change ConfigChange)
}

// Logger appends structured JSONL audit records to server-side log files.
type Logger struct {
	mu         sync.Mutex
	configPath string
	errorPath  string
}

// NewLogger creates a logger rooted in logsDir. Files are created lazily on first write.
func NewLogger(logsDir string) (*Logger, error) {
	cleanDir := strings.TrimSpace(logsDir)
	if cleanDir == "" {
		return nil, fmt.Errorf("audit log directory cannot be empty")
	}
	if err := os.MkdirAll(cleanDir, 0o755); err != nil {
		return nil, fmt.Errorf("failed to create audit log directory %q: %w", cleanDir, err)
	}
	return &Logger{
		configPath: filepath.Join(cleanDir, "config_audit.log"),
		errorPath:  filepath.Join(cleanDir, "errors.log"),
	}, nil
}

// ConfigPath returns the path of the config audit JSONL log.
func (l *Logger) ConfigPath() string {
	if l == nil {
		return ""
	}
	return l.configPath
}

// ErrorPath returns the path of the server error JSONL log.
func (l *Logger) ErrorPath() string {
	if l == nil {
		return ""
	}
	return l.errorPath
}

// LogConfigChange appends a configuration audit record.
func (l *Logger) LogConfigChange(entry ConfigChange) error {
	if l == nil {
		return nil
	}
	if entry.Timestamp.IsZero() {
		entry.Timestamp = time.Now().UTC()
	}
	if strings.TrimSpace(entry.Actor) == "" {
		entry.Actor = "system"
	}
	if strings.TrimSpace(entry.Status) == "" {
		entry.Status = "applied"
	}
	entry.OldValue = redaction.RedactSecrets(entry.OldValue)
	entry.NewValue = redaction.RedactSecrets(entry.NewValue)
	entry.Detail = redaction.RedactSecrets(entry.Detail)
	return l.appendJSON(l.configPath, entry)
}

// RecordConfigChange implements Sink.
func (l *Logger) RecordConfigChange(_ context.Context, change ConfigChange) {
	_ = l.LogConfigChange(change)
}

// LogError appends a structured server-side error record.
func (l *Logger) LogError(record ErrorRecord) error {
	if l == nil {
		return nil
	}
	if record.Timestamp.IsZero() {
		record.Timestamp = time.Now().UTC()
	}
	if strings.TrimSpace(record.Component) == "" {
		record.Component = "server"
	}
	record.Detail = redaction.RedactSecrets(record.Detail)
	return l.appendJSON(l.errorPath, record)
}

func (l *Logger) appendJSON(path string, value interface{}) error {
	encoded, err := json.Marshal(value)
	if err != nil {
		return fmt.Errorf("failed to encode audit log entry: %w", err)
	}
	encoded = append(encoded, '\n')

	l.mu.Lock()
	defer l.mu.Unlock()

	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
	if err != nil {
		return fmt.Errorf("failed to open audit log %q: %w", path, err)
	}
	defer func() { _ = f.Close() }()

	if _, err := f.Write(encoded); err != nil {
		return fmt.Errorf("failed to append audit log %q: %w", path, err)
	}
	return nil
}

func stringifyValue(value interface{}) string {
	if value == nil {
		return ""
	}
	switch typed := value.(type) {
	case string:
		return typed
	case bool:
		if typed {
			return "true"
		}
		return "false"
	case float64:
		return fmt.Sprintf("%v", typed)
	case int:
		return fmt.Sprintf("%d", typed)
	case int64:
		return fmt.Sprintf("%d", typed)
	default:
		raw, err := json.Marshal(typed)
		if err != nil {
			return fmt.Sprintf("%v", typed)
		}
		return string(raw)
	}
}

// StringValue formats a configuration value for audit logging.
func StringValue(value interface{}) string {
	return stringifyValue(value)
}
