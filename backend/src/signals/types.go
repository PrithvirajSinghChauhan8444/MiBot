package signals

import (
	"context"
	"errors"
	"time"

	"assistant/src/notify"
)

var (
	// ErrTaskNotFound is returned when a signal task ID does not exist.
	ErrTaskNotFound = errors.New("signal task not found")
	// ErrInvalidSignalTask is returned when required signal task fields are missing or invalid.
	ErrInvalidSignalTask = errors.New("invalid signal task definition")
)

// Built-in system lifecycle and runtime signal names.
const (
	SignalStartup        = "assistant.startup"
	SignalShutdown       = "assistant.shutdown"
	SignalSessionChanged = "session.changed"
	SignalScreenUnlock   = "desktop.screen_unlock"
	SignalScreenLock     = "desktop.screen_lock"
	SignalMailReceived   = "mail.received"
)

// NotifyMode controls when a signal task emits a desktop notification.
type NotifyMode string

const (
	NotifyAlways  NotifyMode = "always"
	NotifyOnError NotifyMode = "on_error"
	NotifyNever   NotifyMode = "never"
)

// AssistantState captures live runtime state of the assistant available to signal handlers.
type AssistantState struct {
	Ready              bool      `json:"ready"`
	BootedAt           time.Time `json:"booted_at"`
	ActiveSessionID    string    `json:"active_session_id,omitempty"`
	SchedulerRunning   bool      `json:"scheduler_running"`
	MailWatcherRunning bool      `json:"mail_watcher_running"`
}

// SignalTask binds a system or custom signal to an autonomous assistant task.
type SignalTask struct {
	ID          string            `json:"id"`
	Name        string            `json:"name"`
	Description string            `json:"description,omitempty"`
	Signal      string            `json:"signal"`
	Filter      map[string]string `json:"filter,omitempty"`
	TaskPrompt  string            `json:"task_prompt"`
	TargetAgent string            `json:"target_agent,omitempty"`
	NotifyMode  NotifyMode        `json:"notify_mode"`
	Enabled     bool              `json:"enabled"`
	OneShot     bool              `json:"one_shot"`
	RunCount    int               `json:"run_count"`
	LastRunAt   *time.Time        `json:"last_run_at,omitempty"`
	LastStatus  string            `json:"last_status,omitempty"`
	LastError   string            `json:"last_error,omitempty"`
	LastOutput  string            `json:"last_output,omitempty"`
	CreatedAt   time.Time         `json:"created_at"`
	UpdatedAt   time.Time         `json:"updated_at"`
}

// CreateTaskInput supplies fields required to register a signal-triggered assistant task.
type CreateTaskInput struct {
	Name        string            `json:"name"`
	Description string            `json:"description,omitempty"`
	Signal      string            `json:"signal"`
	Filter      map[string]string `json:"filter,omitempty"`
	TaskPrompt  string            `json:"task_prompt"`
	TargetAgent string            `json:"target_agent,omitempty"`
	NotifyMode  NotifyMode        `json:"notify_mode,omitempty"`
	Enabled     *bool             `json:"enabled,omitempty"`
	OneShot     bool              `json:"one_shot,omitempty"`
}

// UpdateTaskInput specifies mutable fields when updating a signal task.
type UpdateTaskInput struct {
	Name        *string           `json:"name,omitempty"`
	Description *string           `json:"description,omitempty"`
	Signal      *string           `json:"signal,omitempty"`
	Filter      map[string]string `json:"filter,omitempty"`
	TaskPrompt  *string           `json:"task_prompt,omitempty"`
	TargetAgent *string           `json:"target_agent,omitempty"`
	NotifyMode  *NotifyMode       `json:"notify_mode,omitempty"`
	Enabled     *bool             `json:"enabled,omitempty"`
	OneShot     *bool             `json:"one_shot,omitempty"`
}

// SignalRunRecord records a single signal-triggered task assignment.
type SignalRunRecord struct {
	ID          int64     `json:"id"`
	TaskID      string    `json:"task_id"`
	TaskName    string    `json:"task_name"`
	Signal      string    `json:"signal"`
	SessionID   string    `json:"session_id,omitempty"`
	Status      string    `json:"status"` // "success", "error"
	Output      string    `json:"output,omitempty"`
	Error       string    `json:"error,omitempty"`
	DurationMs  int64     `json:"duration_ms"`
	ExecutedAt  time.Time `json:"executed_at"`
}

// SignalEvent represents an emitted system or custom signal with runtime state.
type SignalEvent struct {
	Name      string            `json:"name"`
	Source    string            `json:"source,omitempty"`
	Payload   map[string]string `json:"payload,omitempty"`
	State     AssistantState    `json:"state"`
	EmittedAt time.Time         `json:"emitted_at"`
}

// TaskAssignmentRequest dispatches a signal task to the assistant orchestrator/gateway.
type TaskAssignmentRequest struct {
	SessionID   string `json:"session_id"`
	TaskID      string `json:"task_id"`
	TaskName    string `json:"task_name"`
	Signal      string `json:"signal"`
	TargetAgent string `json:"target_agent,omitempty"`
	Prompt      string `json:"prompt"`
}

// TaskAssignmentResult holds the output of an assigned assistant task.
type TaskAssignmentResult struct {
	SessionID string `json:"session_id"`
	Output    string `json:"output"`
}

// TaskAssigner dispatches tasks to the assistant's cognitive/orchestrator plane.
type TaskAssigner interface {
	AssignTask(ctx context.Context, req TaskAssignmentRequest) (TaskAssignmentResult, error)
}

// StateInspector inspects the live runtime state of the assistant.
type StateInspector interface {
	InspectState(ctx context.Context) AssistantState
}

// AlertNotifier sends optional desktop toast alerts on signal task completion or errors.
type AlertNotifier interface {
	SendToast(ctx context.Context, req notify.ToastRequest) (notify.ToastResult, error)
}
