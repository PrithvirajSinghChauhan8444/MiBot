package config

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"assistant/src/auditlog"
	"assistant/src/tools"
)

func resolveConfigPath(configDir, filename string) string {
	dir := strings.TrimSpace(configDir)
	if dir == "" {
		dir = "config"
	}
	return filepath.Join(dir, filename)
}

func decodeArgs(argsJSON string, dst interface{}) *tools.ToolResult {
	trimmed := strings.TrimSpace(argsJSON)
	if trimmed == "" {
		trimmed = "{}"
	}
	if err := json.Unmarshal([]byte(trimmed), dst); err != nil {
		return toolError(fmt.Sprintf("invalid arguments: %v", err))
	}
	return nil
}

func toolJSON(payload interface{}) (*tools.ToolResult, error) {
	data, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return toolError(fmt.Sprintf("failed to serialize result: %v", err)), nil
	}
	return &tools.ToolResult{
		Stdout:   string(data),
		ExitCode: 0,
		IsError:  false,
	}, nil
}

func toolError(msg string) *tools.ToolResult {
	return &tools.ToolResult{
		Stderr:   msg,
		ExitCode: 1,
		IsError:  true,
	}
}

func readJSONMap(path string) (map[string]interface{}, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var out map[string]interface{}
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, err
	}
	if out == nil {
		out = make(map[string]interface{})
	}
	return out, nil
}

func recordAuditChange(deps Dependencies, ctx context.Context, target, field string, oldValue, newValue interface{}) {
	if deps.Audit == nil {
		return
	}
	oldStr := auditlog.StringValue(oldValue)
	newStr := auditlog.StringValue(newValue)
	if oldStr == newStr {
		return
	}
	deps.Audit.RecordConfigChange(ctx, auditlog.ConfigChange{
		Actor:    "agent",
		Target:   target,
		Field:    field,
		OldValue: oldStr,
		NewValue: newStr,
		Status:   "applied",
	})
}

func cloneConfigMap(source map[string]interface{}) map[string]interface{} {
	if source == nil {
		return map[string]interface{}{}
	}
	encoded, err := json.Marshal(source)
	if err != nil {
		return map[string]interface{}{}
	}
	var clone map[string]interface{}
	if err := json.Unmarshal(encoded, &clone); err != nil || clone == nil {
		return map[string]interface{}{}
	}
	return clone
}

func lookupConfigValue(raw map[string]interface{}, path ...string) interface{} {
	var current interface{} = raw
	for _, segment := range path {
		asMap, ok := current.(map[string]interface{})
		if !ok {
			return nil
		}
		current = asMap[segment]
	}
	return current
}

func writeJSONAtomic(targetPath string, value interface{}) error {
	bytes, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return fmt.Errorf("failed to format JSON: %w", err)
	}
	bytes = append(bytes, '\n')

	dir := filepath.Dir(targetPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return fmt.Errorf("failed to create config directory %q: %w", dir, err)
	}

	tmp, err := os.CreateTemp(dir, ".tmp_cfg_*")
	if err != nil {
		return fmt.Errorf("failed to create temp file: %w", err)
	}
	tmpName := tmp.Name()
	cleanupTmp := true
	defer func() {
		if cleanupTmp {
			_ = os.Remove(tmpName)
		}
	}()

	if _, err := tmp.Write(bytes); err != nil {
		_ = tmp.Close()
		return fmt.Errorf("failed to write temp file: %w", err)
	}
	if err := tmp.Close(); err != nil {
		return fmt.Errorf("failed to close temp file: %w", err)
	}
	if err := os.Rename(tmpName, targetPath); err != nil {
		return fmt.Errorf("failed to replace %q: %w", targetPath, err)
	}
	cleanupTmp = false
	return nil
}
