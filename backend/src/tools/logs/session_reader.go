package logtools

import (
	"bufio"
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"assistant/src/tools"
)

const (
	defaultTailLines = 120
	maxTailLines     = 500
)

// LogsListSessionsTool lists available session log files and recent turn snapshots.
type LogsListSessionsTool struct {
	logsDir string
	obs     LogObserverService
}

func NewLogsListSessionsTool(logsDir string, obs LogObserverService) *LogsListSessionsTool {
	return &LogsListSessionsTool{logsDir: logsDir, obs: obs}
}

func (t *LogsListSessionsTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "logs_list_sessions",
		Category:    "logs",
		Description: "Lists available assistant session log files (with error counts) and recent in-memory turn snapshots.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"limit": {"type": "integer", "description": "Maximum number of session logs to return (default: 20)", "default": 20}
			}
		}`,
		PromptUsageTip:     "Call logs_list_sessions first to find session IDs, turn IDs, and which sessions recorded errors.",
		Risk:               tools.RiskLow,
		RequiredCapability: "fs_read",
	}
}

func (t *LogsListSessionsTool) Execute(_ context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args struct {
		Limit int `json:"limit"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	if args.Limit <= 0 {
		args.Limit = 20
	}

	sessions, err := listSessionLogFiles(t.logsDir, args.Limit)
	if err != nil {
		return toolError(fmt.Sprintf("logs_list_sessions failed: %v", err)), nil
	}

	payload := map[string]interface{}{
		"logs_dir": t.logsDir,
		"count":    len(sessions),
		"sessions": sessions,
	}
	if t.obs != nil {
		payload["active_session_id"] = t.obs.ActiveSessionID()
		payload["recent_turns"] = t.obs.ListSnapshots()
	}
	return toolJSON(payload)
}

// LogsReadSessionTool reads and filters lines from a session's operational log file.
type LogsReadSessionTool struct {
	logsDir string
	obs     LogObserverService
}

func NewLogsReadSessionTool(logsDir string, obs LogObserverService) *LogsReadSessionTool {
	return &LogsReadSessionTool{logsDir: logsDir, obs: obs}
}

func (t *LogsReadSessionTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "logs_read_session",
		Category:    "logs",
		Description: "Reads operational logs for a session (defaults to active or latest session) with optional error, event-type, or keyword filtering.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"session_id": {"type": "string", "description": "Session ID (or 'latest' / omit for active or most recent session)"},
				"filter": {"type": "string", "enum": ["all", "errors", "tools", "plans", "subtasks"], "default": "all", "description": "Preset category filter"},
				"search": {"type": "string", "description": "Case-insensitive substring filter"},
				"tail_lines": {"type": "integer", "description": "Maximum trailing lines to return (default: 120, max: 500)", "default": 120}
			}
		}`,
		PromptUsageTip:     "Use logs_read_session with filter='errors' or tail_lines=120 to inspect what happened during a session.",
		Risk:               tools.RiskLow,
		RequiredCapability: "fs_read",
	}
}

func (t *LogsReadSessionTool) Execute(_ context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args struct {
		SessionID string `json:"session_id"`
		Filter    string `json:"filter"`
		Search    string `json:"search"`
		TailLines int    `json:"tail_lines"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	tail := clampTailLines(args.TailLines)
	sessionID, path, err := resolveSessionLogFile(t.logsDir, t.obs, args.SessionID)
	if err != nil {
		return toolError(fmt.Sprintf("logs_read_session failed: %v", err)), nil
	}

	lines, totalLines, err := readFilteredLogLines(path, args.Filter, args.Search, tail)
	if err != nil {
		return toolError(fmt.Sprintf("logs_read_session failed: %v", err)), nil
	}
	return toolJSON(map[string]interface{}{
		"session_id":  sessionID,
		"file_path":   path,
		"total_lines": totalLines,
		"returned":    len(lines),
		"filter":      args.Filter,
		"lines":       lines,
	})
}

