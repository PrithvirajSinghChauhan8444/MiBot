package scripts

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"assistant/src/scheduler/model"
)

var templatePlaceholderRe = regexp.MustCompile(`\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}`)

type scriptExecState struct {
	item         model.ScheduledItem
	sessionID    string
	prevOutput   string
	stepOutputs  map[string]string
	vars         map[string]string
	eventName    string
	eventPayload map[string]string
	outputs      []string
	notified     bool
	stopEarly    bool
}

func newScriptExecState(item model.ScheduledItem, sessionID, eventName string, payload map[string]string) *scriptExecState {
	return &scriptExecState{
		item:         item,
		sessionID:    sessionID,
		stepOutputs:  make(map[string]string),
		vars:         make(map[string]string),
		eventName:    eventName,
		eventPayload: payload,
	}
}

func (s *scriptExecState) recordStepOutput(step model.RoutineStep, out string) {
	trimmed := strings.TrimSpace(out)
	s.prevOutput = trimmed
	if stepID := strings.TrimSpace(step.ID); stepID != "" {
		s.stepOutputs[stepID] = trimmed
	}
	if varName := strings.TrimSpace(step.SaveAs); varName != "" {
		s.vars[varName] = trimmed
	}
	if trimmed != "" {
		s.outputs = append(s.outputs, trimmed)
	}
}

func (s *scriptExecState) render(raw string) string {
	if !strings.Contains(raw, "{{") {
		return raw
	}
	return templatePlaceholderRe.ReplaceAllStringFunc(raw, func(match string) string {
		sub := templatePlaceholderRe.FindStringSubmatch(match)
		if len(sub) < 2 {
			return match
		}
		return s.lookupVar(sub[1])
	})
}

func (s *scriptExecState) lookupVar(key string) string {
	switch {
	case key == "prev.output":
		return s.prevOutput
	case key == "event.name":
		return s.eventName
	case key == "item.id":
		return s.item.ID
	case key == "item.name":
		return s.item.Name
	case strings.HasPrefix(key, "vars."):
		return s.vars[strings.TrimPrefix(key, "vars.")]
	case strings.HasPrefix(key, "event.payload."):
		return s.eventPayload[strings.TrimPrefix(key, "event.payload.")]
	case strings.HasPrefix(key, "steps.") && strings.HasSuffix(key, ".output"):
		stepID := strings.TrimSuffix(strings.TrimPrefix(key, "steps."), ".output")
		return s.stepOutputs[stepID]
	default:
		return ""
	}
}

func (s *scriptExecState) renderArgs(raw map[string]interface{}) map[string]interface{} {
	out := make(map[string]interface{}, len(raw))
	for k, v := range raw {
		if str, ok := v.(string); ok {
			out[k] = s.render(str)
		} else {
			out[k] = v
		}
	}
	return out
}

func argString(args map[string]interface{}, key, fallback string) string {
	v, ok := args[key]
	if !ok || v == nil {
		return fallback
	}
	switch typed := v.(type) {
	case string:
		if strings.TrimSpace(typed) == "" {
			return fallback
		}
		return typed
	case float64:
		return strconv.FormatFloat(typed, 'f', -1, 64)
	case int:
		return strconv.Itoa(typed)
	case bool:
		return strconv.FormatBool(typed)
	default:
		return fmt.Sprintf("%v", typed)
	}
}

func argInt(args map[string]interface{}, key string, fallback int) int {
	v, ok := args[key]
	if !ok || v == nil {
		return fallback
	}
	switch typed := v.(type) {
	case int:
		return typed
	case float64:
		return int(typed)
	case string:
		if parsed, err := strconv.Atoi(strings.TrimSpace(typed)); err == nil {
			return parsed
		}
	}
	return fallback
}

func argBool(args map[string]interface{}, key string, fallback bool) bool {
	v, ok := args[key]
	if !ok || v == nil {
		return fallback
	}
	switch typed := v.(type) {
	case bool:
		return typed
	case string:
		if parsed, err := strconv.ParseBool(strings.TrimSpace(typed)); err == nil {
			return parsed
		}
	}
	return fallback
}
