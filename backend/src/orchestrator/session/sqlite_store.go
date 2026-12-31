package session

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"assistant/src/gateway"
	"assistant/src/telemetry"

	"github.com/google/uuid"
	_ "modernc.org/sqlite"
)

var (
	// ErrCheckpointNotFound is returned when an HITL approval request does not exist.
	ErrCheckpointNotFound = errors.New("checkpoint not found")
	// ErrEmptySessionID is returned when an invalid empty session identifier is provided.
	ErrEmptySessionID = errors.New("session id cannot be empty")
	// ErrSessionNotFound is returned when a requested session does not exist.
	ErrSessionNotFound = errors.New("session not found")
	// ErrInvalidSessionTitle is returned when an invalid or empty session title is supplied.
	ErrInvalidSessionTitle = errors.New("session title cannot be empty")
)

// SQLiteStore implements the Store interface backed by a local SQLite file.
type SQLiteStore struct {
	db         *sql.DB
	operations *telemetry.OperationMetrics
}

// SetOperationMetrics attaches live per-operation metrics recording for DB reads/updates.
func (s *SQLiteStore) SetOperationMetrics(operations *telemetry.OperationMetrics) {
	if s == nil {
		return
	}
	s.operations = operations
}

func (s *SQLiteStore) beginDBOperation(
	ctx context.Context,
	categories []string,
	name, operation string,
) func(error) {
	if s == nil || s.operations == nil {
		return func(error) {}
	}
	started := time.Now()
	traceID, turnID := "", ""
	if trace := telemetry.TurnTraceFromContext(ctx); trace != nil {
		traceID = trace.TraceID()
		turnID = trace.TurnID()
	}
	return func(err error) {
		status := telemetry.OperationStatusOK
		if err != nil {
			status = telemetry.OperationStatusError
		}
		s.operations.Record(telemetry.OperationEvent{
			Categories: categories,
			Name:       name,
			Operation:  operation,
			Status:     status,
			DurationMs: time.Since(started).Milliseconds(),
			TraceID:    traceID,
			TurnID:     turnID,
		})
	}
}

// NewSQLiteStore opens the SQLite database at dbPath and runs migrations.
func NewSQLiteStore(dbPath string) (*SQLiteStore, error) {
	if dbPath == "" {
		return nil, errors.New("dbPath cannot be empty")
	}

	dir := filepath.Dir(dbPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return nil, fmt.Errorf("failed to create db directory %q: %w", dir, err)
	}

	db, err := sql.Open("sqlite", dbPath)
	if err != nil {
		return nil, fmt.Errorf("failed to open sqlite database: %w", err)
	}

	// Configure connection pool for SQLite concurrency
	db.SetMaxOpenConns(1) // Avoid database locked errors with SQLite
	db.SetMaxIdleConns(1)

	store := &SQLiteStore{db: db}
	if err := store.initializePragmasAndSchema(); err != nil {
		_ = db.Close()
		return nil, err
	}

	return store, nil
}

