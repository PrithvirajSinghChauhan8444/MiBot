package catalog

import (
	"strings"

	"assistant/src/scheduler/model"
)

// BuiltinFunctions returns the catalog of configurable building-block functions
// that the assistant can group into custom scheduler scripts.
func BuiltinFunctions() []model.ScriptFunctionSpec {
	return []model.ScriptFunctionSpec{
		{
			Name:        "check_unread_mail",
			Category:    "workspace",
			Description: "Checks Gmail for unread messages matching an optional query.",
			Parameters: map[string]model.FunctionParamSpec{
				"query":       {Type: "string", Default: "is:unread", Description: "Gmail search query"},
				"max_results": {Type: "integer", Default: 10, Description: "Maximum number of unread messages to fetch"},
			},
			Example: map[string]interface{}{"query": "is:unread", "max_results": 5},
		},
		{
			Name:        "check_calendar_events",
			Category:    "workspace",
			Description: "Lists upcoming Google Calendar events within a time window.",
			Parameters: map[string]model.FunctionParamSpec{
				"hours_ahead": {Type: "integer", Default: 24, Description: "Lookahead window in hours"},
				"max_results": {Type: "integer", Default: 10, Description: "Maximum number of events to return"},
			},
			Example: map[string]interface{}{"hours_ahead": 12, "max_results": 5},
		},
		{
			Name:        "check_tasks",
			Category:    "workspace",
			Description: "Lists Google Tasks to check pending or due items.",
			Parameters: map[string]model.FunctionParamSpec{
				"include_completed": {Type: "boolean", Default: false, Description: "Include completed tasks"},
				"max_results":       {Type: "integer", Default: 20, Description: "Maximum number of tasks"},
			},
			Example: map[string]interface{}{"include_completed": false, "max_results": 10},
		},
		{
			Name:        "check_classroom",
			Category:    "workspace",
			Description: "Checks Google Classroom courses or assignments.",
			Parameters: map[string]model.FunctionParamSpec{
				"course_id": {Type: "string", Description: "Optional Google Classroom course ID"},
			},
		},
		{
			Name:        "send_toast",
			Category:    "notify",
			Description: "Sends a native desktop toast notification with optional chime.",
			Parameters: map[string]model.FunctionParamSpec{
				"title":      {Type: "string", Default: "Scheduler Alert", Description: "Notification title"},
				"message":    {Type: "string", Default: "{{prev.output}}", Description: "Notification body (supports {{prev.output}}, {{vars.*}}, {{event.payload.*}})"},
				"urgency":    {Type: "string", Default: "normal", Enum: []string{"low", "normal", "critical"}, Description: "Notification urgency"},
				"play_chime": {Type: "boolean", Default: false, Description: "Play an audible chime"},
			},
			Example: map[string]interface{}{"title": "New Mail", "message": "{{prev.output}}", "play_chime": true},
		},
		{
			Name:        "ring_alarm",
			Category:    "notify",
			Description: "Triggers an audible alarm alert with optional TTS spoken message.",
			Parameters: map[string]model.FunctionParamSpec{
				"label":         {Type: "string", Required: true, Description: "Short alarm label"},
				"message":       {Type: "string", Default: "{{prev.output}}", Description: "Alarm message"},
				"speak_text":    {Type: "string", Description: "Optional text to speak aloud"},
				"sound_enabled": {Type: "boolean", Default: true, Description: "Play alarm chime"},
				"speak_enabled": {Type: "boolean", Default: false, Description: "Speak alert aloud"},
			},
			Example: map[string]interface{}{"label": "Build Ready", "message": "{{prev.output}}", "sound_enabled": true},
		},
		{
			Name:        "run_agent_prompt",
			Category:    "agent",
			Description: "Dispatches a targeted prompt to a specialist AI worker agent.",
			Parameters: map[string]model.FunctionParamSpec{
				"prompt":       {Type: "string", Required: true, Description: "Prompt to execute (supports template placeholders)"},
				"target_agent": {Type: "string", Default: "productivity", Description: "Target worker agent (productivity, system, research, auto)"},
			},
			Example: map[string]interface{}{"prompt": "Summarize these emails: {{prev.output}}", "target_agent": "productivity"},
		},
		{
			Name:        "summarize_text",
			Category:    "agent",
			Description: "Summarizes text from a previous step into concise bullet points.",
			Parameters: map[string]model.FunctionParamSpec{
				"text":         {Type: "string", Default: "{{prev.output}}", Description: "Text to summarize"},
				"max_bullets":  {Type: "integer", Default: 3, Description: "Maximum bullet points"},
				"target_agent": {Type: "string", Default: "productivity", Description: "Worker agent to perform summarization"},
			},
			Example: map[string]interface{}{"text": "{{prev.output}}", "max_bullets": 3},
		},
		{
			Name:        "run_command",
			Category:    "system",
			Description: "Executes a system shell command via the native sys_exec tool.",
			Parameters: map[string]model.FunctionParamSpec{
				"command":     {Type: "string", Required: true, Description: "Command string to execute"},
				"working_dir": {Type: "string", Description: "Optional working directory"},
			},
			Example: map[string]interface{}{"command": "git status -s"},
		},
		{
			Name:        "read_file",
			Category:    "system",
			Description: "Reads the contents of a local file via fs_read.",
			Parameters: map[string]model.FunctionParamSpec{
				"path": {Type: "string", Required: true, Description: "File path to read"},
			},
		},
		{
			Name:        "write_file",
			Category:    "system",
			Description: "Writes or appends text content to a local file via fs_write.",
			Parameters: map[string]model.FunctionParamSpec{
				"path":    {Type: "string", Required: true, Description: "Target file path"},
				"content": {Type: "string", Required: true, Description: "Text content to write"},
				"append":  {Type: "boolean", Default: false, Description: "Append instead of overwriting"},
			},
		},
		{
			Name:        "http_request",
			Category:    "network",
			Description: "Performs an HTTP request (GET/POST/PUT/DELETE) and returns the response status and body.",
			Parameters: map[string]model.FunctionParamSpec{
				"url":             {Type: "string", Required: true, Description: "Target HTTP/HTTPS URL"},
				"method":          {Type: "string", Default: "GET", Enum: []string{"GET", "POST", "PUT", "DELETE"}, Description: "HTTP method"},
				"body":            {Type: "string", Description: "Optional request body"},
				"timeout_seconds": {Type: "integer", Default: 15, Description: "Request timeout in seconds (1-60)"},
			},
			Example: map[string]interface{}{"url": "https://httpbin.org/get", "method": "GET"},
		},
		{
			Name:        "condition_check",
			Category:    "control",
			Description: "Evaluates a condition on step output or variables and controls whether the script continues or stops.",
			Parameters: map[string]model.FunctionParamSpec{
				"input":    {Type: "string", Default: "{{prev.output}}", Description: "Value to inspect"},
				"operator": {Type: "string", Default: "not_empty", Enum: []string{"not_empty", "empty", "contains", "not_contains", "equals", "regex"}, Description: "Comparison operator"},
				"value":    {Type: "string", Description: "Comparison target for contains, not_contains, equals, or regex"},
				"on_false": {Type: "string", Default: "stop", Enum: []string{"stop", "continue", "fail"}, Description: "Action when condition is false"},
			},
			Example: map[string]interface{}{"input": "{{prev.output}}", "operator": "not_empty", "on_false": "stop"},
		},
		{
			Name:        "set_variable",
			Category:    "control",
			Description: "Stores a value in a named script variable for later steps ({{vars.<name>}}).",
			Parameters: map[string]model.FunctionParamSpec{
				"name":  {Type: "string", Required: true, Description: "Variable name"},
				"value": {Type: "string", Required: true, Description: "Variable value (supports template placeholders)"},
			},
		},
		{
			Name:        "format_message",
			Category:    "control",
			Description: "Formats a text template using previous step outputs, variables, and event payload values.",
			Parameters: map[string]model.FunctionParamSpec{
				"template": {Type: "string", Required: true, Description: "Template string with {{...}} placeholders"},
			},
		},
		{
			Name:        "delay",
			Category:    "control",
			Description: "Pauses script execution for a bounded number of seconds (1-300).",
			Parameters: map[string]model.FunctionParamSpec{
				"seconds": {Type: "integer", Required: true, Description: "Delay duration in seconds (1-300)"},
			},
		},
	}
}

// IsKnownFunction reports whether name is a registered built-in scheduler script function.
func IsKnownFunction(name string) bool {
	clean := strings.ToLower(strings.TrimSpace(name))
	for _, fn := range BuiltinFunctions() {
		if fn.Name == clean {
			return true
		}
	}
	return false
}
