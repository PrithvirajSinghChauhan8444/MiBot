package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"time"

	"assistant/src/scheduler/model"
)

func (s *SQLiteStore) queryItems(ctx context.Context, query string, args ...interface{}) ([]model.ScheduledItem, error) {
	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("failed to query scheduled items: %w", err)
	}
	defer rows.Close()

	items := make([]model.ScheduledItem, 0)
	for rows.Next() {
		item, err := scanScheduledItem(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, *item)
	}
	return items, rows.Err()
}

type rowScanner interface {
	Scan(dest ...interface{}) error
}

func scanScheduledItem(row rowScanner) (*model.ScheduledItem, error) {
	var item model.ScheduledItem
	var kindStr, triggerStr, statusStr, notifyStr string
	var capsJSON, smartJSON, stepsJSON, filterJSON string
	var runAt, nextRun, lastRun, snoozedUntil sql.NullTime

	err := row.Scan(
		&item.ID, &item.Name, &item.Description, &kindStr,
		&triggerStr, &item.EventName, &filterJSON, &statusStr,
		&item.ScheduleExpr, &runAt, &item.Timezone,
		&item.OneShot, &item.SnoozeMinutes, &item.SpeakText, &item.SoundEnabled, &item.SpeakEnabled,
		&item.Prompt, &item.TargetAgent, &capsJSON, &notifyStr, &item.LastOutputHash,
		&smartJSON, &stepsJSON, &item.PresetID, &nextRun, &lastRun, &snoozedUntil,
		&item.DeferredCount, &item.RunCount, &item.LastStatus, &item.LastError,
		&item.LastOutput, &item.CreatedAt, &item.UpdatedAt,
	)
	if err != nil {
		return nil, err
	}

	item.Kind = model.ItemKind(kindStr)
	item.TriggerType = model.TriggerType(triggerStr)
	if item.TriggerType == "" {
		item.TriggerType = model.TriggerTime
	}
	item.Status = model.ItemStatus(statusStr)
	item.NotifyMode = model.NotifyMode(notifyStr)
	item.RunAt = timePtrFromNull(runAt)
	item.NextRunAt = timePtrFromNull(nextRun)
	item.LastRunAt = timePtrFromNull(lastRun)
	item.SnoozedUntil = timePtrFromNull(snoozedUntil)

	if capsJSON != "" {
		_ = json.Unmarshal([]byte(capsJSON), &item.AllowedCapabilities)
	}
	if smartJSON != "" {
		var sc model.SmartCondition
		if err := json.Unmarshal([]byte(smartJSON), &sc); err == nil {
			item.Smart = &sc
		}
	}
	if stepsJSON != "" {
		_ = json.Unmarshal([]byte(stepsJSON), &item.Steps)
	}
	if filterJSON != "" {
		_ = json.Unmarshal([]byte(filterJSON), &item.EventFilter)
	}
	return &item, nil
}

func marshalItemFields(item model.ScheduledItem) (string, string, string, string, error) {
	capsBytes, err := json.Marshal(item.AllowedCapabilities)
	if err != nil {
		return "", "", "", "", fmt.Errorf("marshal capabilities: %w", err)
	}
	smartStr := ""
	if item.Smart != nil {
		smartBytes, err := json.Marshal(item.Smart)
		if err != nil {
			return "", "", "", "", fmt.Errorf("marshal smart condition: %w", err)
		}
		smartStr = string(smartBytes)
	}
	stepsBytes, err := json.Marshal(item.Steps)
	if err != nil {
		return "", "", "", "", fmt.Errorf("marshal steps: %w", err)
	}
	filterStr := "{}"
	if len(item.EventFilter) > 0 {
		filterBytes, err := json.Marshal(item.EventFilter)
		if err != nil {
			return "", "", "", "", fmt.Errorf("marshal event filter: %w", err)
		}
		filterStr = string(filterBytes)
	}
	return string(capsBytes), smartStr, string(stepsBytes), filterStr, nil
}

func nullableTime(t *time.Time) interface{} {
	if t == nil || t.IsZero() {
		return nil
	}
	return t.UTC()
}

func timePtrFromNull(nt sql.NullTime) *time.Time {
	if !nt.Valid || nt.Time.IsZero() {
		return nil
	}
	t := nt.Time.UTC()
	return &t
}
