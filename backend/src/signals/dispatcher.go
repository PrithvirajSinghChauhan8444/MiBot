package signals

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"sync"
	"time"

	"assistant/src/notify"
	"github.com/google/uuid"
)

var signalVarRe = regexp.MustCompile(`\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}`)

// DispatcherConfig configures SignalDispatcher dependencies.
type DispatcherConfig struct {
	Store     *SQLiteStore
	Assigner  TaskAssigner
	Inspector StateInspector
	Notifier  AlertNotifier
	Clock     func() time.Time
}

// SignalDispatcher tracks assistant runtime state, receives system/custom signals,
// and assigns subscribed custom tasks to the assistant orchestrator/agents.
type SignalDispatcher struct {
	cfg      DispatcherConfig
	bootedAt time.Time
	mu       sync.RWMutex
	ready    bool
	wg       sync.WaitGroup
}

// NewSignalDispatcher constructs a validated SignalDispatcher.
func NewSignalDispatcher(cfg DispatcherConfig) (*SignalDispatcher, error) {
	if cfg.Store == nil {
		return nil, errors.New("signals SQLiteStore cannot be nil")
	}
	if cfg.Clock == nil {
		cfg.Clock = func() time.Time { return time.Now().UTC() }
	}
	return &SignalDispatcher{
		cfg:      cfg,
		bootedAt: cfg.Clock().UTC(),
		ready:    true,
	}, nil
}

// Stop waits for any in-flight async signal task assignments to finish.
func (d *SignalDispatcher) Stop() {
	d.mu.Lock()
	d.ready = false
	d.mu.Unlock()
	d.wg.Wait()
}

// State returns the current AssistantState combining boot metadata and live StateInspector data.
func (d *SignalDispatcher) State(ctx context.Context) AssistantState {
	d.mu.RLock()
	st := AssistantState{
		Ready:    d.ready,
		BootedAt: d.bootedAt,
	}
	d.mu.RUnlock()

	if d.cfg.Inspector != nil {
		live := d.cfg.Inspector.InspectState(ctx)
		st.ActiveSessionID = live.ActiveSessionID
		st.SchedulerRunning = live.SchedulerRunning
		st.MailWatcherRunning = live.MailWatcherRunning
	}
	return st
}

// CreateTask validates and persists a signal-triggered assistant task.
func (d *SignalDispatcher) CreateTask(ctx context.Context, input CreateTaskInput) (*SignalTask, error) {
	name := strings.TrimSpace(input.Name)
	sig := strings.TrimSpace(input.Signal)
	prompt := strings.TrimSpace(input.TaskPrompt)
	if name == "" || sig == "" || prompt == "" {
		return nil, fmt.Errorf("%w: name, signal, and task_prompt are required", ErrInvalidSignalTask)
	}
	notifyMode := input.NotifyMode
	if notifyMode == "" {
		notifyMode = NotifyOnError
	}
	enabled := true
	if input.Enabled != nil {
		enabled = *input.Enabled
	}

	now := d.cfg.Clock().UTC()
	task := SignalTask{
		ID:          "sig_" + uuid.NewString()[:8],
		Name:        name,
		Description: strings.TrimSpace(input.Description),
		Signal:      sig,
		Filter:      cloneMap(input.Filter),
		TaskPrompt:  prompt,
		TargetAgent: strings.TrimSpace(input.TargetAgent),
		NotifyMode:  notifyMode,
		Enabled:     enabled,
		OneShot:     input.OneShot,
		CreatedAt:   now,
		UpdatedAt:   now,
	}
	if err := d.cfg.Store.CreateTask(ctx, task); err != nil {
		return nil, err
	}
	return &task, nil
}

// GetTask retrieves a signal task by ID.
func (d *SignalDispatcher) GetTask(ctx context.Context, id string) (*SignalTask, error) {
	return d.cfg.Store.GetTask(ctx, strings.TrimSpace(id))
}