func (s *SQLiteStore) initializePragmasAndSchema() error {
	pragmas := []string{
		"PRAGMA journal_mode = WAL;",
		"PRAGMA synchronous = NORMAL;",
		"PRAGMA foreign_keys = ON;",
		"PRAGMA busy_timeout = 5000;",
	}
	for _, pragma := range pragmas {
		if _, err := s.db.Exec(pragma); err != nil {
			return fmt.Errorf("failed to execute %q: %w", pragma, err)
		}
	}

	schema := `
	CREATE TABLE IF NOT EXISTS sessions (
		session_id TEXT PRIMARY KEY,
		user_id TEXT NOT NULL,
		channel TEXT NOT NULL,
		title TEXT NOT NULL DEFAULT '',
		status TEXT NOT NULL DEFAULT 'active',
		active_agent TEXT NOT NULL DEFAULT '',
		summary TEXT NOT NULL DEFAULT '',
		summary_up_to_id INTEGER NOT NULL DEFAULT 0,
		last_turn_id TEXT NOT NULL DEFAULT '',
		working_state_json TEXT NOT NULL DEFAULT '',
		message_count INTEGER NOT NULL DEFAULT 0,
		created_at TIMESTAMP NOT NULL,
		updated_at TIMESTAMP NOT NULL
	);

	CREATE TABLE IF NOT EXISTS messages (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		session_id TEXT NOT NULL REFERENCES sessions(session_id),
		turn_id TEXT NOT NULL,
		role TEXT NOT NULL,
		agent_name TEXT NOT NULL,
		content TEXT NOT NULL,
		tool_calls_json TEXT,
		attachments_json TEXT,
		created_at TIMESTAMP NOT NULL
	);

	CREATE TABLE IF NOT EXISTS checkpoints (
		request_id TEXT PRIMARY KEY,
		session_id TEXT NOT NULL REFERENCES sessions(session_id),
		status TEXT NOT NULL,
		trigger_type TEXT NOT NULL,
		target_agent TEXT NOT NULL,
		pending_tool_name TEXT NOT NULL,
		pending_tool_args TEXT NOT NULL,
		turn_state_json TEXT NOT NULL,
		created_at TIMESTAMP NOT NULL,
		updated_at TIMESTAMP NOT NULL
	);

	CREATE TABLE IF NOT EXISTS tool_audit_log (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		session_id TEXT NOT NULL REFERENCES sessions(session_id),
		turn_id TEXT NOT NULL,
		tool_name TEXT NOT NULL,
		risk_level TEXT NOT NULL,
		status TEXT NOT NULL,
		duration_ms INTEGER NOT NULL,
		created_at TIMESTAMP NOT NULL
	);

	CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id, id ASC);
	CREATE INDEX IF NOT EXISTS idx_checkpoints_session ON checkpoints(session_id, status);
	CREATE INDEX IF NOT EXISTS idx_tool_audit_session ON tool_audit_log(session_id);
	`

	if _, err := s.db.Exec(schema); err != nil {
		return fmt.Errorf("failed to initialize sqlite schema: %w", err)
	}

	if err := s.ensureSessionColumns(); err != nil {
		return err
	}
	if err := s.ensureMessageColumns(); err != nil {
		return err
	}

	indexes := []string{
		`CREATE INDEX IF NOT EXISTS idx_sessions_user_updated ON sessions(user_id, channel, status, updated_at DESC);`,
		`CREATE INDEX IF NOT EXISTS idx_sessions_user_updated_id ON sessions(user_id, updated_at DESC, session_id DESC);`,
		`CREATE INDEX IF NOT EXISTS idx_sessions_updated ON sessions(updated_at DESC, session_id DESC);`,
		`CREATE INDEX IF NOT EXISTS idx_sessions_status_updated ON sessions(status, updated_at DESC, session_id DESC);`,
		`CREATE INDEX IF NOT EXISTS idx_checkpoints_status_session ON checkpoints(status, session_id);`,
		`CREATE INDEX IF NOT EXISTS idx_checkpoints_session_status_created ON checkpoints(session_id, status, created_at ASC);`,
	}
	for _, stmt := range indexes {
		if _, err := s.db.Exec(stmt); err != nil {
			return fmt.Errorf("failed to create sessions index: %w", err)
		}
	}
	if err := s.initializeSessionSearch(); err != nil {
		return err
	}
	return nil
}

// initializeSessionSearch maintains the FTS5 title/summary index used for session search.
func (s *SQLiteStore) initializeSessionSearch() error {
	ddl := `
	CREATE VIRTUAL TABLE IF NOT EXISTS sessions_fts USING fts5(
		session_id UNINDEXED,
		title,
		summary
	);

	CREATE TRIGGER IF NOT EXISTS sessions_fts_ai AFTER INSERT ON sessions BEGIN
		INSERT INTO sessions_fts(rowid, session_id, title, summary)
		VALUES (new.rowid, new.session_id, new.title, new.summary);
	END;

	CREATE TRIGGER IF NOT EXISTS sessions_fts_ad AFTER DELETE ON sessions BEGIN
		DELETE FROM sessions_fts WHERE rowid = old.rowid;
	END;

	CREATE TRIGGER IF NOT EXISTS sessions_fts_au AFTER UPDATE OF session_id, title, summary ON sessions BEGIN
		DELETE FROM sessions_fts WHERE rowid = old.rowid;
		INSERT INTO sessions_fts(rowid, session_id, title, summary)
		VALUES (new.rowid, new.session_id, new.title, new.summary);
	END;
	`
	if _, err := s.db.Exec(ddl); err != nil {
		return fmt.Errorf("failed to initialize session search index: %w", err)
	}
	if _, err := s.db.Exec(`
		INSERT INTO sessions_fts(rowid, session_id, title, summary)
		SELECT s.rowid, s.session_id, s.title, s.summary
		FROM sessions s
		WHERE NOT EXISTS (SELECT 1 FROM sessions_fts f WHERE f.rowid = s.rowid);
	`); err != nil {
		return fmt.Errorf("failed to backfill session search index: %w", err)
	}
	return nil
}

