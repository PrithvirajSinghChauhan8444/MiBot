package scheduler

import (
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
)

func buildNewItem(input CreateItemInput, defaultTZ string, now time.Time) (ScheduledItem, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return ScheduledItem{}, fmt.Errorf("%w: name is required", ErrInvalidSchedule)
	}
	kind := input.Kind
	if kind == "" {
		kind = KindSchedule
	}
	if !isValidKind(kind) {
		return ScheduledItem{}, fmt.Errorf("%w: unsupported kind %q", ErrInvalidSchedule, kind)
	}

	tz := strings.TrimSpace(input.Timezone)
	if tz == "" {
		tz = defaultTZ
	}
	if _, err := ResolveLocation(tz); err != nil {
		return ScheduledItem{}, err
	}

	triggerType, eventName, err := resolveTriggerConfig(input)
	if err != nil {
		return ScheduledItem{}, err
	}

	if err := validateRoutineSteps(input.Steps); err != nil {
		return ScheduledItem{}, err
	}

	var nextRunPtr *time.Time
	oneShot := false
	if input.OneShot != nil {
		oneShot = *input.OneShot
	}
	if triggerType == TriggerTime {
		nextRun, resolvedOneShot, err := resolveInitialSchedule(input, tz, now)
		if err != nil {
			return ScheduledItem{}, err
		}
		nextRunPtr = &nextRun
		oneShot = resolvedOneShot
	}

	snoozeMin := input.SnoozeMinutes
	if snoozeMin <= 0 {
		snoozeMin = defaultSnoozeMinutes
	}
	soundEnabled := true
	if input.SoundEnabled != nil {
		soundEnabled = *input.SoundEnabled
	}
	speakEnabled := false
	if input.SpeakEnabled != nil {
		speakEnabled = *input.SpeakEnabled
	}
	notifyMode := input.NotifyMode
	if notifyMode == "" {
		notifyMode = NotifyAlways
	}

	return ScheduledItem{
		ID:                  "sch_" + uuid.NewString()[:8],
		Name:                name,
		Description:         strings.TrimSpace(input.Description),
		Kind:                kind,
		TriggerType:         triggerType,
		EventName:           eventName,
		EventFilter:         cloneStringMap(input.EventFilter),
		Status:              StatusActive,
		ScheduleExpr:        strings.TrimSpace(input.ScheduleExpr),
		RunAt:               input.RunAt,
		Timezone:            tz,
		OneShot:             oneShot,
		SnoozeMinutes:       snoozeMin,
		SpeakText:           strings.TrimSpace(input.SpeakText),
		SoundEnabled:        soundEnabled,
		SpeakEnabled:        speakEnabled,
		Prompt:              strings.TrimSpace(input.Prompt),
		TargetAgent:         strings.TrimSpace(input.TargetAgent),
		AllowedCapabilities: append([]string(nil), input.AllowedCapabilities...),
		NotifyMode:          notifyMode,
		Smart:               input.Smart,
		Steps:               append([]RoutineStep(nil), input.Steps...),
		PresetID:            strings.TrimSpace(input.PresetID),
		Metadata:            cloneStringMap(input.Metadata),
		NextRunAt:           nextRunPtr,
		CreatedAt:           now,
		UpdatedAt:           now,
	}, nil
}

func resolveInitialSchedule(input CreateItemInput, tz string, now time.Time) (time.Time, bool, error) {
	expr := strings.TrimSpace(input.ScheduleExpr)
	oneShot := expr == ""
	if input.OneShot != nil {
		oneShot = *input.OneShot
	}

	if input.RunAt != nil && !input.RunAt.IsZero() {
		return input.RunAt.UTC(), oneShot, nil
	}
	if expr == "" {
		return time.Time{}, false, fmt.Errorf("%w: either schedule_expr or run_at is required", ErrInvalidSchedule)
	}
	nextRun, err := ParseAndNextRun(expr, tz, now)
	if err != nil {
		return time.Time{}, false, err
	}
	return nextRun, oneShot, nil
}

func applyItemPatch(item *ScheduledItem, patch UpdateItemInput, now time.Time) error {
	applyPatchMetadata(item, patch)
	if err := applyPatchExecution(item, patch); err != nil {
		return err
	}
	if err := applyPatchTiming(item, patch, now); err != nil {
		return err
	}
	item.UpdatedAt = now
	return nil
}

