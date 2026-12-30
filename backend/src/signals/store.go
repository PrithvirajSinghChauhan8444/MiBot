package signals

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

const signalTaskColumns = `
	id, name, description, signal, filter_json, task_prompt, target_agent,
	notify_mode, enabled, one_shot, run_count, last_run_at, last_status,
	last_error, last_output, created_at, updated_at
`

// SQLiteStore persists signal-triggered tasks and execution history in SQLite.
type SQLiteStore struct {
	db     *sql.DB
	ownsDB bool
}

// NewSQLiteStore wraps an existing *sql.DB handle and initializes signal tables.
func NewSQLiteStore(db *sql.DB) (*SQLiteStore, error) {
	if db == nil {
		return nil, errors.New("sqlite db handle cannot be nil")
	}
	s := &SQLiteStore{db: db}
	if err := s.InitSchema(); err != nil {
		return nil, err
	}
	return s, nil
}

// OpenSQLiteStore opens a dedicated SQLite WAL database at dbPath for standalone/test usage.
func OpenSQLiteStore(dbPath string) (*SQLiteStore, error) {
	if strings.TrimSpace(dbPath) == "" {
		return nil, errors.New("dbPath cannot be empty")
	}
	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("failed to open signals sqlite db: %w", err)
	}
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	for _, pragma := range []string{
		"PRAGMA journal_mode = WAL;",
		"PRAGMA synchronous = NORMAL;",
		"PRAGMA busy_timeout = 5000;",
	} {
		if _, err := db.Exec(pragma); err != nil {
			_ = db.Close()
			return nil, fmt.Errorf("failed to execute %q: %w", pragma, err)
		}
	}
	s, err := NewSQLiteStore(db)
	if err != nil {
		_ = db.Close()
		return nil, err
	}
	s.ownsDB = true
	return s, nil
}

// Close closes the database handle only if opened exclusively by this store.
func (s *SQLiteStore) Close() error {
	if s.ownsDB && s.db != nil {
		return s.db.Close()
	}
	return nil
}

// InitSchema creates signal_tasks and signal_runs tables if absent.
func (s *SQLiteStore) InitSchema() error {
	ddl := `
	CREATE TABLE IF NOT EXISTS signal_tasks (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		signal TEXT NOT NULL,
		filter_json TEXT NOT NULL DEFAULT '{}',
		task_prompt TEXT NOT NULL,
		target_agent TEXT NOT NULL DEFAULT '',
		notify_mode TEXT NOT NULL DEFAULT 'on_error',
		enabled BOOLEAN NOT NULL DEFAULT 1,
		one_shot BOOLEAN NOT NULL DEFAULT 0,
		run_count INTEGER NOT NULL DEFAULT 0,
		last_run_at TIMESTAMP NULL,
		last_status TEXT NOT NULL DEFAULT '',
		last_error TEXT NOT NULL DEFAULT '',
		last_output TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMP NOT NULL,
		updated_at TIMESTAMP NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_signal_tasks_signal ON signal_tasks(signal, enabled);
	CREATE INDEX IF NOT EXISTS idx_signal_tasks_signal_created ON signal_tasks(signal, enabled, created_at ASC);
	CREATE INDEX IF NOT EXISTS idx_signal_tasks_created ON signal_tasks(created_at ASC, id ASC);

	CREATE TABLE IF NOT EXISTS signal_runs (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		task_id TEXT NOT NULL,
		task_name TEXT NOT NULL,
		signal TEXT NOT NULL,
		session_id TEXT NOT NULL DEFAULT '',
		status TEXT NOT NULL,
		output TEXT NOT NULL DEFAULT '',
		error TEXT NOT NULL DEFAULT '',
		duration_ms INTEGER NOT NULL DEFAULT 0,
		executed_at TIMESTAMP NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_signal_runs_task ON signal_runs(task_id, id DESC);
	CREATE INDEX IF NOT EXISTS idx_signal_runs_id ON signal_runs(id DESC);
	`
	if _, err := s.db.Exec(ddl); err != nil {
		return fmt.Errorf("failed to initialize signals schema: %w", err)
	}
	return nil
}

// CreateTask inserts a new signal task.
func (s *SQLiteStore) CreateTask(ctx context.Context, task SignalTask) error {
	filterJSON, err := marshalFilter(task.Filter)
	if err != nil {
		return err
	}
	query := `INSERT INTO signal_tasks (` + signalTaskColumns + `) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`
	_, err = s.db.ExecContext(ctx, query,
		task.ID, task.Name, task.Description, task.Signal, filterJSON,
		task.TaskPrompt, task.TargetAgent, string(task.NotifyMode),
		task.Enabled, task.OneShot, task.RunCount, nullableTime(task.LastRunAt),
		task.LastStatus, task.LastError, task.LastOutput,
		task.CreatedAt.UTC(), task.UpdatedAt.UTC(),
	)
	if err != nil {
		return fmt.Errorf("failed to create signal task %q: %w", task.ID, err)
	}
	return nil
}

