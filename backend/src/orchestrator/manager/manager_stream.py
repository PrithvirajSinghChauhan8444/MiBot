"""Single-call streaming Manager contract: direct chat reply or task-plan tool call."""

from __future__ import annotations

import inspect
import json
import sys
from typing import Any, Callable, Dict, List, Optional

from src.models.factory import ModelFactory
from src.telemetry.manager_telemetry import emit_sidecar_if_configured
from src.telemetry.model_call_instrumentation import (
    ModelCallContext,
    instrument_stream_chat,
    resolve_provider,
    resolve_requested_model,
)
from src.telemetry.telemetry_recorder import CollectingRecorder, NullRecorder

SUBMIT_TASK_PLAN_TOOL_NAME = "submit_task_plan"

LEGACY_PLAN_JSON_INSTRUCTION = (
    "Respond ONLY with a raw, valid JSON object matching the Task Plan Schema above "
    "(no markdown fences, no preamble, no postscript; start with `{` and end with `}`)."
)

STREAM_RESPONSE_INSTRUCTION = (
    "\n\n## Streaming Response Contract\n"
    "- answer directly in plain text ONLY when the request is purely conversational (greetings, chat, "
    "jokes, opinions, acknowledgements) or a self-contained explanation/reasoning you can give "
    "accurately from the provided context, with no tools, files, devices, schedules, memory/accounts, "
    "lookups, or external actions needed. Route anything requiring real-world/current facts, local "
    "state, personal data, or an action to a worker; when unsure, route.\n"
    "- User profile/memory is historical context, not live state: current location, time, file "
    "existence, running processes, unread mail, calendar, and device state must be verified live.\n"
    "- If genuinely ambiguous or risky, ask ONE concise clarifying question as a direct reply "
    "(no tool call). Otherwise act from context.\n"
    "- If the request requires any tool, filesystem/device action, external lookup, or specialist worker, "
    "first write ONE short future-tense acknowledgement sentence telling the user what you are about to do. "
    "You MUST then call `submit_task_plan` in the same response—never stop after the acknowledgement and "
    "never claim the action is complete or invent results.\n"
    "- Never output raw JSON or a TaskPlan as plain text; planning output must be the "
    "`submit_task_plan` tool call.\n"
    "- If no enabled worker can perform the request, reply directly in plain text explaining which "
    "capability is missing; do not call `submit_task_plan` with an empty or placeholder list.\n"
    "- Never call `submit_task_plan` with an empty or placeholder subtask list for casual chat; answer directly instead.\n"
    "- Never answer with a bare completion token such as `completed successfully` or `done`.\n"
    "- Speak as one assistant. Named workers may be mentioned naturally when helpful, but never expose "
    "internal subtask IDs, tool schemas, or raw plan scaffolding. Reply in the user's language and script, "
    "and match their tone.\n"
)

SUBMIT_TASK_PLAN_TOOL: Dict[str, Any] = {
    "type": "function",
    "function": {
        "name": SUBMIT_TASK_PLAN_TOOL_NAME,
        "description": (
            "Submit a task plan when the user request needs tools, system actions, or specialist workers. "
            "Write a short user-facing acknowledgement sentence before calling this tool."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "primary_goal": {"type": "string", "description": "Concise restatement of the user goal"},
                "subtasks": {
                    "type": "array",
                    "minItems": 1,
                    "items": {
                        "type": "object",
                        "properties": {
                            "id": {"type": "string"},
                            "description": {"type": "string"},
                            "assigned_worker": {"type": "string"},
                            "depends_on": {"type": "array", "items": {"type": "string"}},
                            "confidence_score": {"type": "number"},
                            "confidence_reason": {"type": "string"},
                            "entity_reference": {
                                "anyOf": [
                                    {"type": "string"},
                                    {"type": "array", "items": {"type": "string"}},
                                    {"type": "null"},
                                ]
                            },
                        },
                        "required": ["description", "assigned_worker"],
                    },
                },
            },
            "required": ["primary_goal", "subtasks"],
        },
    },
}


def build_stream_system_prompt(base_prompt: str) -> str:
    """Appends the streaming manager response contract to the base manager prompt."""
    return f"{base_prompt}{STREAM_RESPONSE_INSTRUCTION}"


def build_stream_messages(user_content: str, attachments: Optional[List[Any]]) -> List[Dict[str, Any]]:
    """Builds the single user message passed to the manager streaming call."""
    message: Dict[str, Any] = {"role": "user", "content": user_content}
    if attachments:
        message["attachments"] = list(attachments)
    return [message]


def build_legacy_system_prompt(base_prompt: str) -> str:
    """Appends raw JSON requirement for legacy ManagerAgent.plan callers."""
    return f"{base_prompt}\n\n{LEGACY_PLAN_JSON_INSTRUCTION}"


