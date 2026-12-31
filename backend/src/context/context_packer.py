"""Planner/worker/summarizer prompt packaging.

``build_planner_context`` extracts the ``ManagerAgent.plan`` assembly
(persona/env/profile/terminals/history/context + User Request) and adds
the spec invariants the old code lacked: trailing planner-window slicing
and current-prompt deduplication. Grounding strings are caller-supplied
(``context_grounding`` resolves them); history packaging for workers is
delegated to ``context_trimmer.shorten_context``.
"""

from __future__ import annotations

import json
from typing import Any, Dict, List, Mapping, Optional, Sequence

from src.context.context_models import (
    ContextConfig,
    PlannerPromptPayload,
    WorkerPromptPayload,
)
from src.context.context_trimmer import _message_field, shorten_context
from src.context.history_compression import compress_history, format_compressed_history


def validate_identifiers(session_id: str, turn_id: str) -> None:
    """Validates that session and turn identifiers are non-empty strings."""
    if not session_id or not session_id.strip():
        raise ValueError("session_id must be a non-empty string")
    if not turn_id or not turn_id.strip():
        raise ValueError("turn_id must be a non-empty string")


def build_turn_metadata(
    base_metadata: Optional[Dict[str, Any]],
    override_metadata: Optional[Dict[str, Any]],
    local_handlers: Optional[Dict[str, Any]],
) -> Any:
    """Merges turn metadata (override wins) and resolves local handlers.

    Returns a ``(metadata, handlers)`` tuple; handlers fall back to
    ``metadata["local_handlers"]`` when none were passed explicitly.
    """
    merged_metadata = dict(base_metadata or {})
    if override_metadata:
        merged_metadata.update(override_metadata)
    handlers = dict(local_handlers or {})
    if "local_handlers" in merged_metadata and not handlers:
        handlers = merged_metadata["local_handlers"]
    return merged_metadata, handlers


def format_history_attachments(raw_attachments: Any) -> str:
    """Formats historical attachment metadata as ``[attachments: ...]``."""
    if not isinstance(raw_attachments, list) or not raw_attachments:
        return ""
    names: List[str] = []
    for item in raw_attachments:
        if isinstance(item, dict):
            label = item.get("filename") or item.get("path") or item.get("url") or "attachment"
            names.append(str(label))
    return f" [attachments: {', '.join(names)}]" if names else ""


def _history_content(message: Any) -> str:
    return str(_message_field(message, "content", "")).strip()


def _drop_duplicate_current_prompt(
    history: Sequence[Any], goal: str, deduplicate: bool
) -> List[Any]:
    """Drops the trailing history message when it repeats the current goal."""
    messages = list(history)
    if deduplicate and goal and messages and _history_content(messages[-1]) == goal.strip():
        messages.pop()
    return messages


def build_planner_context(
    goal: str,
    context_data: Optional[Dict[str, Any]],
    hydrated_history: Sequence[Any],
    model_id: Optional[str] = None,
    config: Optional[ContextConfig] = None,
    system_prompt: str = "",
    persona_section: Optional[str] = None,
    runtime_environment: Optional[str] = None,
    core_profile: Optional[str] = None,
    active_terminals: Optional[str] = None,
) -> PlannerPromptPayload:
    """Assembles the planner user prompt ended by ``User Request: <goal>``.

    History is deduplicated (when configured) and sliced to the trailing
    planner window (1 snapshot + 9 raw with the default window of 10).
    ``model_id`` is accepted for call-site parity with the old manager
    (it informs the runtime-env block the caller built); it is not
    rendered here.
    """
    cfg = config or ContextConfig()
    clean_goal = (goal or "").strip()
    history = _drop_duplicate_current_prompt(
        hydrated_history or [], clean_goal, cfg.session.deduplicate_current_prompt
    )

    context_parts: List[str] = []
    if persona_section:
        context_parts.append(persona_section)
    if runtime_environment:
        context_parts.append(runtime_environment)
    if core_profile:
        context_parts.append(f"User Core Profile & Requirements:\n{core_profile}")
    if active_terminals:
        context_parts.append(active_terminals)
    if history:
        compressed = compress_history(
            history,
            budget_tokens=cfg.planner.history_budget_tokens,
            recent_count=cfg.worker.recent_turn_count,
            recent_max_tokens=cfg.worker.recent_turn_max_tokens,
            older_max_tokens=cfg.worker.older_turn_max_tokens,
            max_messages=cfg.planner.window_size or None,
        )
        history_text = format_compressed_history(compressed)
        if history_text:
            context_parts.append(f"Conversation History:\n{history_text}")
    if context_data:
        context_parts.append(f"Context: {json.dumps(context_data)}")

    user_prompt = f"User Request: {clean_goal}"
    if context_parts:
        user_prompt = f"{'\n\n'.join(context_parts)}\n\n{user_prompt}"
    return PlannerPromptPayload(system_prompt=system_prompt, user_prompt=user_prompt)


