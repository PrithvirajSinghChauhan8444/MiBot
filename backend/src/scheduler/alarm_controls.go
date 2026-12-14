package scheduler

import (
	"context"
	"fmt"
	"strings"
	"time"
)

// Snooze silences a ringing or active alarm and schedules a reminder after `minutes`.
func (d *SchedulerDaemon) Snooze(ctx context.Context, id string, minutes int) (*ScheduledItem, error) {
	item, err := d.cfg.Store.GetItem(ctx, strings.TrimSpace(id))
	if err != nil {
		return nil, err
	}
	if minutes <= 0 {
		minutes = item.SnoozeMinutes
	}
	if minutes <= 0 {
		minutes = defaultSnoozeMinutes
	}

	now := d.now()
	until := now.Add(time.Duration(minutes) * time.Minute).UTC()
	item.Status = StatusSnoozed
	item.SnoozedUntil = &until
	item.UpdatedAt = now

	if err := d.cfg.Store.UpdateItem(ctx, *item); err != nil {
		return nil, err
	}
	d.publishEvent(ctx, "ALARM_SNOOZED", *item, fmt.Sprintf("snoozed for %dm", minutes))
	return item, nil
}

// Dismiss clears a ringing or snoozed alarm and either completes it (one-shot) or advances it.
func (d *SchedulerDaemon) Dismiss(ctx context.Context, id string) (*ScheduledItem, error) {
	item, err := d.cfg.Store.GetItem(ctx, strings.TrimSpace(id))
	if err != nil {
		return nil, err
	}

	now := d.now()
	item.SnoozedUntil = nil
	item.UpdatedAt = now
	if item.OneShot || strings.TrimSpace(item.ScheduleExpr) == "" {
		item.Status = StatusCompleted
		item.NextRunAt = nil
	} else {
		nextRun, err := ParseAndNextRun(item.ScheduleExpr, item.Timezone, now)
		if err != nil {
			return nil, err
		}
		item.Status = StatusActive
		item.NextRunAt = &nextRun
	}

	if err := d.cfg.Store.UpdateItem(ctx, *item); err != nil {
		return nil, err
	}
	d.publishEvent(ctx, "ALARM_DISMISSED", *item, "dismissed")
	return item, nil
}