// ListTasks returns signal tasks optionally filtered by signal name.
func (d *SignalDispatcher) ListTasks(ctx context.Context, signalName string) ([]SignalTask, error) {
	return d.cfg.Store.ListTasks(ctx, signalName, false)
}

// UpdateTask applies mutable fields to an existing signal task.
func (d *SignalDispatcher) UpdateTask(ctx context.Context, id string, patch UpdateTaskInput) (*SignalTask, error) {
	task, err := d.cfg.Store.GetTask(ctx, strings.TrimSpace(id))
	if err != nil {
		return nil, err
	}
	if patch.Name != nil {
		task.Name = strings.TrimSpace(*patch.Name)
	}
	if patch.Description != nil {
		task.Description = strings.TrimSpace(*patch.Description)
	}
	if patch.Signal != nil {
		task.Signal = strings.TrimSpace(*patch.Signal)
	}
	if patch.Filter != nil {
		task.Filter = cloneMap(patch.Filter)
	}
	if patch.TaskPrompt != nil {
		task.TaskPrompt = strings.TrimSpace(*patch.TaskPrompt)
	}
	if patch.TargetAgent != nil {
		task.TargetAgent = strings.TrimSpace(*patch.TargetAgent)
	}
	if patch.NotifyMode != nil {
		task.NotifyMode = *patch.NotifyMode
	}
	if patch.Enabled != nil {
		task.Enabled = *patch.Enabled
	}
	if patch.OneShot != nil {
		task.OneShot = *patch.OneShot
	}
	task.UpdatedAt = d.cfg.Clock().UTC()
	if err := d.cfg.Store.UpdateTask(ctx, *task); err != nil {
		return nil, err
	}
	return task, nil
}

// DeleteTask deletes a signal task by ID.
func (d *SignalDispatcher) DeleteTask(ctx context.Context, id string) error {
	return d.cfg.Store.DeleteTask(ctx, strings.TrimSpace(id))
}

// ListRuns returns recent signal task execution records.
func (d *SignalDispatcher) ListRuns(ctx context.Context, taskID string, limit int) ([]SignalRunRecord, error) {
	return d.cfg.Store.ListRuns(ctx, taskID, limit)
}

// EmitAsync emits a signal in a tracked background goroutine without blocking the caller.
func (d *SignalDispatcher) EmitAsync(ctx context.Context, signalName, source string, payload map[string]string) {
	d.wg.Add(1)
	go func() {
		defer d.wg.Done()
		_, _ = d.Emit(ctx, signalName, source, payload)
	}()
}

// Emit dispatches all enabled SignalTasks subscribed to signalName whose filter matches payload.
func (d *SignalDispatcher) Emit(ctx context.Context, signalName, source string, payload map[string]string) ([]SignalRunRecord, error) {
	cleanSig := strings.TrimSpace(signalName)
	if cleanSig == "" {
		return nil, nil
	}
	tasks, err := d.cfg.Store.ListTasks(ctx, cleanSig, true)
	if err != nil {
		return nil, err
	}

	ev := SignalEvent{
		Name:      cleanSig,
		Source:    strings.TrimSpace(source),
		Payload:   payload,
		State:     d.State(ctx),
		EmittedAt: d.cfg.Clock().UTC(),
	}

	runs := make([]SignalRunRecord, 0, len(tasks))
	for _, task := range tasks {
		if ctx.Err() != nil {
			break
		}
		if !matchesFilter(task.Filter, payload) {
			continue
		}
		runs = append(runs, d.assignAndRecord(ctx, task, ev))
	}
	return runs, nil
}

