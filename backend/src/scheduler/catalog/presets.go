package catalog

import (
	"fmt"
	"strings"

	"assistant/src/scheduler/model"
)

// RoutinePreset describes a reusable built-in smart routine or schedule template.
type RoutinePreset struct {
	ID          string                `json:"id"`
	Name        string                `json:"name"`
	Description string                `json:"description"`
	Kind        model.ItemKind        `json:"kind"`
	TriggerType model.TriggerType     `json:"trigger_type,omitempty"`
	EventName   string                `json:"event_name,omitempty"`
	Schedule    string                `json:"schedule_expr,omitempty"`
	NotifyMode  model.NotifyMode      `json:"notify_mode"`
	TargetAgent string                `json:"target_agent,omitempty"`
	Smart       *model.SmartCondition `json:"smart,omitempty"`
	Steps       []model.RoutineStep   `json:"steps,omitempty"`
}

// BuiltinPresets returns the built-in smart routine and wellness presets.
func BuiltinPresets() []RoutinePreset {
	return []RoutinePreset{
		{
			ID:          "morning_briefing",
			Name:        "Morning Briefing",
			Description: "Daily morning digest covering today's Google Calendar events, unread priority emails, and due coursework.",
			Kind:        model.KindSmartRoutine,
			Schedule:    "0 8 * * *",
			NotifyMode:  model.NotifyAlways,
			TargetAgent: "productivity",
			Smart: &model.SmartCondition{
				QuietHoursStart: "23:00",
				QuietHoursEnd:   "06:30",
				DeferWhenLocked: true,
			},
			Steps: []model.RoutineStep{
				{
					Type:        "prompt",
					Title:       "Morning Briefing",
					Prompt:      "Generate a concise morning briefing: check today's calendar events, highlight unread important emails, and list any assignments or tasks due in the next 48 hours.",
					TargetAgent: "productivity",
				},
				{
					Type:      "toast",
					Title:     "Morning Briefing Ready",
					PlayChime: true,
				},
			},
		},
		{
			ID:          "assignment_radar",
			Name:        "Assignment Radar",
			Description: "Periodic scan for new or soon-due Google Classroom assignments; notifies only when changes occur.",
			Kind:        model.KindSmartRoutine,
			Schedule:    "@every 2h",
			NotifyMode:  model.NotifyOnChange,
			TargetAgent: "productivity",
			Smart: &model.SmartCondition{
				QuietHoursStart:     "23:00",
				QuietHoursEnd:       "07:00",
				DeferWhenFullscreen: true,
			},
			Steps: []model.RoutineStep{
				{
					Type:        "prompt",
					Title:       "Assignment Radar",
					Prompt:      "Check Google Classroom posts and assignments across active courses and summarize anything new or due within the next 48 hours. Ignore assignments with submitted=true (TURNED_IN/RETURNED), and do not nag about undated work (has_deadline=false) unless relevant. If nothing is urgent, respond briefly.",
					TargetAgent: "productivity",
				},
				{
					Type:      "toast",
					Title:     "Classroom Update",
					PlayChime: true,
				},
			},
		},
		{
			ID:          "inbox_digest",
			Name:        "Smart Inbox Digest",
			Description: "Hourly inbox triage that notifies only when new unread important mail is detected.",
			Kind:        model.KindSmartRoutine,
			Schedule:    "@every 1h",
			NotifyMode:  model.NotifyOnChange,
			TargetAgent: "productivity",
			Smart: &model.SmartCondition{
				QuietHoursStart:     "22:30",
				QuietHoursEnd:       "07:30",
				DeferWhenFullscreen: true,
				DeferWhenLocked:     true,
			},
			Steps: []model.RoutineStep{
				{
					Type:        "prompt",
					Title:       "Smart Inbox Digest",
					Prompt:      "Check unread emails with gmail_check_unread and summarize only actionable or important messages in 3 concise bullet points.",
					TargetAgent: "productivity",
				},
				{
					Type:      "toast",
					Title:     "Inbox Digest",
					PlayChime: true,
				},
			},
		},
		{
			ID:          "evening_summary",
			Name:        "Evening Wrap-Up",
			Description: "Evening review of remaining tasks and tomorrow's early schedule.",
			Kind:        model.KindSmartRoutine,
			Schedule:    "0 21 * * *",
			NotifyMode:  model.NotifyAlways,
			TargetAgent: "productivity",
			Smart: &model.SmartCondition{
				DeferWhenLocked: true,
			},
			Steps: []model.RoutineStep{
				{
					Type:        "prompt",
					Title:       "Evening Wrap-Up",
					Prompt:      "Review pending Google Tasks and tomorrow's Google Calendar schedule, then prepare a short evening wrap-up.",
					TargetAgent: "productivity",
				},
				{
					Type:      "toast",
					Title:     "Evening Wrap-Up",
					PlayChime: true,
				},
			},
		},
		{
			ID:          "break_coach",
			Name:        "Break Coach",
			Description: "Ergonomic posture, hydration, and eye-rest reminder that defers while locked or fullscreen.",
			Kind:        model.KindSmartSchedule,
			Schedule:    "@every 50m",
			NotifyMode:  model.NotifyAlways,
			Smart: &model.SmartCondition{
				ActiveWindowStart:   "09:00",
				ActiveWindowEnd:     "23:00",
				DeferWhenFullscreen: true,
				DeferWhenLocked:     true,
			},
			Steps: []model.RoutineStep{
				{
					Type:      "toast",
					Title:     "Time for a Quick Break",
					Message:   "Look away from the screen for 20 seconds, stretch, and drink some water.",
					PlayChime: true,
				},
			},
		},
		{
			ID:          "startup_mail_check",
			Name:        "Startup Mail Check",
			Description: "Runs on every assistant startup to check unread emails and notify only when new unread mail exists.",
			Kind:        model.KindScript,
			TriggerType: model.TriggerStartup,
			EventName:   model.EventStartup,
			NotifyMode:  model.NotifyAlways,
			Steps: []model.RoutineStep{
				{
					ID:       "mail",
					Type:     "function",
					Function: "check_unread_mail",
					Args:     map[string]interface{}{"query": "is:unread", "max_results": 5},
				},
				{
					Type:     "function",
					Function: "condition_check",
					Args:     map[string]interface{}{"input": "{{steps.mail.output}}", "operator": "not_empty", "on_false": "stop"},
				},
				{
					Type:     "function",
					Function: "send_toast",
					Args:     map[string]interface{}{"title": "Unread Mail on Startup", "message": "{{steps.mail.output}}", "play_chime": true},
				},
			},
		},
	}
}

