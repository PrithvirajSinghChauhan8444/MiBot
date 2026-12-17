package workspace

import (
	"encoding/json"
	"fmt"

	"assistant/src/tools"
)

func errorToolResult(msg string) *tools.ToolResult {
	return &tools.ToolResult{IsError: true, ExitCode: 1, Stderr: msg}
}

func jsonToolResult(payload any) (*tools.ToolResult, error) {
	out, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return errorToolResult(fmt.Sprintf("failed marshaling tool output: %v", err)), nil
	}
	return &tools.ToolResult{Stdout: string(out)}, nil
}
