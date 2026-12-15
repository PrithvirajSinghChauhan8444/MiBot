package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"assistant/src/scheduler/model"
)

// RecordRun inserts an execution history record.
func (s *SQLiteStore) RecordRun(ctx context.Context, rec model.RunRecord) error {
	if rec.ExecutedAt.IsZero() {
		rec.ExecutedAt = time.Now().UTC()
	}
	query := `
	INSERT INTO scheduler_run_history (
		item_id, item_name, kind, session_id, status, notified,
		output_summary, error_message, defer_reason, duration_ms, executed_at
	) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
	`
	_, err := s.db.ExecContext(ctx, query,
		rec.ItemID, rec.ItemName, string(rec.Kind), rec.SessionID, string(rec.Status),
		rec.Notified, rec.OutputSummary, rec.ErrorMessage, rec.DeferReason,
		rec.DurationMs, rec.ExecutedAt.UTC(),
	)
	if err != nil {
		return fmt.Errorf("failed to record scheduler run for %q: %w", rec.ItemID, err)
	}
	return nil
}

// ListHistory retrieves execution history records (optionally filtered by itemID).
func (s *SQLiteStore) ListHistory(ctx context.Context, itemID string, limit int) ([]model.RunRecord, error) {
	if limit <= 0 {
		limit = 25
	}
	var rows *sql.Rows
	var err error
	if strings.TrimSpace(itemID) != "" {
		rows, err = s.db.QueryContext(ctx, `
			SELECT id, item_id, item_name, kind, session_id, status, notified,
			       output_summary, error_message, defer_reason, duration_ms, executed_at
			FROM scheduler_run_history
			WHERE item_id = ?
			ORDER BY id DESC LIMIT ?;`, itemID, limit)
	} else {
		rows, err = s.db.QueryContext(ctx, `
			SELECT id, item_id, item_name, kind, session_id, status, notified,
			       output_summary, error_message, defer_reason, duration_ms, executed_at
			FROM scheduler_run_history
			ORDER BY id DESC LIMIT ?;`, limit)
	}
	if err != nil {
		return nil, fmt.Errorf("failed to list scheduler history: %w", err)
	}
	defer rows.Close()

	records := make([]model.RunRecord, 0)
	for rows.Next() {
		var r model.RunRecord
		var kindStr, statusStr string
		if err := rows.Scan(
			&r.ID, &r.ItemID, &r.ItemName, &kindStr, &r.SessionID, &statusStr,
			&r.Notified, &r.OutputSummary, &r.ErrorMessage, &r.DeferReason,
			&r.DurationMs, &r.ExecutedAt,
		); err != nil {
			return nil, fmt.Errorf("failed to scan run record: %w", err)
		}
		r.Kind = model.ItemKind(kindStr)
		r.Status = model.RunStatus(statusStr)
		records = append(records, r)
	}
	return records, rows.Err()
}

// CountRuns returns the total number of logged scheduler runs.
func (s *SQLiteStore) CountRuns(ctx context.Context) (int, error) {
	var total int
	err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM scheduler_run_history;`).Scan(&total)
	return total, err
}
