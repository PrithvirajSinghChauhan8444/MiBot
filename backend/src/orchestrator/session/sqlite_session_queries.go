package session

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"assistant/src/gateway"

	"github.com/google/uuid"
)

const sessionSelectColumns = `
	session_id, user_id, channel, title, status, active_agent,
	summary, summary_up_to_id, last_turn_id, working_state_json, message_count,
	created_at, updated_at`

const (
	maxSessionTitleResults       = 500
	maxPendingCheckpointsPerSess = 200
)

type rowScanner interface {
	Scan(dest ...any) error
}

func scanSession(row rowScanner) (*Session, error) {
	var sess Session
	var chStr, statusStr string
	err := row.Scan(
		&sess.SessionID,
		&sess.UserID,
		&chStr,
		&sess.Title,
		&statusStr,
		&sess.ActiveAgent,
		&sess.Summary,
		&sess.SummaryUpToID,
		&sess.LastTurnID,
		&sess.WorkingStateJSON,
		&sess.MessageCount,
		&sess.CreatedAt,
		&sess.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}
	sess.Channel = gateway.ClientType(chStr)
	if statusStr == "" {
		sess.Status = SessionStatusActive
	} else {
		sess.Status = SessionStatus(statusStr)
	}
	return &sess, nil
}

// GetSession retrieves a session by ID, returning ErrSessionNotFound when absent.
func (s *SQLiteStore) GetSession(ctx context.Context, sessionID string) (result *Session, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"read"}, "sqlite:sessions", "select")
	defer func() { finish(retErr) }()
	if strings.TrimSpace(sessionID) == "" {
		return nil, ErrEmptySessionID
	}

	query := `SELECT ` + sessionSelectColumns + ` FROM sessions WHERE session_id = ? LIMIT 1;`
	sess, err := scanSession(s.db.QueryRowContext(ctx, query, sessionID))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrSessionNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("failed to get session %q: %w", sessionID, err)
	}
	return sess, nil
}

// ListSessions returns sessions matching the provided filter ordered by updated_at descending.
func (s *SQLiteStore) ListSessions(ctx context.Context, filter SessionFilter) (result []Session, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"read"}, "sqlite:sessions", "list")
	defer func() { finish(retErr) }()
	where, args := buildSessionFilterClause(filter)
	limit := filter.Limit
	if limit <= 0 {
		limit = 50
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	if !filter.CursorUpdatedAt.IsZero() {
		where += " AND (updated_at, session_id) < (?, ?)"
		args = append(args, filter.CursorUpdatedAt.UTC(), filter.CursorSessionID)
	}
	query := `SELECT ` + sessionSelectColumns + ` FROM sessions` + where + ` ORDER BY updated_at DESC, session_id DESC LIMIT ? OFFSET ?;`
	args = append(args, limit, offset)

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("failed to list sessions: %w", err)
	}
	defer rows.Close()

	var sessions []Session
	for rows.Next() {
		sess, err := scanSession(rows)
		if err != nil {
			return nil, fmt.Errorf("failed to scan session row: %w", err)
		}
		sessions = append(sessions, *sess)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("sessions rows iteration error: %w", err)
	}
	return sessions, nil
}

func buildSessionFilterClause(filter SessionFilter) (string, []any) {
	var clauses []string
	var args []any

	if filter.UserID != "" {
		clauses = append(clauses, "user_id = ?")
		args = append(args, filter.UserID)
	}
	if filter.Channel != "" {
		clauses = append(clauses, "channel = ?")
		args = append(args, string(filter.Channel))
	}
	if filter.Status != "" {
		clauses = append(clauses, "status = ?")
		args = append(args, string(filter.Status))
	} else if !filter.IncludeArchived {
		clauses = append(clauses, "status != ?")
		args = append(args, string(SessionStatusArchived))
	}
	if filter.NeedsApproval {
		clauses = append(clauses, "EXISTS (SELECT 1 FROM checkpoints c WHERE c.session_id = sessions.session_id AND c.status = ?)")
		args = append(args, string(CheckpointPendingApproval))
	}
	if q := strings.TrimSpace(filter.Query); q != "" {
		clauses = append(clauses, "sessions.rowid IN (SELECT rowid FROM sessions_fts WHERE sessions_fts MATCH ?)")
		args = append(args, buildSessionSearchMatch(q))
	}

	if len(clauses) == 0 {
		return "", args
	}
	return " WHERE " + strings.Join(clauses, " AND "), args
}

