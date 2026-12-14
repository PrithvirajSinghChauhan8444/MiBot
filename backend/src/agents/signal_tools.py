"""Shared Go-native system signal and signal-task tool definitions for specialist agents."""

from typing import List

from src.agents.contracts import ToolDefinition, ToolExecutionDomain


SIGNAL_TOOLS: List[ToolDefinition] = [
    ToolDefinition(
        name="signal_task_create",
        category="signals",
        description="Subscribes a custom autonomous assistant task to a system lifecycle signal (e.g. 'assistant.startup', 'desktop.screen_unlock', 'mail.received') or any custom signal.",
        risk="MEDIUM",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        prompt_usage_tip="Use signal_task_create when the user wants the assistant to automatically perform any task on startup or on a system/custom signal (e.g. setting volume to 50% on startup).",
        parameters={
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Short task name (e.g. 'Startup Volume 50%')"},
                "description": {"type": "string", "description": "Optional details"},
                "signal": {"type": "string", "description": "Signal name (e.g. 'assistant.startup', 'assistant.shutdown', 'desktop.screen_unlock', 'mail.received', or any custom signal)"},
                "filter": {"type": "object", "description": "Optional key-value filter matched against signal payload"},
                "task_prompt": {"type": "string", "description": "Natural-language task assigned to the assistant when the signal fires"},
                "target_agent": {"type": "string", "description": "Optional target worker ('system', 'productivity', 'research', or 'auto')"},
                "notify_mode": {"type": "string", "enum": ["always", "on_error", "never"], "default": "on_error"},
                "one_shot": {"type": "boolean", "default": False},
            },
            "required": ["name", "signal", "task_prompt"],
        },
    ),
    ToolDefinition(
        name="signal_task_list",
        category="signals",
        description="Lists registered signal-triggered assistant tasks along with the assistant's live runtime state.",
        risk="LOW",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        prompt_usage_tip="Call signal_task_list to inspect existing signal-driven tasks and live assistant state.",
        parameters={
            "type": "object",
            "properties": {
                "signal": {"type": "string", "description": "Optional signal name filter"},
            },
        },
    ),
    ToolDefinition(
        name="signal_task_update",
        category="signals",
        description="Updates an existing signal task (enable/disable, change signal, filter, or task_prompt).",
        risk="MEDIUM",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        prompt_usage_tip="Use signal_task_update to modify or enable/disable an existing signal task by ID.",
        parameters={
            "type": "object",
            "properties": {
                "id": {"type": "string"},
                "name": {"type": "string"},
                "description": {"type": "string"},
                "signal": {"type": "string"},
                "filter": {"type": "object"},
                "task_prompt": {"type": "string"},
                "target_agent": {"type": "string"},
                "notify_mode": {"type": "string", "enum": ["always", "on_error", "never"]},
                "enabled": {"type": "boolean"},
                "one_shot": {"type": "boolean"},
            },
            "required": ["id"],
        },
    ),
    ToolDefinition(
        name="signal_task_delete",
        category="signals",
        description="Deletes a signal-triggered assistant task by ID.",
        risk="MEDIUM",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        prompt_usage_tip="Use signal_task_delete to remove a signal task by ID.",
        parameters={
            "type": "object",
            "properties": {
                "id": {"type": "string"},
            },
            "required": ["id"],
        },
    ),
    ToolDefinition(
        name="signal_emit",
        category="signals",
        description="Emits a named signal (with optional payload) so the signal dispatcher assigns matching custom tasks to the assistant.",
        risk="MEDIUM",
        execution_domain=ToolExecutionDomain.GO_NATIVE,
        prompt_usage_tip="Use signal_emit to fire a custom signal and trigger subscribed assistant tasks.",
        parameters={
            "type": "object",
            "properties": {
                "signal": {"type": "string", "description": "Signal name to emit"},
                "source": {"type": "string", "description": "Optional signal source identifier"},
                "payload": {"type": "object", "description": "Optional key-value payload"},
            },
            "required": ["signal"],
        },
    ),
]
