package schedulertools

import (
	"context"
	"fmt"
	"strings"

	"assistant/src/tools"
)

// ScheduleEmitEventTool emits a custom or lifecycle event to trigger matching event-based scripts.
type ScheduleEmitEventTool struct {
	svc ScheduleService
}

// NewScheduleEmitEventTool constructs a schedule_emit_event tool bound to svc.
func NewScheduleEmitEventTool(svc ScheduleService) *ScheduleEmitEventTool {
	return &ScheduleEmitEventTool{svc: svc}
}

func (t *ScheduleEmitEventTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "schedule_emit_event",
		Category:    "scheduler",
		Description: "Emits a named event (with optional payload) to immediately trigger any active event-based scheduler scripts subscribed to it.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"event_name": {"type": "string", "description": "Event name to emit (e.g. 'mail.received', 'deploy.done', 'screen_unlock', or any custom event)"},
				"payload": {"type": "object", "description": "Optional key-value payload passed to {{event.payload.<key>}} and matched against event_filter", "additionalProperties": {"type": "string"}}
			},
			"required": ["event_name"]
		}`,
		PromptUsageTip:     "Use schedule_emit_event to fire a custom event and execute any matching event-triggered scripts.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "scheduler",
	}
}

func (t *ScheduleEmitEventTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	if t.svc == nil {
		return toolError("scheduler service is not initialized"), nil
	}
	var args struct {
		EventName string            `json:"event_name"`
		Payload   map[string]string `json:"payload"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	if strings.TrimSpace(args.EventName) == "" {
		return toolError("event_name is required"), nil
	}
	records, err := t.svc.EmitEvent(ctx, args.EventName, args.Payload)
	if err != nil {
		return toolError(fmt.Sprintf("schedule_emit_event failed: %v", err)), nil
	}
	return toolJSON(map[string]interface{}{
		"event_name": args.EventName,
		"triggered":  len(records),
		"runs":       records,
	})
}