func applyPatchMetadata(item *ScheduledItem, patch UpdateItemInput) {
	if patch.Name != nil {
		item.Name = strings.TrimSpace(*patch.Name)
	}
	if patch.Description != nil {
		item.Description = strings.TrimSpace(*patch.Description)
	}
	if patch.Status != nil {
		item.Status = *patch.Status
	}
	if patch.SnoozeMinutes != nil && *patch.SnoozeMinutes > 0 {
		item.SnoozeMinutes = *patch.SnoozeMinutes
	}
	if patch.SpeakText != nil {
		item.SpeakText = strings.TrimSpace(*patch.SpeakText)
	}
	if patch.SoundEnabled != nil {
		item.SoundEnabled = *patch.SoundEnabled
	}
	if patch.SpeakEnabled != nil {
		item.SpeakEnabled = *patch.SpeakEnabled
	}
	if patch.Metadata != nil {
		item.Metadata = cloneStringMap(patch.Metadata)
	}
}

func applyPatchExecution(item *ScheduledItem, patch UpdateItemInput) error {
	if patch.Prompt != nil {
		item.Prompt = strings.TrimSpace(*patch.Prompt)
	}
	if patch.TargetAgent != nil {
		item.TargetAgent = strings.TrimSpace(*patch.TargetAgent)
	}
	if patch.AllowedCapabilities != nil {
		item.AllowedCapabilities = append([]string(nil), patch.AllowedCapabilities...)
	}
	if patch.NotifyMode != nil {
		item.NotifyMode = *patch.NotifyMode
	}
	if patch.Smart != nil {
		item.Smart = patch.Smart
	}
	if patch.Steps != nil {
		if err := validateRoutineSteps(patch.Steps); err != nil {
			return err
		}
		item.Steps = append([]RoutineStep(nil), patch.Steps...)
	}
	if patch.TriggerType != nil {
		item.TriggerType = *patch.TriggerType
	}
	if patch.EventName != nil {
		item.EventName = strings.TrimSpace(*patch.EventName)
	}
	if patch.EventFilter != nil {
		item.EventFilter = cloneStringMap(patch.EventFilter)
	}
	return nil
}

func applyPatchTiming(item *ScheduledItem, patch UpdateItemInput, now time.Time) error {
	if patch.Timezone != nil {
		if _, err := ResolveLocation(*patch.Timezone); err != nil {
			return err
		}
		item.Timezone = strings.TrimSpace(*patch.Timezone)
	}

	recomputeNext := false
	if patch.ScheduleExpr != nil {
		item.ScheduleExpr = strings.TrimSpace(*patch.ScheduleExpr)
		item.OneShot = item.ScheduleExpr == ""
		recomputeNext = item.ScheduleExpr != ""
	}
	if patch.RunAt != nil && !patch.RunAt.IsZero() {
		t := patch.RunAt.UTC()
		item.RunAt = &t
		item.NextRunAt = &t
		recomputeNext = false
	}
	if recomputeNext {
		nextRun, err := ParseAndNextRun(item.ScheduleExpr, item.Timezone, now)
		if err != nil {
			return err
		}
		item.NextRunAt = &nextRun
	}
	return nil
}

func isValidKind(k ItemKind) bool {
	return k == KindAlarm ||
		k == KindSchedule ||
		k == KindSmartSchedule ||
		k == KindSmartRoutine ||
		k == KindScript
}

func resolveTriggerConfig(input CreateItemInput) (TriggerType, string, error) {
	eventName := strings.TrimSpace(input.EventName)
	triggerType := input.TriggerType
	if triggerType == "" {
		switch {
		case strings.EqualFold(eventName, EventStartup):
			triggerType = TriggerStartup
		case eventName != "":
			triggerType = TriggerEvent
		default:
			triggerType = TriggerTime
		}
	}

	switch triggerType {
	case TriggerTime:
		return TriggerTime, "", nil
	case TriggerStartup:
		if eventName == "" {
			eventName = EventStartup
		}
		return TriggerStartup, eventName, nil
	case TriggerEvent:
		if eventName == "" {
			return "", "", fmt.Errorf("%w: event_name is required when trigger_type is 'event'", ErrInvalidSchedule)
		}
		return TriggerEvent, eventName, nil
	default:
		return "", "", fmt.Errorf("%w: unsupported trigger_type %q", ErrInvalidSchedule, triggerType)
	}
}

func validateRoutineSteps(steps []RoutineStep) error {
	for idx, step := range steps {
		stepType := strings.ToLower(strings.TrimSpace(step.Type))
		if stepType != "function" {
			continue
		}
		fnName := strings.TrimSpace(step.Function)
		if fnName == "" {
			return fmt.Errorf("%w: step %d with type 'function' requires a function name", ErrInvalidSchedule, idx+1)
		}
		if !IsKnownFunction(fnName) {
			return fmt.Errorf("%w: step %d references unknown function %q", ErrInvalidSchedule, idx+1, fnName)
		}
	}
	return nil
}

func cloneStringMap(src map[string]string) map[string]string {
	if len(src) == 0 {
		return nil
	}
	out := make(map[string]string, len(src))
	for k, v := range src {
		cleanKey := strings.TrimSpace(k)
		if cleanKey != "" {
			out[cleanKey] = v
		}
	}
	return out
}