func (s *SQLiteStore) ensureSessionColumns() error {
	existing, err := s.getTableColumns("sessions")
	if err != nil {
		return err
	}

	requiredColumns := []struct {
		name string
		ddl  string
	}{
		{"title", "ALTER TABLE sessions ADD COLUMN title TEXT NOT NULL DEFAULT ''"},
		{"status", "ALTER TABLE sessions ADD COLUMN status TEXT NOT NULL DEFAULT 'active'"},
		{"active_agent", "ALTER TABLE sessions ADD COLUMN active_agent TEXT NOT NULL DEFAULT ''"},
		{"summary", "ALTER TABLE sessions ADD COLUMN summary TEXT NOT NULL DEFAULT ''"},
		{"summary_up_to_id", "ALTER TABLE sessions ADD COLUMN summary_up_to_id INTEGER NOT NULL DEFAULT 0"},
		{"last_turn_id", "ALTER TABLE sessions ADD COLUMN last_turn_id TEXT NOT NULL DEFAULT ''"},
		{"working_state_json", "ALTER TABLE sessions ADD COLUMN working_state_json TEXT NOT NULL DEFAULT ''"},
		{"message_count", "ALTER TABLE sessions ADD COLUMN message_count INTEGER NOT NULL DEFAULT 0"},
	}

	addedMsgCount := false
	for _, col := range requiredColumns {
		if existing[col.name] {
			continue
		}
		if _, err := s.db.Exec(col.ddl); err != nil {
			return fmt.Errorf("failed to migrate sessions.%s: %w", col.name, err)
		}
		if col.name == "message_count" {
			addedMsgCount = true
		}
	}

	if addedMsgCount {
		_, err := s.db.Exec(`
			UPDATE sessions
			SET message_count = (
				SELECT COUNT(*) FROM messages WHERE messages.session_id = sessions.session_id
			)
		`)
		if err != nil {
			return fmt.Errorf("failed to backfill sessions.message_count: %w", err)
		}
	}
	return nil
}

func (s *SQLiteStore) ensureMessageColumns() error {
	existing, err := s.getTableColumns("messages")
	if err != nil {
		return err
	}
	if !existing["attachments_json"] {
		if _, err := s.db.Exec("ALTER TABLE messages ADD COLUMN attachments_json TEXT NOT NULL DEFAULT ''"); err != nil {
			return fmt.Errorf("failed to migrate messages.attachments_json: %w", err)
		}
	}
	return nil
}

func (s *SQLiteStore) getTableColumns(table string) (map[string]bool, error) {
	rows, err := s.db.Query(fmt.Sprintf("PRAGMA table_info(%s);", table))
	if err != nil {
		return nil, fmt.Errorf("failed to inspect %s columns: %w", table, err)
	}
	defer rows.Close()

	cols := make(map[string]bool)
	for rows.Next() {
		var cid int
		var name, colType string
		var notNull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &colType, &notNull, &dflt, &pk); err != nil {
			return nil, fmt.Errorf("failed to scan %s pragma info: %w", table, err)
		}
		cols[name] = true
	}
	return cols, rows.Err()
}

// GetOrCreateSession retrieves an existing session or creates a new one if missing.
func (s *SQLiteStore) GetOrCreateSession(ctx context.Context, sessionID, userID string, channel gateway.ClientType) (result *Session, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"write", "db_update"}, "sqlite:sessions", "upsert")
	defer func() { finish(retErr) }()
	if sessionID == "" {
		sessionID = fmt.Sprintf("sess_%s", uuid.New().String()[:8])
	}
	if userID == "" {
		userID = "local:user"
	}
	if channel == "" {
		channel = gateway.ClientTypeCLI
	}

	now := time.Now().UTC()

	query := `
	INSERT INTO sessions (
		session_id, user_id, channel, title, status, active_agent,
		summary, summary_up_to_id, last_turn_id, working_state_json, message_count,
		created_at, updated_at
	)
	VALUES (?, ?, ?, '', 'active', '', '', 0, '', '', 0, ?, ?)
	ON CONFLICT(session_id) DO UPDATE SET updated_at = excluded.updated_at
	RETURNING ` + sessionSelectColumns + `;
	`

	row := s.db.QueryRowContext(ctx, query, sessionID, userID, string(channel), now, now)
	sess, err := scanSession(row)
	if err != nil {
		return nil, fmt.Errorf("failed to get or create session %q: %w", sessionID, err)
	}
	return sess, nil
}