func (d *SignalDispatcher) assignAndRecord(ctx context.Context, task SignalTask, ev SignalEvent) SignalRunRecord {
	started := d.cfg.Clock().UTC()
	sessionID := fmt.Sprintf("signal_%s", task.ID)
	prompt := renderSignalPrompt(task.TaskPrompt, ev)

	var output string
	var assignErr error
	if d.cfg.Assigner == nil {
		assignErr = errors.New("task assigner unavailable")
	} else {
		res, err := d.cfg.Assigner.AssignTask(ctx, TaskAssignmentRequest{
			SessionID:   sessionID,
			TaskID:      task.ID,
			TaskName:    task.Name,
			Signal:      ev.Name,
			TargetAgent: task.TargetAgent,
			Prompt:      prompt,
		})
		assignErr = err
		output = strings.TrimSpace(res.Output)
	}

	now := d.cfg.Clock().UTC()
	elapsedMs := now.Sub(started).Milliseconds()
	if elapsedMs < 0 {
		elapsedMs = 0
	}

	status := "success"
	errMsg := ""
	if assignErr != nil {
		status = "error"
		errMsg = assignErr.Error()
		task.LastError = errMsg
	} else {
		task.LastError = ""
		task.LastOutput = truncate(output, 1000)
	}
	task.RunCount++
	task.LastRunAt = &now
	task.LastStatus = status
	task.UpdatedAt = now
	if task.OneShot {
		task.Enabled = false
	}
	_ = d.cfg.Store.UpdateTask(ctx, task)

	rec := SignalRunRecord{
		TaskID:     task.ID,
		TaskName:   task.Name,
		Signal:     ev.Name,
		SessionID:  sessionID,
		Status:     status,
		Output:     truncate(output, 400),
		Error:      errMsg,
		DurationMs: elapsedMs,
		ExecutedAt: now,
	}
	_ = d.cfg.Store.RecordRun(ctx, rec)
	d.maybeNotify(ctx, task, output, assignErr)
	return rec
}

func (d *SignalDispatcher) maybeNotify(ctx context.Context, task SignalTask, output string, err error) {
	if d.cfg.Notifier == nil || task.NotifyMode == NotifyNever {
		return
	}
	if task.NotifyMode == NotifyOnError && err == nil {
		return
	}
	urgency := notify.UrgencyNormal
	body := output
	title := task.Name
	if err != nil {
		urgency = notify.UrgencyCritical
		body = err.Error()
		title = task.Name + " Failed"
	} else if strings.TrimSpace(body) == "" {
		body = fmt.Sprintf("Completed signal task for %s", task.Signal)
	}
	_, _ = d.cfg.Notifier.SendToast(ctx, notify.ToastRequest{
		Title:   title,
		Body:    truncate(body, 280),
		Urgency: urgency,
	})
}

func renderSignalPrompt(raw string, ev SignalEvent) string {
	if !strings.Contains(raw, "{{") {
		return raw
	}
	return signalVarRe.ReplaceAllStringFunc(raw, func(match string) string {
		sub := signalVarRe.FindStringSubmatch(match)
		if len(sub) < 2 {
			return match
		}
		key := sub[1]
		switch {
		case key == "signal.name":
			return ev.Name
		case key == "signal.source":
			return ev.Source
		case key == "state.active_session_id":
			return ev.State.ActiveSessionID
		case strings.HasPrefix(key, "signal.payload."):
			return ev.Payload[strings.TrimPrefix(key, "signal.payload.")]
		default:
			return ""
		}
	})
}

func matchesFilter(filter, payload map[string]string) bool {
	if len(filter) == 0 {
		return true
	}
	for k, expected := range filter {
		actual, ok := payload[k]
		if !ok || !strings.EqualFold(strings.TrimSpace(actual), strings.TrimSpace(expected)) {
			return false
		}
	}
	return true
}

func cloneMap(src map[string]string) map[string]string {
	if len(src) == 0 {
		return nil
	}
	out := make(map[string]string, len(src))
	for k, v := range src {
		if clean := strings.TrimSpace(k); clean != "" {
			out[clean] = v
		}
	}
	return out
}

func truncate(s string, maxLen int) string {
	trimmed := strings.TrimSpace(s)
	if maxLen <= 0 || len(trimmed) <= maxLen {
		return trimmed
	}
	if maxLen <= 3 {
		return trimmed[:maxLen]
	}
	return trimmed[:maxLen-3] + "..."
}