// UpdateTask updates an existing signal task.
func (s *SQLiteStore) UpdateTask(ctx context.Context, task SignalTask) error {
	filterJSON, err := marshalFilter(task.Filter)
	if err != nil {
		return err
	}
	query := `
	UPDATE signal_tasks SET
		name = ?, description = ?, signal = ?, filter_json = ?,
		task_prompt = ?, target_agent = ?, notify_mode = ?,
		enabled = ?, one_shot = ?, run_count = ?, last_run_at = ?,
		last_status = ?, last_error = ?, last_output = ?, updated_at = ?
	WHERE id = ?;
	`
	res, err := s.db.ExecContext(ctx, query,
		task.Name, task.Description, task.Signal, filterJSON,
		task.TaskPrompt, task.TargetAgent, string(task.NotifyMode),
		task.Enabled, task.OneShot, task.RunCount, nullableTime(task.LastRunAt),
		task.LastStatus, task.LastError, task.LastOutput, task.UpdatedAt.UTC(), task.ID,
	)
	if err != nil {
		return fmt.Errorf("failed to update signal task %q: %w", task.ID, err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrTaskNotFound
	}
	return nil
}

// GetTask fetches a signal task by ID.
func (s *SQLiteStore) GetTask(ctx context.Context, id string) (*SignalTask, error) {
	query := `SELECT ` + signalTaskColumns + ` FROM signal_tasks WHERE id = ?;`
	row := s.db.QueryRowContext(ctx, query, id)
	task, err := scanSignalTask(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrTaskNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("failed to fetch signal task %q: %w", id, err)
	}
	return task, nil
}

// ListTasks returns signal tasks optionally filtered by signal name.
func (s *SQLiteStore) ListTasks(ctx context.Context, signalName string, enabledOnly bool) ([]SignalTask, error) {
	var clauses []string
	var args []interface{}
	if clean := strings.TrimSpace(signalName); clean != "" {
		clauses = append(clauses, "signal = ?")
		args = append(args, clean)
	}
	if enabledOnly {
		clauses = append(clauses, "enabled = 1")
	}
	query := `SELECT ` + signalTaskColumns + ` FROM signal_tasks`
	if len(clauses) > 0 {
		query += " WHERE " + strings.Join(clauses, " AND ")
	}
	query += " ORDER BY created_at ASC;"
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("failed to list signal tasks: %w", err)
	}
	defer rows.Close()

	tasks := make([]SignalTask, 0)
	for rows.Next() {
		task, err := scanSignalTask(rows)
		if err != nil {
			return nil, err
		}
		tasks = append(tasks, *task)
	}
	return tasks, rows.Err()
}

// DeleteTask removes a signal task by ID.
func (s *SQLiteStore) DeleteTask(ctx context.Context, id string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM signal_tasks WHERE id = ?;`, id)
	if err != nil {
		return fmt.Errorf("failed to delete signal task %q: %w", id, err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrTaskNotFound
	}
	return nil
}

// RecordRun logs a signal task execution record.
func (s *SQLiteStore) RecordRun(ctx context.Context, rec SignalRunRecord) error {
	if rec.ExecutedAt.IsZero() {
		rec.ExecutedAt = time.Now().UTC()
	}
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO signal_runs (task_id, task_name, signal, session_id, status, output, error, duration_ms, executed_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
		rec.TaskID, rec.TaskName, rec.Signal, rec.SessionID,
		rec.Status, rec.Output, rec.Error, rec.DurationMs, rec.ExecutedAt.UTC(),
	)
	if err != nil {
		return fmt.Errorf("failed to record signal run for %q: %w", rec.TaskID, err)
	}
	return nil
}

// ListRuns retrieves recent signal task execution records.
func (s *SQLiteStore) ListRuns(ctx context.Context, taskID string, limit int) ([]SignalRunRecord, error) {
	if limit <= 0 {
		limit = 25
	}
	var rows *sql.Rows
	var err error
	if clean := strings.TrimSpace(taskID); clean != "" {
		rows, err = s.db.QueryContext(ctx, `
			SELECT id, task_id, task_name, signal, session_id, status, output, error, duration_ms, executed_at
			FROM signal_runs WHERE task_id = ? ORDER BY id DESC LIMIT ?;`, clean, limit)
	} else {
		rows, err = s.db.QueryContext(ctx, `
			SELECT id, task_id, task_name, signal, session_id, status, output, error, duration_ms, executed_at
			FROM signal_runs ORDER BY id DESC LIMIT ?;`, limit)
	}
	if err != nil {
		return nil, fmt.Errorf("failed to list signal runs: %w", err)
	}
	defer rows.Close()

	runs := make([]SignalRunRecord, 0)
	for rows.Next() {
		var r SignalRunRecord
		if err := rows.Scan(&r.ID, &r.TaskID, &r.TaskName, &r.Signal, &r.SessionID, &r.Status, &r.Output, &r.Error, &r.DurationMs, &r.ExecutedAt); err != nil {
			return nil, fmt.Errorf("failed to scan signal run: %w", err)
		}
		runs = append(runs, r)
	}
	return runs, rows.Err()
}

type rowScanner interface {
	Scan(dest ...interface{}) error
}

func scanSignalTask(row rowScanner) (*SignalTask, error) {
	var t SignalTask
	var filterJSON, notifyStr string
	var lastRun sql.NullTime
	err := row.Scan(
		&t.ID, &t.Name, &t.Description, &t.Signal, &filterJSON,
		&t.TaskPrompt, &t.TargetAgent, &notifyStr, &t.Enabled, &t.OneShot,
		&t.RunCount, &lastRun, &t.LastStatus, &t.LastError, &t.LastOutput,
		&t.CreatedAt, &t.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	t.NotifyMode = NotifyMode(notifyStr)
	if lastRun.Valid && !lastRun.Time.IsZero() {
		utc := lastRun.Time.UTC()
		t.LastRunAt = &utc
	}
	if filterJSON != "" {
		_ = json.Unmarshal([]byte(filterJSON), &t.Filter)
	}
	return &t, nil
}

func marshalFilter(filter map[string]string) (string, error) {
	if len(filter) == 0 {
		return "{}", nil
	}
	raw, err := json.Marshal(filter)
	if err != nil {
		return "", fmt.Errorf("marshal signal filter: %w", err)
	}
	return string(raw), nil
}

func nullableTime(t *time.Time) interface{} {
	if t == nil || t.IsZero() {
		return nil
	}
	return t.UTC()
}
