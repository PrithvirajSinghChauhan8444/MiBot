package signaltools

import (
	"context"
	"fmt"
	"strings"

	"assistant/src/tools"
)

// SignalEmitTool emits a system or custom signal to assign matching tasks to the assistant.
type SignalEmitTool struct{ svc SignalService }

func NewSignalEmitTool(svc SignalService) *SignalEmitTool {
	return &SignalEmitTool{svc: svc}
}

func (t *SignalEmitTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "signal_emit",
		Category:    "signals",
		Description: "Emits a named signal (with optional payload) so the signal dispatcher assigns matching custom tasks to the assistant.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"signal": {"type": "string", "description": "Signal name to emit (e.g. 'assistant.startup', 'custom.deploy', etc.)"},
				"source": {"type": "string", "description": "Optional signal source identifier"},
				"payload": {"type": "object", "description": "Optional key-value payload", "additionalProperties": {"type": "string"}}
			},
			"required": ["signal"]
		}`,
		PromptUsageTip:     "Use signal_emit to fire a custom signal and trigger subscribed assistant tasks.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "scheduler",
	}
}

func (t *SignalEmitTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	if t.svc == nil {
		return toolError("signal service is not initialized"), nil
	}
	var args struct {
		Signal  string            `json:"signal"`
		Source  string            `json:"source"`
		Payload map[string]string `json:"payload"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	if strings.TrimSpace(args.Signal) == "" {
		return toolError("signal is required"), nil
	}
	runs, err := t.svc.Emit(ctx, args.Signal, args.Source, args.Payload)
	if err != nil {
		return toolError(fmt.Sprintf("signal_emit failed: %v", err)), nil
	}
	return toolJSON(map[string]interface{}{
		"signal":    args.Signal,
		"triggered": len(runs),
		"runs":      runs,
	})
}
