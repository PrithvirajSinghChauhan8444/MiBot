"""Shared manager-consultation tool definition for specialist workers (GO_NATIVE via bridge)."""

from typing import List

from src.agents.contracts import ToolDefinition, ToolExecutionDomain

ASK_MANAGER_TOOL = ToolDefinition(
    name="ask_manager",
    category="manager",
    description=(
        "Ask the Manager Agent (the Layer 2 planner) for guidance when you are blocked: "
        "missing information, an unclear or out-of-scope subtask, or a capability you do not have. "
        "The manager replies with revised planning guidance for your subtask. "
        "Include what you already tried in 'context'. Use sparingly — at most once per blocker."
    ),
    risk="LOW",
    execution_domain=ToolExecutionDomain.GO_NATIVE,
    prompt_usage_tip=(
        "Call ask_manager instead of guessing or abandoning the subtask when blocked; "
        "then follow the manager's guidance within your assigned subtask."
    ),
    parameters={
        "type": "object",
        "properties": {
            "question": {
                "type": "string",
                "description": "The specific question or blocker for the manager (e.g. 'Which of the two files should I edit?', 'This subtask needs browser automation I don't have')",
            },
            "context": {
                "type": "string",
                "description": "What you already tried and any relevant findings, error messages, or partial results",
            },
        },
        "required": ["question"],
    },
)

MANAGER_TOOLS: List[ToolDefinition] = [ASK_MANAGER_TOOL]