// AppendMessage records a single chat message into SQLite and updates session activity metadata.
func (s *SQLiteStore) AppendMessage(ctx context.Context, msg ChatMessage) (retErr error) {
	finish := s.beginDBOperation(ctx, []string{"write", "db_update"}, "sqlite:messages", "insert")
	defer func() { finish(retErr) }()
	if msg.SessionID == "" {
		return ErrEmptySessionID
	}
	if msg.CreatedAt.IsZero() {
		msg.CreatedAt = time.Now().UTC()
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("failed to begin append message tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	insertQuery := `
	INSERT INTO messages (session_id, turn_id, role, agent_name, content, tool_calls_json, attachments_json, created_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?);
	`
	if _, err := tx.ExecContext(ctx, insertQuery,
		msg.SessionID,
		msg.TurnID,
		msg.Role,
		msg.AgentName,
		msg.Content,
		msg.ToolCallsJSON,
		msg.AttachmentsJSON,
		msg.CreatedAt,
	); err != nil {
		return fmt.Errorf("failed to append message to session %q: %w", msg.SessionID, err)
	}

	updateQuery := `
	UPDATE sessions
	SET message_count = message_count + 1,
	    updated_at = ?
	WHERE session_id = ?;
	`
	if _, err := tx.ExecContext(ctx, updateQuery, time.Now().UTC(), msg.SessionID); err != nil {
		return fmt.Errorf("failed to update session count for %q: %w", msg.SessionID, err)
	}

	return tx.Commit()
}

// GetSessionHistory retrieves recent conversation messages up to the requested limit in chronological order.
func (s *SQLiteStore) GetSessionHistory(ctx context.Context, sessionID string, limit int) (result []ChatMessage, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"read"}, "sqlite:messages", "select")
	defer func() { finish(retErr) }()
	if sessionID == "" {
		return nil, ErrEmptySessionID
	}
	if limit <= 0 {
		limit = 50
	}

	query := `
	SELECT id, session_id, turn_id, role, agent_name, content, tool_calls_json, attachments_json, created_at
	FROM (
		SELECT id, session_id, turn_id, role, agent_name, content, COALESCE(tool_calls_json, '') AS tool_calls_json, COALESCE(attachments_json, '') AS attachments_json, created_at
		FROM messages
		WHERE session_id = ?
		ORDER BY id DESC
		LIMIT ?
	) sub
	ORDER BY id ASC;
	`

	rows, err := s.db.QueryContext(ctx, query, sessionID, limit)
	if err != nil {
		return nil, fmt.Errorf("failed to query messages for session %q: %w", sessionID, err)
	}
	defer rows.Close()

	var history []ChatMessage
	for rows.Next() {
		var m ChatMessage
		if err := rows.Scan(
			&m.ID,
			&m.SessionID,
			&m.TurnID,
			&m.Role,
			&m.AgentName,
			&m.Content,
			&m.ToolCallsJSON,
			&m.AttachmentsJSON,
			&m.CreatedAt,
		); err != nil {
			return nil, fmt.Errorf("failed to scan chat message: %w", err)
		}
		history = append(history, m)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("rows iteration error for session %q: %w", sessionID, err)
	}

	return history, nil
}

// GetLatestSessionForUser retrieves the most recently updated non-archived session for a given user and channel.
func (s *SQLiteStore) GetLatestSessionForUser(ctx context.Context, userID string, channel gateway.ClientType) (result *Session, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"read"}, "sqlite:sessions", "select_latest")
	defer func() { finish(retErr) }()
	if userID == "" {
		return nil, fmt.Errorf("user ID cannot be empty")
	}

	query := `
	SELECT ` + sessionSelectColumns + `
	FROM sessions
	WHERE user_id = ? AND channel = ? AND status != ?
	ORDER BY updated_at DESC
	LIMIT 1;
	`

	row := s.db.QueryRowContext(ctx, query, userID, string(channel), string(SessionStatusArchived))
	sess, err := scanSession(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("failed to get latest session for user %q: %w", userID, err)
	}
	return sess, nil
}

// SaveCheckpoint saves or updates a paused HITL checkpoint.
func (s *SQLiteStore) SaveCheckpoint(ctx context.Context, cp Checkpoint) (retErr error) {
	finish := s.beginDBOperation(ctx, []string{"write", "db_update"}, "sqlite:checkpoints", "upsert")
	defer func() { finish(retErr) }()
	now := time.Now().UTC()
	if cp.CreatedAt.IsZero() {
		cp.CreatedAt = now
	}
	cp.UpdatedAt = now

	query := `
	INSERT INTO checkpoints (
		request_id, session_id, status, trigger_type, target_agent,
		pending_tool_name, pending_tool_args, turn_state_json, created_at, updated_at
	) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	ON CONFLICT(request_id) DO UPDATE SET
		status = excluded.status,
		pending_tool_args = excluded.pending_tool_args,
		turn_state_json = excluded.turn_state_json,
		updated_at = excluded.updated_at;
	`

	_, err := s.db.ExecContext(ctx, query,
		cp.RequestID,
		cp.SessionID,
		string(cp.Status),
		string(cp.TriggerType),
		cp.TargetAgent,
		cp.PendingToolName,
		cp.PendingToolArgs,
		cp.TurnStateJSON,
		cp.CreatedAt,
		cp.UpdatedAt,
	)
	if err != nil {
		return fmt.Errorf("failed to save checkpoint %q: %w", cp.RequestID, err)
	}
	return nil
}

// GetCheckpoint retrieves an HITL checkpoint by requestID.
func (s *SQLiteStore) GetCheckpoint(ctx context.Context, requestID string) (result *Checkpoint, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"read"}, "sqlite:checkpoints", "select")
	defer func() { finish(retErr) }()
	query := `
	SELECT request_id, session_id, status, trigger_type, target_agent,
	       pending_tool_name, pending_tool_args, turn_state_json, created_at, updated_at
	FROM checkpoints
	WHERE request_id = ?
	LIMIT 1;
	`

	var cp Checkpoint
	var statusStr, triggerStr string
	err := s.db.QueryRowContext(ctx, query, requestID).Scan(
		&cp.RequestID,
		&cp.SessionID,
		&statusStr,
		&triggerStr,
		&cp.TargetAgent,
		&cp.PendingToolName,
		&cp.PendingToolArgs,
		&cp.TurnStateJSON,
		&cp.CreatedAt,
		&cp.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrCheckpointNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("failed to read checkpoint %q: %w", requestID, err)
	}

	cp.Status = CheckpointStatus(statusStr)
	cp.TriggerType = gateway.TriggerType(triggerStr)
	return &cp, nil
}

// UpdateCheckpointStatus transitions the checkpoint status.
func (s *SQLiteStore) UpdateCheckpointStatus(ctx context.Context, requestID string, status CheckpointStatus) (retErr error) {
	finish := s.beginDBOperation(ctx, []string{"write", "db_update"}, "sqlite:checkpoints", "update_status")
	defer func() { finish(retErr) }()
	query := `
	UPDATE checkpoints
	SET status = ?, updated_at = ?
	WHERE request_id = ?;
	`
	result, err := s.db.ExecContext(ctx, query, string(status), time.Now().UTC(), requestID)
	if err != nil {
		return fmt.Errorf("failed to update checkpoint status %q: %w", requestID, err)
	}

	rowsAffected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if rowsAffected == 0 {
		return ErrCheckpointNotFound
	}
	return nil
}

// RecordToolAudit appends an audit trail entry for tool executions.
func (s *SQLiteStore) RecordToolAudit(ctx context.Context, entry ToolAuditEntry) (retErr error) {
	finish := s.beginDBOperation(ctx, []string{"write", "db_update"}, "sqlite:tool_audit_log", "insert")
	defer func() { finish(retErr) }()
	if entry.CreatedAt.IsZero() {
		entry.CreatedAt = time.Now().UTC()
	}

	query := `
	INSERT INTO tool_audit_log (session_id, turn_id, tool_name, risk_level, status, duration_ms, created_at)
	VALUES (?, ?, ?, ?, ?, ?, ?);
	`
	_, err := s.db.ExecContext(ctx, query,
		entry.SessionID,
		entry.TurnID,
		entry.ToolName,
		entry.RiskLevel,
		entry.Status,
		entry.DurationMs,
		entry.CreatedAt,
	)
	if err != nil {
		return fmt.Errorf("failed to log tool audit: %w", err)
	}
	return nil
}

// DB returns the underlying SQLite database handle for shared persistence.
func (s *SQLiteStore) DB() *sql.DB {
	return s.db
}

// Close gracefully closes the SQLite database connection.
func (s *SQLiteStore) Close() error {
	if s.db != nil {
		return s.db.Close()
	}
	return nil
}
