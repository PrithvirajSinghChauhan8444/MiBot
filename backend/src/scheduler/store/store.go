package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"assistant/src/scheduler/model"
	_ "modernc.org/sqlite"
)

const scheduledItemColumns = `
	id, name, description, kind, trigger_type, event_name, event_filter_json,
	status, schedule_expr, run_at, timezone,
	one_shot, snooze_minutes, speak_text, sound_enabled, speak_enabled,
	prompt, target_agent, allowed_capabilities_json, notify_mode, last_output_hash,
	smart_json, steps_json, preset_id, next_run_at, last_run_at, snoozed_until,
	deferred_count, run_count, last_status, last_error, last_output, created_at, updated_at
`

// SQLiteStore persists scheduled items and execution history in SQLite WAL mode.
type SQLiteStore struct {
	db     *sql.DB
	ownsDB bool
}

// NewSQLiteStore wraps an existing *sql.DB connection and initializes scheduler tables.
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
		return nil, fmt.Errorf("failed to open scheduler sqlite db: %w", err)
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
	store, err := NewSQLiteStore(db)
	if err != nil {
		_ = db.Close()
		return nil, err
	}
	store.ownsDB = true
	return store, nil
}

// Close closes the database handle only if opened exclusively by this store.
func (s *SQLiteStore) Close() error {
	if s.ownsDB && s.db != nil {
		return s.db.Close()
	}
	return nil
}

// InitSchema creates scheduler tables and indexes if absent.
func (s *SQLiteStore) InitSchema() error {
	ddl := `
	CREATE TABLE IF NOT EXISTS scheduled_items (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		description TEXT NOT NULL DEFAULT '',
		kind TEXT NOT NULL,
		trigger_type TEXT NOT NULL DEFAULT 'time',
		event_name TEXT NOT NULL DEFAULT '',
		event_filter_json TEXT NOT NULL DEFAULT '{}',
		status TEXT NOT NULL,
		schedule_expr TEXT NOT NULL DEFAULT '',
		run_at TIMESTAMP NULL,
		timezone TEXT NOT NULL DEFAULT 'UTC',
		one_shot BOOLEAN NOT NULL DEFAULT 0,
		snooze_minutes INTEGER NOT NULL DEFAULT 5,
		speak_text TEXT NOT NULL DEFAULT '',
		sound_enabled BOOLEAN NOT NULL DEFAULT 1,
		speak_enabled BOOLEAN NOT NULL DEFAULT 0,
		prompt TEXT NOT NULL DEFAULT '',
		target_agent TEXT NOT NULL DEFAULT '',
		allowed_capabilities_json TEXT NOT NULL DEFAULT '[]',
		notify_mode TEXT NOT NULL DEFAULT 'always',
		last_output_hash TEXT NOT NULL DEFAULT '',
		smart_json TEXT NOT NULL DEFAULT '',
		steps_json TEXT NOT NULL DEFAULT '[]',
		preset_id TEXT NOT NULL DEFAULT '',
		next_run_at TIMESTAMP NULL,
		last_run_at TIMESTAMP NULL,
		snoozed_until TIMESTAMP NULL,
		deferred_count INTEGER NOT NULL DEFAULT 0,
		run_count INTEGER NOT NULL DEFAULT 0,
		last_status TEXT NOT NULL DEFAULT '',
		last_error TEXT NOT NULL DEFAULT '',
		last_output TEXT NOT NULL DEFAULT '',
		created_at TIMESTAMP NOT NULL,
		updated_at TIMESTAMP NOT NULL
	);

	CREATE TABLE IF NOT EXISTS scheduler_run_history (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		item_id TEXT NOT NULL,
		item_name TEXT NOT NULL,
		kind TEXT NOT NULL,
		session_id TEXT NOT NULL DEFAULT '',
		status TEXT NOT NULL,
		notified BOOLEAN NOT NULL DEFAULT 0,
		output_summary TEXT NOT NULL DEFAULT '',
		error_message TEXT NOT NULL DEFAULT '',
		defer_reason TEXT NOT NULL DEFAULT '',
		duration_ms INTEGER NOT NULL DEFAULT 0,
		executed_at TIMESTAMP NOT NULL
	);

	CREATE INDEX IF NOT EXISTS idx_sched_status_next ON scheduled_items(status, next_run_at);
	CREATE INDEX IF NOT EXISTS idx_sched_created ON scheduled_items(created_at DESC);
	CREATE INDEX IF NOT EXISTS idx_sched_status_created ON scheduled_items(status, created_at DESC);
	CREATE INDEX IF NOT EXISTS idx_sched_history_item ON scheduler_run_history(item_id, id DESC);
	CREATE INDEX IF NOT EXISTS idx_sched_history_id ON scheduler_run_history(id DESC);
	`
	if _, err := s.db.Exec(ddl); err != nil {
		return fmt.Errorf("failed to initialize scheduler schema: %w", err)
	}
	if err := s.ensureEventColumns(); err != nil {
		return err
	}
	if _, err := s.db.Exec(`CREATE INDEX IF NOT EXISTS idx_sched_trigger_event ON scheduled_items(trigger_type, event_name, status);`); err != nil {
		return fmt.Errorf("failed to create scheduler event index: %w", err)
	}
	return nil
}