// LogsDiagnoseFailuresTool extracts failure markers and their preceding tool/subtask context.
type LogsDiagnoseFailuresTool struct {
	logsDir string
	obs     LogObserverService
}

func NewLogsDiagnoseFailuresTool(logsDir string, obs LogObserverService) *LogsDiagnoseFailuresTool {
	return &LogsDiagnoseFailuresTool{logsDir: logsDir, obs: obs}
}

func (t *LogsDiagnoseFailuresTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:        "logs_diagnose_failures",
		Category:    "logs",
		Description: "Scans a session's logs for failures, errors, and diagnostics, returning each failure with the preceding tool/subtask lines so the assistant can see where it went wrong.",
		ParameterSchema: `{
			"type": "object",
			"properties": {
				"session_id": {"type": "string", "description": "Session ID (or 'latest' / omit for active or most recent session)"},
				"max_failures": {"type": "integer", "description": "Maximum number of recent failures to return (default: 15)", "default": 15}
			}
		}`,
		PromptUsageTip:     "Call logs_diagnose_failures when asked why a task failed, where you messed up, or to self-diagnose recent errors.",
		Risk:               tools.RiskLow,
		RequiredCapability: "fs_read",
	}
}

func (t *LogsDiagnoseFailuresTool) Execute(_ context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args struct {
		SessionID   string `json:"session_id"`
		MaxFailures int    `json:"max_failures"`
	}
	if errRes := decodeArgs(argsJSON, &args); errRes != nil {
		return errRes, nil
	}
	if args.MaxFailures <= 0 {
		args.MaxFailures = 15
	}

	sessionID, path, err := resolveSessionLogFile(t.logsDir, t.obs, args.SessionID)
	if err != nil {
		return toolError(fmt.Sprintf("logs_diagnose_failures failed: %v", err)), nil
	}

	failures, err := extractFailureContexts(path, args.MaxFailures)
	if err != nil {
		return toolError(fmt.Sprintf("logs_diagnose_failures failed: %v", err)), nil
	}
	return toolJSON(map[string]interface{}{
		"session_id":    sessionID,
		"file_path":     path,
		"failure_count": len(failures),
		"failures":      failures,
	})
}

func listSessionLogFiles(logsDir string, limit int) ([]SessionLogSummary, error) {
	entries, err := os.ReadDir(logsDir)
	if os.IsNotExist(err) {
		return []SessionLogSummary{}, nil
	}
	if err != nil {
		return nil, err
	}

	var summaries []SessionLogSummary
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".log") {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			continue
		}
		fullPath := filepath.Join(logsDir, entry.Name())
		errCount, lastErr := countLogErrors(fullPath)
		summaries = append(summaries, SessionLogSummary{
			SessionID:  strings.TrimSuffix(entry.Name(), ".log"),
			FilePath:   fullPath,
			SizeBytes:  info.Size(),
			ModifiedAt: info.ModTime().UTC(),
			ErrorCount: errCount,
			LastError:  lastErr,
		})
	}
	sort.Slice(summaries, func(i, j int) bool {
		return summaries[i].ModifiedAt.After(summaries[j].ModifiedAt)
	})
	if len(summaries) > limit {
		summaries = summaries[:limit]
	}
	return summaries, nil
}

func resolveSessionLogFile(logsDir string, obs LogObserverService, requested string) (string, string, error) {
	clean := strings.TrimSpace(requested)
	if (clean == "" || strings.EqualFold(clean, "latest")) && obs != nil {
		if active := strings.TrimSpace(obs.ActiveSessionID()); active != "" {
			candidate := filepath.Join(logsDir, filepath.Base(active)+".log")
			if _, err := os.Stat(candidate); err == nil {
				return active, candidate, nil
			}
		}
	}
	if clean == "" || strings.EqualFold(clean, "latest") {
		files, err := listSessionLogFiles(logsDir, 1)
		if err != nil {
			return "", "", err
		}
		if len(files) == 0 {
			return "", "", fmt.Errorf("no session log files found in %q", logsDir)
		}
		return files[0].SessionID, files[0].FilePath, nil
	}

	safeName := filepath.Base(clean)
	if !strings.HasSuffix(safeName, ".log") {
		safeName += ".log"
	}
	fullPath := filepath.Join(logsDir, safeName)
	if _, err := os.Stat(fullPath); err != nil {
		return "", "", fmt.Errorf("session log %q not found: %w", clean, err)
	}
	return strings.TrimSuffix(safeName, ".log"), fullPath, nil
}