def build_worker_context(
    subtask_description: str,
    user_goal: str,
    dep_outputs: Optional[Mapping[str, str]],
    hydrated_history: Sequence[Any],
    attachments: Optional[List[Any]] = None,
    metadata: Optional[Dict[str, Any]] = None,
    *,
    session_id: str,
    turn_id: str,
    system_prompt: str = "",
    config: Optional[ContextConfig] = None,
) -> WorkerPromptPayload:
    """Packages a worker turn: subtask prompt + dependency inputs + history.

    Dependency blocks are emitted in sorted ID order (the Go controller's
    map iteration was nondeterministic). History packaging is delegated
    to ``shorten_context`` and exposed as ``initial_messages``.
    """
    validate_identifiers(session_id, turn_id)

    prompt_parts = [subtask_description]
    clean_goal = (user_goal or "").strip()
    if clean_goal and clean_goal.lower() != subtask_description.strip().lower():
        prompt_parts.append(f"Original User Request: {clean_goal}")
    if dep_outputs:
        dep_blocks = [f"[{dep_id} Result]:\n{dep_outputs[dep_id]}" for dep_id in sorted(dep_outputs)]
        prompt_parts.append(
            "--- Input from Prerequisite Subtasks ---\n" + "\n".join(dep_blocks)
        )
    assembled_prompt = "\n\n".join(prompt_parts)

    history_messages = list(hydrated_history or [])
    return WorkerPromptPayload(
        session_id=session_id.strip(),
        turn_id=turn_id.strip(),
        user_prompt=assembled_prompt,
        system_prompt=system_prompt,
        initial_messages=shorten_context(
            history_messages,
            assembled_prompt,
            attachments=list(attachments) if attachments else None,
            config=config,
        ),
        conversation_history=history_messages,
        attachments=list(attachments) if attachments else [],
        metadata=dict(metadata or {}),
    )


def build_summarizer_prompt(
    user_goal: str,
    subtasks: Sequence[Any],
    raw_accumulated: str = "",
) -> str:
    """Builds the terminal synthesis prompt from all subtask outcomes.

    Mirrors the Go controller's summarizer prompt (response_synthesis):
    summarizer subtasks themselves are excluded; with no textual results
    the accumulated raw output (or a success placeholder) is used.
    """
    header = f"User Primary Goal:\n{user_goal}\n\nExecution Results:\n"
    subtask_list = list(subtasks or [])
    if not subtask_list:
        if raw_accumulated and raw_accumulated.strip():
            return header + raw_accumulated + "\n"
        return header + "Tasks executed successfully with no textual output.\n"
    lines: List[str] = []
    for subtask in subtask_list:
        worker = str(_message_field(subtask, "worker", "")).strip()
        if worker.lower() == "summarizer":
            continue
        block = (
            f"- Subtask {_message_field(subtask, 'id', '')} (@{worker}): "
            f"{_message_field(subtask, 'description', '')}\n"
            f"  Status: {_message_field(subtask, 'status', '')}"
        )
        output = str(_message_field(subtask, "output", ""))
        if output:
            block += f"\n  Output: {output}"
        error = str(_message_field(subtask, "error", ""))
        if error:
            block += f"\n  Error: {error}"
        lines.append(block)
    return header + "\n".join(lines) + ("\n" if lines else "")