func (s *SQLiteStore) ensureEventColumns() error {
	existing := make(map[string]bool)
	rows, err := s.db.Query(`PRAGMA table_info(scheduled_items);`)
	if err != nil {
		return fmt.Errorf("failed to inspect scheduled_items schema: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, colType string
		var notNull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &colType, &notNull, &dflt, &pk); err != nil {
			return fmt.Errorf("failed to scan scheduled_items column: %w", err)
		}
		existing[name] = true
	}
	migrations := []struct {
		col string
		ddl string
	}{
		{"trigger_type", `ALTER TABLE scheduled_items ADD COLUMN trigger_type TEXT NOT NULL DEFAULT 'time';`},
		{"event_name", `ALTER TABLE scheduled_items ADD COLUMN event_name TEXT NOT NULL DEFAULT '';`},
		{"event_filter_json", `ALTER TABLE scheduled_items ADD COLUMN event_filter_json TEXT NOT NULL DEFAULT '{}';`},
	}
	for _, m := range migrations {
		if existing[m.col] {
			continue
		}
		if _, err := s.db.Exec(m.ddl); err != nil {
			return fmt.Errorf("failed to migrate column %s: %w", m.col, err)
		}
	}
	return nil
}

// CreateItem inserts a new scheduled item into SQLite.
func (s *SQLiteStore) CreateItem(ctx context.Context, item model.ScheduledItem) error {
	capsJSON, smartJSON, stepsJSON, filterJSON, err := marshalItemFields(item)
	if err != nil {
		return err
	}

	query := `
	INSERT INTO scheduled_items (
		` + scheduledItemColumns + `
	) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
	`
	_, err = s.db.ExecContext(ctx, query,
		item.ID, item.Name, item.Description, string(item.Kind),
		string(item.TriggerType), item.EventName, filterJSON, string(item.Status),
		item.ScheduleExpr, nullableTime(item.RunAt), item.Timezone,
		item.OneShot, item.SnoozeMinutes, item.SpeakText, item.SoundEnabled, item.SpeakEnabled,
		item.Prompt, item.TargetAgent, capsJSON, string(item.NotifyMode), item.LastOutputHash,
		smartJSON, stepsJSON, item.PresetID, nullableTime(item.NextRunAt), nullableTime(item.LastRunAt),
		nullableTime(item.SnoozedUntil), item.DeferredCount, item.RunCount, item.LastStatus,
		item.LastError, item.LastOutput, item.CreatedAt.UTC(), item.UpdatedAt.UTC(),
	)
	if err != nil {
		return fmt.Errorf("failed to create scheduled item %q: %w", item.ID, err)
	}
	return nil
}

