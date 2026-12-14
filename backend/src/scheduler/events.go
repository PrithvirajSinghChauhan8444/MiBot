package scheduler

import (
	"context"
	"strings"
)

// EmitEvent dispatches all active items subscribed to eventName whose optional EventFilter matches payload.
func (d *SchedulerDaemon) EmitEvent(ctx context.Context, eventName string, payload map[string]string) ([]RunRecord, error) {
	cleanEvent := strings.TrimSpace(eventName)
	if cleanEvent == "" {
		return nil, nil
	}
	items, err := d.cfg.Store.ListEventItems(ctx, cleanEvent)
	if err != nil {
		return nil, err
	}

	var records []RunRecord
	for _, item := range items {
		if ctx.Err() != nil {
			break
		}
		if !matchesEventFilter(item.EventFilter, payload) {
			continue
		}
		if !d.claimItem(item.ID) {
			continue
		}
		rec := d.executeItemWithEvent(ctx, item, false, cleanEvent, payload)
		d.releaseItem(item.ID)
		records = append(records, rec)
	}
	return records, nil
}

func matchesEventFilter(filter, payload map[string]string) bool {
	if len(filter) == 0 {
		return true
	}
	for k, expected := range filter {
		actual, ok := payload[k]
		if !ok {
			return false
		}
		if !strings.EqualFold(strings.TrimSpace(actual), strings.TrimSpace(expected)) {
			return false
		}
	}
	return true
}

func (d *SchedulerDaemon) detectDesktopEvents(ctx context.Context, prev *DesktopState, hasPrev *bool) {
	if d.cfg.DesktopProbe == nil {
		return
	}
	curr := d.cfg.DesktopProbe.InspectDesktopState(ctx)
	if !*hasPrev {
		*prev = curr
		*hasPrev = true
		return
	}

	var events []string
	if curr.ScreenLocked != prev.ScreenLocked {
		if curr.ScreenLocked {
			events = append(events, EventScreenLock)
		} else {
			events = append(events, EventScreenUnlock)
		}
	}
	if curr.Fullscreen != prev.Fullscreen {
		if curr.Fullscreen {
			events = append(events, EventFullscreenEnter)
		} else {
			events = append(events, EventFullscreenExit)
		}
	}
	*prev = curr

	for _, ev := range events {
		payload := map[string]string{"active_class": curr.ActiveClass}
		_, _ = d.EmitEvent(ctx, ev, payload)
	}
}