func buildSessionSearchMatch(query string) string {
	tokens := strings.Fields(query)
	if len(tokens) == 0 {
		return ""
	}
	parts := make([]string, 0, len(tokens))
	for _, token := range tokens {
		escaped := strings.ReplaceAll(token, `"`, `""`)
		parts = append(parts, `"`+escaped+`"*`)
	}
	return strings.Join(parts, " ")
}

// ListSessionTitles returns up to maxSessionTitleResults non-empty session titles except excludeSessionID.
func (s *SQLiteStore) ListSessionTitles(ctx context.Context, excludeSessionID string) (result []string, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"read"}, "sqlite:sessions", "list_titles")
	defer func() { finish(retErr) }()
	rows, err := s.db.QueryContext(ctx, `
	SELECT title FROM sessions
	WHERE session_id != ? AND TRIM(title) != ''
	ORDER BY updated_at DESC, session_id DESC
	LIMIT ?;`, excludeSessionID, maxSessionTitleResults)
	if err != nil {
		return nil, fmt.Errorf("failed to list session titles: %w", err)
	}
	defer rows.Close()

	var titles []string
	for rows.Next() {
		var title string
		if err := rows.Scan(&title); err != nil {
			return nil, fmt.Errorf("failed to scan session title: %w", err)
		}
		titles = append(titles, title)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("session title rows iteration error: %w", err)
	}
	return titles, nil
}

// UpdateSession applies partial updates to an existing session and returns the updated record.
func (s *SQLiteStore) UpdateSession(ctx context.Context, sessionID string, patch SessionPatch) (result *Session, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"write", "db_update"}, "sqlite:sessions", "update")
	defer func() { finish(retErr) }()
	if strings.TrimSpace(sessionID) == "" {
		return nil, ErrEmptySessionID
	}

	sets, args := buildSessionUpdateClauses(patch)
	sets = append(sets, "updated_at = ?")
	args = append(args, time.Now().UTC(), sessionID)

	query := fmt.Sprintf(`UPDATE sessions SET %s WHERE session_id = ? RETURNING %s;`, strings.Join(sets, ", "), sessionSelectColumns)
	sess, err := scanSession(s.db.QueryRowContext(ctx, query, args...))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrSessionNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("failed to update session %q: %w", sessionID, err)
	}
	return sess, nil
}

func buildSessionUpdateClauses(patch SessionPatch) ([]string, []any) {
	var sets []string
	var args []any

	if patch.Title != nil {
		sets = append(sets, "title = ?")
		args = append(args, *patch.Title)
	}
	if patch.Status != nil {
		sets = append(sets, "status = ?")
		args = append(args, string(*patch.Status))
	}
	if patch.ActiveAgent != nil {
		sets = append(sets, "active_agent = ?")
		args = append(args, *patch.ActiveAgent)
	}
	if patch.Summary != nil {
		sets = append(sets, "summary = ?")
		args = append(args, *patch.Summary)
	}
	if patch.SummaryUpToID != nil {
		sets = append(sets, "summary_up_to_id = ?")
		args = append(args, *patch.SummaryUpToID)
	}
	if patch.LastTurnID != nil {
		sets = append(sets, "last_turn_id = ?")
		args = append(args, *patch.LastTurnID)
	}
	if patch.WorkingStateJSON != nil {
		sets = append(sets, "working_state_json = ?")
		args = append(args, *patch.WorkingStateJSON)
	}
	return sets, args
}