// UpdateItem persists all mutable fields of a scheduled item.
func (s *SQLiteStore) UpdateItem(ctx context.Context, item model.ScheduledItem) error {
	capsJSON, smartJSON, stepsJSON, filterJSON, err := marshalItemFields(item)
	if err != nil {
		return err
	}

	query := `
	UPDATE scheduled_items SET
		name = ?, description = ?, kind = ?, trigger_type = ?, event_name = ?, event_filter_json = ?,
		status = ?, schedule_expr = ?,
		run_at = ?, timezone = ?, one_shot = ?, snooze_minutes = ?,
		speak_text = ?, sound_enabled = ?, speak_enabled = ?,
		prompt = ?, target_agent = ?, allowed_capabilities_json = ?,
		notify_mode = ?, last_output_hash = ?, smart_json = ?, steps_json = ?,
		preset_id = ?, next_run_at = ?, last_run_at = ?, snoozed_until = ?,
		deferred_count = ?, run_count = ?, last_status = ?, last_error = ?,
		last_output = ?, updated_at = ?
	WHERE id = ?;
	`
	res, err := s.db.ExecContext(ctx, query,
		item.Name, item.Description, string(item.Kind),
		string(item.TriggerType), item.EventName, filterJSON, string(item.Status), item.ScheduleExpr,
		nullableTime(item.RunAt), item.Timezone, item.OneShot, item.SnoozeMinutes,
		item.SpeakText, item.SoundEnabled, item.SpeakEnabled,
		item.Prompt, item.TargetAgent, capsJSON,
		string(item.NotifyMode), item.LastOutputHash, smartJSON, stepsJSON,
		item.PresetID, nullableTime(item.NextRunAt), nullableTime(item.LastRunAt), nullableTime(item.SnoozedUntil),
		item.DeferredCount, item.RunCount, item.LastStatus, item.LastError,
		item.LastOutput, item.UpdatedAt.UTC(), item.ID,
	)
	if err != nil {
		return fmt.Errorf("failed to update scheduled item %q: %w", item.ID, err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return model.ErrItemNotFound
	}
	return nil
}

// GetItem retrieves a single scheduled item by ID.
func (s *SQLiteStore) GetItem(ctx context.Context, id string) (*model.ScheduledItem, error) {
	query := `SELECT ` + scheduledItemColumns + ` FROM scheduled_items WHERE id = ?;`
	row := s.db.QueryRowContext(ctx, query, id)
	item, err := scanScheduledItem(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, model.ErrItemNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("failed to fetch scheduled item %q: %w", id, err)
	}
	return item, nil
}

// ListItems retrieves scheduled items filtered by kind, status, trigger type, and event name.
func (s *SQLiteStore) ListItems(ctx context.Context, filter model.ItemFilter) ([]model.ScheduledItem, error) {
	var clauses []string
	var args []interface{}
	if filter.Kind != "" {
		clauses = append(clauses, "kind = ?")
		args = append(args, string(filter.Kind))
	}
	if filter.Status != "" {
		clauses = append(clauses, "status = ?")
		args = append(args, string(filter.Status))
	}
	if filter.TriggerType != "" {
		clauses = append(clauses, "trigger_type = ?")
		args = append(args, string(filter.TriggerType))
	}
	if filter.EventName != "" {
		clauses = append(clauses, "event_name = ?")
		args = append(args, filter.EventName)
	}

	query := `SELECT ` + scheduledItemColumns + ` FROM scheduled_items`
	if len(clauses) > 0 {
		query += " WHERE " + strings.Join(clauses, " AND ")
	}
	query += " ORDER BY created_at DESC;"

	return s.queryItems(ctx, query, args...)
}

// ListEventItems returns active items registered for a given event name (or startup trigger).
func (s *SQLiteStore) ListEventItems(ctx context.Context, eventName string) ([]model.ScheduledItem, error) {
	cleanEvent := strings.TrimSpace(eventName)
	if cleanEvent == "" {
		return nil, nil
	}
	query := `
	SELECT ` + scheduledItemColumns + `
	FROM scheduled_items
	WHERE status = ?
	  AND (
		(trigger_type = ? AND event_name = ?)
		OR (trigger_type = ? AND ? = ?)
	  )
	ORDER BY created_at ASC;
	`
	return s.queryItems(ctx, query,
		string(model.StatusActive),
		string(model.TriggerEvent), cleanEvent,
		string(model.TriggerStartup), cleanEvent, model.EventStartup,
	)
}

// ListDueItems returns active or snoozed items whose next trigger time has elapsed by `now`.
func (s *SQLiteStore) ListDueItems(ctx context.Context, now time.Time) ([]model.ScheduledItem, error) {
	utcNow := now.UTC()
	query := `
	SELECT ` + scheduledItemColumns + `
	FROM scheduled_items
	WHERE (status = ? AND next_run_at IS NOT NULL AND next_run_at <= ?)
	   OR (status = ? AND snoozed_until IS NOT NULL AND snoozed_until <= ?)
	ORDER BY COALESCE(snoozed_until, next_run_at) ASC;
	`
	return s.queryItems(ctx, query, string(model.StatusActive), utcNow, string(model.StatusSnoozed), utcNow)
}

// DeleteItem removes a scheduled item by ID.
func (s *SQLiteStore) DeleteItem(ctx context.Context, id string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM scheduled_items WHERE id = ?;`, id)
	if err != nil {
		return fmt.Errorf("failed to delete scheduled item %q: %w", id, err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return model.ErrItemNotFound
	}
	return nil
}
