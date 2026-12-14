"""Shared Go-native self-diagnostic log inspection tool definitions for specialist agents."""

from typing import List

from src.agents.contracts import ToolDefinition, ToolExecutionDomain


LOG_TOOLS: List[ToolDefinition] = [
    ToolDefinition(
        name="logs_list_sessions",
        category="logs",
        description="Lists available assistant session log files (with error counts) and recent in-memory turn snapshots.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        prompt_usage_tip="Call logs_list_sessions first to find session IDs, turn IDs, and which sessions recorded errors.",
        parameters={
            "type": "object",
            "properties": {
                "limit": {"type": "integer", "description": "Maximum number of session logs to return (default: 20)", "default": 20},
            },
        },
    ),
    ToolDefinition(
        name="logs_read_session",
        category="logs",
        description="Reads operational logs for a session (defaults to active or latest session) with optional error, event-type, or keyword filtering.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        prompt_usage_tip="Use logs_read_session with filter='errors' or tail_lines=120 to inspect what happened during a session.",
        parameters={
            "type": "object",
            "properties": {
                "session_id": {"type": "string", "description": "Session ID (or 'latest' / omit for active or most recent session)"},
                "filter": {"type": "string", "enum": ["all", "errors", "tools", "plans", "subtasks"], "default": "all"},
                "search": {"type": "string", "description": "Case-insensitive substring filter"},
                "tail_lines": {"type": "integer", "description": "Maximum trailing lines to return (default: 120, max: 500)", "default": 120},
            },
        },
    ),
    ToolDefinition(
        name="logs_read_turn",
        category="logs",
        description="Retrieves structured operational logs (severity, component, message, timestamp) for a specific turn_id.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        prompt_usage_tip="Use logs_read_turn to inspect detailed structured logs for a specific turn_id.",
        parameters={
            "type": "object",
            "properties": {
                "turn_id": {"type": "string", "description": "Turn ID to inspect"},
                "errors_only": {"type": "boolean", "default": False, "description": "Only return warn/error/critical entries"},
            },
            "required": ["turn_id"],
        },
    ),
    ToolDefinition(
        name="logs_diagnose_failures",
        category="logs",
        description="Scans a session's logs for failures, errors, and diagnostics, returning each failure with the preceding tool/subtask lines so the assistant can see where it went wrong.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        prompt_usage_tip="Call logs_diagnose_failures when asked why a task failed, where you messed up, or to self-diagnose recent errors.",
        parameters={
            "type": "object",
            "properties": {
                "session_id": {"type": "string", "description": "Session ID (or 'latest' / omit for active or most recent session)"},
                "max_failures": {"type": "integer", "description": "Maximum number of recent failures to return (default: 15)", "default": 15},
            },
        },
    ),
]