// DeleteSession permanently deletes a session and all dependent messages, checkpoints, and audits.
func (s *SQLiteStore) DeleteSession(ctx context.Context, sessionID string) (retErr error) {
	finish := s.beginDBOperation(ctx, []string{"write", "db_update"}, "sqlite:sessions", "delete")
	defer func() { finish(retErr) }()
	if strings.TrimSpace(sessionID) == "" {
		return ErrEmptySessionID
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("failed to begin delete session tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	for _, stmt := range []string{
		`DELETE FROM tool_audit_log WHERE session_id = ?;`,
		`DELETE FROM checkpoints WHERE session_id = ?;`,
		`DELETE FROM messages WHERE session_id = ?;`,
	} {
		if _, err := tx.ExecContext(ctx, stmt, sessionID); err != nil {
			return fmt.Errorf("failed to delete dependent rows for session %q: %w", sessionID, err)
		}
	}

	res, err := tx.ExecContext(ctx, `DELETE FROM sessions WHERE session_id = ?;`, sessionID)
	if err != nil {
		return fmt.Errorf("failed to delete session %q: %w", sessionID, err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrSessionNotFound
	}
	return tx.Commit()
}

// GetSessionHistoryAfter retrieves chronological messages with ID strictly greater than afterMessageID.
func (s *SQLiteStore) GetSessionHistoryAfter(ctx context.Context, sessionID string, afterMessageID int64, limit int) (result []ChatMessage, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"read"}, "sqlite:messages", "select_after")
	defer func() { finish(retErr) }()
	if sessionID == "" {
		return nil, ErrEmptySessionID
	}
	if limit <= 0 {
		limit = 200
	}

	query := `
	SELECT id, session_id, turn_id, role, agent_name, content, COALESCE(tool_calls_json, '') AS tool_calls_json, COALESCE(attachments_json, '') AS attachments_json, created_at
	FROM messages
	WHERE session_id = ? AND id > ?
	ORDER BY id ASC
	LIMIT ?;
	`

	rows, err := s.db.QueryContext(ctx, query, sessionID, afterMessageID, limit)
	if err != nil {
		return nil, fmt.Errorf("failed to query messages after id %d for session %q: %w", afterMessageID, sessionID, err)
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

// GetPendingCheckpointsBySession returns all pending HITL checkpoints for a session chronologically.
func (s *SQLiteStore) GetPendingCheckpointsBySession(ctx context.Context, sessionID string) (result []Checkpoint, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"read"}, "sqlite:checkpoints", "list_pending")
	defer func() { finish(retErr) }()
	if strings.TrimSpace(sessionID) == "" {
		return nil, ErrEmptySessionID
	}

	query := `
	SELECT request_id, session_id, status, trigger_type, target_agent,
	       pending_tool_name, pending_tool_args, turn_state_json, created_at, updated_at
	FROM checkpoints
	WHERE session_id = ? AND status = ?
	ORDER BY created_at ASC
	LIMIT ?;
	`

	rows, err := s.db.QueryContext(ctx, query, sessionID, string(CheckpointPendingApproval), maxPendingCheckpointsPerSess)
	if err != nil {
		return nil, fmt.Errorf("failed to query pending checkpoints for session %q: %w", sessionID, err)
	}
	defer rows.Close()

	var cps []Checkpoint
	for rows.Next() {
		var cp Checkpoint
		var statusStr, triggerStr string
		if err := rows.Scan(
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
		); err != nil {
			return nil, fmt.Errorf("failed to scan checkpoint: %w", err)
		}
		cp.Status = CheckpointStatus(statusStr)
		cp.TriggerType = gateway.TriggerType(triggerStr)
		cps = append(cps, cp)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("checkpoint rows iteration error: %w", err)
	}
	return cps, nil
}

