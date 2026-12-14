package logtools

import (
	"context"
	"fmt"
	"strings"

	"assistant/src/tools"
)

// LogsReadTurnTool reads structured operational logs for a specific turn ID from the observer hub.
type LogsReadTurnTool struct {
	obs LogObserverService
}

func NewLogsReadTurnTool(obs LogObserverService) *LogsReadTurnTool {
	return &LogsReadTurnTool{obs: obs}
}

func (t *LogsReadTurnTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "logs_read_turn",
		Category:    "logs",
		Description: "Retrieves structured operational logs (severity, component, message, timestamp) for a specific turn_id.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"turn_id": {"type": "string", "description": "Turn ID to inspect (find via logs_list_sessions)"},
				"errors_only": {"type": "boolean", "default": false, "description": "Only return warn/error/critical entries"}
			},
			"required": ["turn_id"]
		}`,
		PromptUsageTip:     "Use logs_read_turn to inspect detailed structured logs for a specific turn_id.",
		Risk:               tools.RiskLow,
		RequiredCapability: "fs_read",
	}
}

func (t *LogsReadTurnTool) Execute(_ context.Context, argsJSON string) (*tools.ToolResult, error) {
	if t.obs == nil {
		return toolError("log observer service is not initialized"), nil
	}
	var args struct {
		TurnID     string `json:"turn_id"`
		ErrorsOnly bool   `json:"errors_only"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	if strings.TrimSpace(args.TurnID) == "" {
		return toolError("turn_id is required"), nil
	}

	entries, err := t.obs.GetTurnLogs(strings.TrimSpace(args.TurnID))
	if err != nil {
		return toolError(fmt.Sprintf("logs_read_turn failed: %v", err)), nil
	}
	if args.ErrorsOnly {
		filtered := make([]LogEntryRecord, 0, len(entries))
		for _, e := range entries {
			sev := strings.ToLower(strings.TrimSpace(e.Severity))
			if sev == "warn" || sev == "error" || sev == "critical" {
				filtered = append(filtered, e)
			}
		}
		entries = filtered
	}
	return toolJSON(map[string]interface{}{
		"turn_id": args.TurnID,
		"count":   len(entries),
		"logs":    entries,
	})
}
