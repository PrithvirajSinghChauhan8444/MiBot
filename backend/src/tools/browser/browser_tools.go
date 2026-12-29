package browser

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"assistant/src/tools"
)

const readContentFunction = `() => ({ title: document.title || '', url: location.href || '', text: ((document.body && document.body.innerText) || '').trim() })`

// BaseBrowserTool provides a shared Playwright MCP client and execution wrapper.
type BaseBrowserTool struct {
	client      *PlaywrightMCPClient
	name        string
	mcpToolName string
	description string
	schema      string
	tip         string
	risk        tools.RiskLevel
	capability  string
}

func (t *BaseBrowserTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               t.name,
		Category:           "browser",
		Description:        t.description,
		ParameterSchema:    t.schema,
		PromptUsageTip:     t.tip,
		Risk:               t.risk,
		RequiredCapability: t.capability,
	}
}

func (t *BaseBrowserTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	args, err := decodeBrowserArgs(t.name, argsJSON)
	if err != nil {
		return &tools.ToolResult{IsError: true, ExitCode: 1, Stderr: err.Error(), Stdout: err.Error()}, nil
	}
	mcpName, mcpArgs := prepareBrowserCall(t.name, args, t.client)
	result, callErr := t.client.CallTool(ctx, mcpName, mcpArgs)
	if callErr != nil {
		message := fmt.Sprintf("browser tool %s failed: %v", t.name, callErr)
		return &tools.ToolResult{IsError: true, ExitCode: 1, Stderr: message, Stdout: message}, nil
	}
	if result != nil && !result.IsError {
		result.Stdout = postProcessBrowserOutput(t.name, args, result.Stdout)
	}
	return result, nil
}

func decodeBrowserArgs(toolName, argsJSON string) (map[string]any, error) {
	if strings.TrimSpace(argsJSON) == "" || strings.TrimSpace(argsJSON) == "{}" {
		return map[string]any{}, nil
	}
	var args map[string]any
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return nil, fmt.Errorf("invalid arguments for %s: %w", toolName, err)
	}
	if args == nil {
		args = map[string]any{}
	}
	return args, nil
}

func prepareBrowserCall(toolName string, args map[string]any, client *PlaywrightMCPClient) (string, map[string]any) {
	m := make(map[string]any, len(args)+2)
	for k, v := range args {
		m[k] = v
	}
	switch toolName {
	case "browser_navigate":
		if raw, ok := m["url"].(string); ok {
			url := strings.TrimSpace(raw)
			if url != "" && !strings.Contains(url, "://") && !strings.HasPrefix(url, "about:") && !strings.HasPrefix(url, "data:") {
				url = "https://" + url
			}
			m["url"] = url
		}
		return "browser_navigate", m
	case "browser_snapshot":
		delete(m, "offset")
		delete(m, "max_chars")
		normalizeExplicitFilename(m, client)
		return "browser_snapshot", m
	case "browser_read_content":
		return "browser_evaluate", map[string]any{"function": readContentFunction, "format": "json"}
	case "browser_find":
		moveKey(m, "max_results", "maxResults")
		normalizeExplicitFilename(m, client)
		return "browser_find", m
	case "browser_click":
		moveSelector(m)
		moveKey(m, "double_click", "doubleClick")
		return "browser_click", m
	case "browser_type":
		moveSelector(m)
		moveKey(m, "press_enter", "submit")
		return "browser_type", m
	case "browser_fill_form":
		normalizeFormFields(m)
		return "browser_fill_form", m
	case "browser_select_option":
		moveSelector(m)
		if v, ok := m["value"]; ok && m["values"] == nil {
			m["values"] = []any{v}
			delete(m, "value")
		}
		return "browser_select_option", m
	case "browser_press_key":
		if raw, ok := m["key"].(string); ok {
			m["key"] = normalizeKeyName(raw)
		}
		return "browser_press_key", m
	case "browser_hover":
		moveSelector(m)
		return "browser_hover", m
	case "browser_scroll":
		direction := stringArg(m, "direction", "down")
		amount := intArg(m, "amount", defaultScrollPixels)
		return "browser_evaluate", map[string]any{"function": buildScrollFunction(direction, amount), "format": "json"}
	case "browser_wait_for":
		moveKey(m, "text_gone", "textGone")
		moveKey(m, "seconds", "time")
		return "browser_wait_for", m
	case "browser_take_screenshot":
		moveSelector(m)
		moveKey(m, "full_page", "fullPage")
		moveKey(m, "path", "filename")
		normalizeExplicitFilename(m, client)
		return "browser_take_screenshot", m
	case "browser_evaluate":
		moveKey(m, "code", "function")
		moveSelector(m)
		if raw, ok := m["function"].(string); ok {
			m["function"] = wrapEvaluateFunction(raw)
		}
		normalizeExplicitFilename(m, client)
		return "browser_evaluate", m
	case "browser_handle_dialog":
		moveKey(m, "prompt_text", "promptText")
		return "browser_handle_dialog", m
	case "browser_file_upload":
		if raw, ok := m["paths"].(string); ok {
			m["paths"] = []string{raw}
		}
		return "browser_file_upload", m
	case "browser_tabs":
		if action, ok := m["action"].(string); ok {
			m["action"] = strings.ToLower(strings.TrimSpace(action))
		}
		if raw, ok := m["url"].(string); ok {
			url := strings.TrimSpace(raw)
			if url != "" && !strings.Contains(url, "://") && !strings.HasPrefix(url, "about:") {
				url = "https://" + url
			}
			m["url"] = url
		}
		return "browser_tabs", m
	case "browser_console_messages":
		if _, ok := m["level"]; !ok {
			m["level"] = "error"
		}
		return "browser_console_messages", m
	default:
		return toolName, m
	}
}