def parse_submit_task_plan_arguments(arguments_json: str) -> Dict[str, Any]:
    """Parses the internal submit_task_plan tool arguments safely."""
    try:
        parsed = json.loads(arguments_json or "{}")
    except json.JSONDecodeError as exc:
        raise ValueError(f"invalid submit_task_plan arguments: {exc}") from exc
    if not isinstance(parsed, dict):
        raise ValueError("submit_task_plan arguments must be a JSON object")
    return parsed


async def notify_text(on_text: Callable[[str], Any], delta: str) -> None:
    """Invokes sync or async text callbacks so bridge streaming stays ordered."""
    result = on_text(delta)
    if inspect.isawaitable(result):
        await result


async def _collect_stream(stream: Any, on_text: Callable[[str], Any]) -> tuple[List[str], Optional[Dict[str, Any]]]:
    text_parts: List[str] = []
    plan_arguments: Optional[Dict[str, Any]] = None
    async for chunk in stream:
        delta = getattr(chunk, "text_delta", None)
        if delta:
            text_parts.append(delta)
            await notify_text(on_text, delta)
        for tool_call in getattr(chunk, "tool_calls", None) or []:
            if tool_call.tool_name == SUBMIT_TASK_PLAN_TOOL_NAME:
                candidate = parse_submit_task_plan_arguments(tool_call.arguments_json)
                if isinstance(candidate.get("subtasks"), list) and candidate["subtasks"]:
                    plan_arguments = candidate
    return text_parts, plan_arguments


async def _stream_direct_fallback(
    client: Any,
    system_prompt: str,
    messages: List[Dict[str, Any]],
    active_recorder: Any,
    call_context: ModelCallContext,
    on_text: Callable[[str], Any],
) -> List[str]:
    direct_prompt = (
        f"{system_prompt}\n\nReply directly to the user's message in plain text now. "
        "Do not call any tools and do not create a task plan."
    )
    stream = instrument_stream_chat(
        lambda: client.stream_chat(system_prompt=direct_prompt, messages=messages, tools=None),
        client,
        active_recorder,
        call_context,
    )
    text_parts, _ = await _collect_stream(stream, on_text)
    return text_parts


async def run_stream_response(
    manager: Any,
    *,
    goal: str,
    context_data: Optional[Dict[str, Any]],
    conversation_history: Optional[List[Dict[str, Any]]],
    attachments: Optional[List[Dict[str, Any]]],
    telemetry_recorder: Optional[Any],
    session_id: str,
    turn_id: str,
    trace_id: str,
    on_text: Callable[[str], Any],
    client: Optional[Any] = None,
    stream_system_prompt: Optional[str] = None,
    user_content: Optional[str] = None,
) -> Dict[str, Any]:
    """Runs one streaming manager call and returns either a plan or a direct reply."""
    if user_content is None:
        user_content = manager.build_stream_user_content(
            goal=goal,
            context_data=context_data,
            conversation_history=conversation_history,
            attachments=attachments,
        )
    if client is None:
        client = ModelFactory.get_client(
            model_id=manager.model_id,
            temperature=manager.temperature,
            **manager.model_client_kwargs(),
        )
    sidecar_recorder = CollectingRecorder() if telemetry_recorder is None else None
    active_recorder = telemetry_recorder or sidecar_recorder or NullRecorder()
    call_context = ModelCallContext(
        agent="manager",
        session_id=session_id,
        turn_id=turn_id,
        trace_id=trace_id,
        provider=resolve_provider(client),
        requested_model=resolve_requested_model(client),
        component="manager",
        operation="planning",
    )

    if stream_system_prompt is None:
        stream_system_prompt = build_stream_system_prompt(manager.build_stream_system_prompt())
    messages = build_stream_messages(user_content, attachments)
    try:
        stream = instrument_stream_chat(
            lambda: client.stream_chat(
                system_prompt=stream_system_prompt,
                messages=messages,
                tools=[SUBMIT_TASK_PLAN_TOOL],
            ),
            client,
            active_recorder,
            call_context,
        )
        text_parts, plan_arguments = await _collect_stream(stream, on_text)
        if plan_arguments is not None:
            plan = manager._normalize_plan(plan_arguments, goal)
            return {"kind": "plan", "plan": plan}
        reply = "".join(text_parts).strip()
        if not reply:
            text_parts = await _stream_direct_fallback(
                client, stream_system_prompt, messages, active_recorder, call_context, on_text
            )
            reply = "".join(text_parts).strip()
    finally:
        if sidecar_recorder is not None:
            emit_sidecar_if_configured(sidecar_recorder)

    if reply:
        return {"kind": "reply", "reply": reply}
    raise ValueError(f"Manager LLM ({manager.model_id}) returned neither a reply nor submit_task_plan")


def emit_stream_line(payload: Dict[str, Any]) -> None:
    """Writes one NDJSON line to stdout and flushes for live Go consumption."""
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()