// ForkSession clones an existing session's context and messages up to upToMessageID (or all if <= 0).
func (s *SQLiteStore) ForkSession(
	ctx context.Context,
	sourceSessionID, newSessionID, userID string,
	channel gateway.ClientType,
	upToMessageID int64,
) (result *Session, retErr error) {
	finish := s.beginDBOperation(ctx, []string{"write", "db_update"}, "sqlite:sessions", "fork")
	defer func() { finish(retErr) }()
	if strings.TrimSpace(sourceSessionID) == "" {
		return nil, ErrEmptySessionID
	}
	if strings.TrimSpace(newSessionID) == "" {
		newSessionID = fmt.Sprintf("sess_%s", uuid.New().String()[:8])
	}

	src, err := s.GetSession(ctx, sourceSessionID)
	if err != nil {
		return nil, err
	}

	if userID == "" {
		userID = src.UserID
	}
	if channel == "" {
		channel = src.Channel
	}

	title := src.Title
	if title != "" {
		title = title + " (Fork)"
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, fmt.Errorf("failed to begin fork session tx: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	now := time.Now().UTC()
	msgCount, summaryCount, err := countForkMessages(ctx, tx, sourceSessionID, upToMessageID, src.SummaryUpToID)
	if err != nil {
		return nil, err
	}

	forkSummary := src.Summary
	if upToMessageID > 0 && src.SummaryUpToID > 0 && upToMessageID < src.SummaryUpToID {
		forkSummary = ""
	}

	insertSess := `
	INSERT INTO sessions (
		session_id, user_id, channel, title, status, active_agent,
		summary, summary_up_to_id, last_turn_id, working_state_json, message_count,
		created_at, updated_at
	)
	VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
	`
	if _, err := tx.ExecContext(ctx, insertSess,
		newSessionID, userID, string(channel), title, string(SessionStatusActive), src.ActiveAgent,
		forkSummary, 0, src.LastTurnID, src.WorkingStateJSON, msgCount, now, now,
	); err != nil {
		return nil, fmt.Errorf("failed to insert forked session %q: %w", newSessionID, err)
	}

	forkSummaryUpToID, err := copyMessagesToSession(
		ctx, tx, sourceSessionID, newSessionID, upToMessageID, src.SummaryUpToID, msgCount, summaryCount,
	)
	if err != nil {
		return nil, err
	}
	if forkSummary != "" && forkSummaryUpToID > 0 {
		if _, err := tx.ExecContext(ctx, `UPDATE sessions SET summary_up_to_id = ? WHERE session_id = ?;`, forkSummaryUpToID, newSessionID); err != nil {
			return nil, fmt.Errorf("failed to set fork summary pointer: %w", err)
		}
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("failed to commit fork session %q: %w", newSessionID, err)
	}
	return s.GetSession(ctx, newSessionID)
}

func countForkMessages(
	ctx context.Context,
	tx *sql.Tx,
	sourceSessionID string,
	upToMessageID, srcSummaryUpToID int64,
) (int, int, error) {
	query := `SELECT COUNT(*), COALESCE(SUM(CASE WHEN id <= ? THEN 1 ELSE 0 END), 0) FROM messages WHERE session_id = ?`
	args := []any{srcSummaryUpToID, sourceSessionID}
	if upToMessageID > 0 {
		query += ` AND id <= ?`
		args = append(args, upToMessageID)
	}
	var total, summary int
	if err := tx.QueryRowContext(ctx, query, args...).Scan(&total, &summary); err != nil {
		return 0, 0, fmt.Errorf("failed to count source messages for fork: %w", err)
	}
	return total, summary, nil
}

func copyMessagesToSession(
	ctx context.Context,
	tx *sql.Tx,
	sourceSessionID, targetSessionID string,
	upToMessageID, srcSummaryUpToID int64,
	totalCount, summaryCount int,
) (int64, error) {
	if totalCount == 0 {
		return 0, nil
	}
	query := `
	INSERT INTO messages (session_id, turn_id, role, agent_name, content, tool_calls_json, attachments_json, created_at)
	SELECT ?, turn_id, role, agent_name, content, tool_calls_json, attachments_json, created_at
	FROM messages
	WHERE session_id = ?`
	args := []any{targetSessionID, sourceSessionID}
	if upToMessageID > 0 {
		query += ` AND id <= ?`
		args = append(args, upToMessageID)
	}
	query += ` ORDER BY id ASC;`
	if _, err := tx.ExecContext(ctx, query, args...); err != nil {
		return 0, fmt.Errorf("failed to copy forked messages: %w", err)
	}
	if srcSummaryUpToID <= 0 || summaryCount <= 0 {
		return 0, nil
	}
	var lastInsertedID int64
	if err := tx.QueryRowContext(ctx, `SELECT last_insert_rowid();`).Scan(&lastInsertedID); err != nil {
		return 0, fmt.Errorf("failed to resolve forked summary pointer: %w", err)
	}
	return lastInsertedID - int64(totalCount-summaryCount), nil
}