func postProcessBrowserOutput(toolName string, args map[string]any, output string) string {
	switch toolName {
	case "browser_snapshot":
		return formatSnapshotOutput(output, intArg(args, "offset", 0), intArg(args, "max_chars", defaultSnapshotChars))
	case "browser_read_content":
		return formatReadContentOutput(output, intArg(args, "offset", 0), intArg(args, "max_length", defaultReadContentChars))
	case "browser_scroll":
		return formatScrollOutput(output)
	default:
		return output
	}
}

func moveSelector(m map[string]any) {
	raw, ok := m["selector"]
	if !ok {
		return
	}
	delete(m, "selector")
	if m["target"] == nil {
		m["target"] = raw
	}
	if m["element"] == nil {
		m["element"] = fmt.Sprint(raw)
	}
}

func moveKey(m map[string]any, from, to string) {
	v, ok := m[from]
	if !ok {
		return
	}
	if m[to] == nil {
		m[to] = v
	}
	delete(m, from)
}

func normalizeExplicitFilename(m map[string]any, client *PlaywrightMCPClient) {
	if client == nil {
		return
	}
	raw, ok := m["filename"].(string)
	if !ok {
		return
	}
	if strings.TrimSpace(raw) == "" {
		delete(m, "filename")
		return
	}
	m["filename"] = client.resolveOutputFilename(raw)
}

func normalizeFormFields(m map[string]any) {
	raw, ok := m["fields"].([]any)
	if !ok {
		return
	}
	for _, item := range raw {
		field, ok := item.(map[string]any)
		if !ok {
			continue
		}
		moveSelector(field)
		if _, exists := field["name"]; !exists {
			field["name"] = fmt.Sprint(field["target"])
		}
		if _, exists := field["type"]; !exists {
			field["type"] = "textbox"
		}
		if v, exists := field["value"]; exists {
			field["value"] = fmt.Sprint(v)
		}
	}
}

func normalizeKeyName(key string) string {
	trimmed := strings.TrimSpace(key)
	aliases := map[string]string{
		"enter":     "Enter",
		"return":    "Enter",
		"esc":       "Escape",
		"escape":    "Escape",
		"tab":       "Tab",
		"backspace": "Backspace",
		"delete":    "Delete",
		"space":     "Space",
		"up":        "ArrowUp",
		"down":      "ArrowDown",
		"left":      "ArrowLeft",
		"right":     "ArrowRight",
		"pagedown":  "PageDown",
		"pageup":    "PageUp",
	}
	if canonical, ok := aliases[strings.ToLower(trimmed)]; ok {
		return canonical
	}
	return trimmed
}

func wrapEvaluateFunction(fn string) string {
	trimmed := strings.TrimSpace(fn)
	if trimmed == "" {
		return trimmed
	}
	if strings.Contains(trimmed, "=>") || strings.HasPrefix(trimmed, "function") || strings.HasPrefix(trimmed, "async") {
		return trimmed
	}
	return "() => (" + trimmed + ")"
}

func stringArg(m map[string]any, key, fallback string) string {
	raw, ok := m[key]
	if !ok || raw == nil {
		return fallback
	}
	value := strings.TrimSpace(fmt.Sprint(raw))
	if value == "" {
		return fallback
	}
	return value
}

func intArg(m map[string]any, key string, fallback int) int {
	raw, ok := m[key]
	if !ok || raw == nil {
		return fallback
	}
	switch v := raw.(type) {
	case int:
		return v
	case int64:
		return int(v)
	case float64:
		return int(v)
	case json.Number:
		if parsed, err := v.Int64(); err == nil {
			return int(parsed)
		}
	case string:
		var parsed int
		if _, err := fmt.Sscanf(strings.TrimSpace(v), "%d", &parsed); err == nil {
			return parsed
		}
	}
	return fallback
}

// GetAllBrowserTools returns all browser tools wired to the Playwright MCP client.
// Optional workspaceDir anchors auto-generated artifacts under <workspace>/artifacts/browser.
func GetAllBrowserTools(client *PlaywrightMCPClient, workspaceDirs ...string) []tools.Tool {
	if client == nil {
		client = GetDefaultClient()
	}
	if len(workspaceDirs) > 0 && strings.TrimSpace(workspaceDirs[0]) != "" {
		client.ConfigureWorkspaceDir(workspaceDirs[0])
	}
	specs := browserToolSpecs(client)
	result := make([]tools.Tool, 0, len(specs))
	for _, spec := range specs {
		result = append(result, spec)
	}
	return result
}