func readFilteredLogLines(path, filter, search string, tail int) ([]string, int, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, 0, err
	}
	defer f.Close()

	var matched []string
	total := 0
	scanner := bufio.NewScanner(f)
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scanner.Scan() {
		total++
		line := scanner.Text()
		if !matchesCategoryFilter(line, filter) {
			continue
		}
		if search != "" && !strings.Contains(strings.ToLower(line), strings.ToLower(search)) {
			continue
		}
		matched = append(matched, line)
	}
	if err := scanner.Err(); err != nil {
		return nil, total, err
	}
	if len(matched) > tail {
		matched = matched[len(matched)-tail:]
	}
	return matched, total, nil
}

func extractFailureContexts(path string, maxFailures int) ([]FailureContext, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	var allLines []string
	scanner := bufio.NewScanner(f)
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scanner.Scan() {
		allLines = append(allLines, scanner.Text())
	}
	if err := scanner.Err(); err != nil {
		return nil, err
	}

	var failures []FailureContext
	for idx, line := range allLines {
		if !isErrorLine(line) {
			continue
		}
		start := idx - 3
		if start < 0 {
			start = 0
		}
		var preceding []string
		for p := start; p < idx; p++ {
			if strings.TrimSpace(allLines[p]) != "" {
				preceding = append(preceding, allLines[p])
			}
		}
		failures = append(failures, FailureContext{
			LineNumber: idx + 1,
			Failure:    line,
			Preceding:  preceding,
		})
	}
	if len(failures) > maxFailures {
		failures = failures[len(failures)-maxFailures:]
	}
	return failures, nil
}

func countLogErrors(path string) (int, string) {
	f, err := os.Open(path)
	if err != nil {
		return 0, ""
	}
	defer f.Close()

	count := 0
	lastErr := ""
	scanner := bufio.NewScanner(f)
	scanner.Buffer(make([]byte, 0, 32*1024), 512*1024)
	for scanner.Scan() {
		line := scanner.Text()
		if isErrorLine(line) {
			count++
			lastErr = line
		}
	}
	return count, lastErr
}

func isErrorLine(line string) bool {
	upper := strings.ToUpper(line)
	return strings.Contains(upper, "[SUBTASK_FAILED]") ||
		strings.Contains(upper, "[PLAN_DIAGNOSTIC]") ||
		strings.Contains(upper, "[TURN_ERROR]") ||
		strings.Contains(upper, "[ERROR]") ||
		strings.Contains(upper, "SEVERITY: ERROR") ||
		strings.Contains(upper, "SEVERITY: CRITICAL") ||
		strings.Contains(upper, "ISERROR: TRUE")
}

func matchesCategoryFilter(line, filter string) bool {
	switch strings.ToLower(strings.TrimSpace(filter)) {
	case "", "all":
		return true
	case "errors":
		return isErrorLine(line)
	case "tools":
		return strings.Contains(line, "[TOOL_CALL]") || strings.Contains(line, "[TOOL_RESULT]")
	case "plans":
		return strings.Contains(line, "[PLAN_")
	case "subtasks":
		return strings.Contains(line, "[SUBTASK_")
	default:
		return strings.Contains(strings.ToUpper(line), strings.ToUpper(filter))
	}
}

func clampTailLines(n int) int {
	if n <= 0 {
		return defaultTailLines
	}
	if n > maxTailLines {
		return maxTailLines
	}
	return n
}