// FindPreset locates a built-in preset by ID (case-insensitive).
func FindPreset(presetID string) (RoutinePreset, bool) {
	target := strings.ToLower(strings.TrimSpace(presetID))
	for _, p := range BuiltinPresets() {
		if p.ID == target {
			return p, true
		}
	}
	return RoutinePreset{}, false
}

// BuildItemFromPreset constructs a CreateItemInput populated from a preset plus caller overrides.
func BuildItemFromPreset(presetID, defaultTZ string, overrides model.CreateItemInput) (model.CreateItemInput, error) {
	preset, ok := FindPreset(presetID)
	if !ok {
		return model.CreateItemInput{}, fmt.Errorf("%w: %q", model.ErrInvalidPreset, presetID)
	}

	input := overrides
	input.PresetID = preset.ID
	if strings.TrimSpace(input.Name) == "" {
		input.Name = preset.Name
	}
	if strings.TrimSpace(input.Description) == "" {
		input.Description = preset.Description
	}
	if input.Kind == "" {
		input.Kind = preset.Kind
	}
	if input.TriggerType == "" {
		input.TriggerType = preset.TriggerType
	}
	if strings.TrimSpace(input.EventName) == "" {
		input.EventName = preset.EventName
	}
	if strings.TrimSpace(input.ScheduleExpr) == "" && input.RunAt == nil {
		input.ScheduleExpr = preset.Schedule
	}
	if strings.TrimSpace(input.Timezone) == "" {
		input.Timezone = defaultTZ
	}
	if input.NotifyMode == "" {
		input.NotifyMode = preset.NotifyMode
	}
	if strings.TrimSpace(input.TargetAgent) == "" {
		input.TargetAgent = preset.TargetAgent
	}
	if input.Smart == nil && preset.Smart != nil {
		smartCopy := *preset.Smart
		input.Smart = &smartCopy
	}
	if len(input.Steps) == 0 && len(preset.Steps) > 0 {
		input.Steps = append([]model.RoutineStep(nil), preset.Steps...)
	}
	return input, nil
}
