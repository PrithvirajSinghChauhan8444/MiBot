"""History packaging and window trimming for worker ReAct loops.

Moved from ``react_engine`` privates (``_build_initial_messages``,
``_trim_messages_to_window``, inline window/truncation logic). Caps come
from ``config/context.json`` (worker section) unless overridden.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from src.context.context_models import ContextConfig, WorkerConfig


def _message_field(message: Any, field_name: str, default: Any = "") -> Any:
    """Reads a field from a dict message or an object with attributes."""
    if isinstance(message, dict):
        return message.get(field_name, default)
    return getattr(message, field_name, default)


def build_user_turn_message(
    content: str,
    attachments: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Constructs a user message, attaching multimodal specs only when present."""
    message: Dict[str, Any] = {"role": "user", "content": content}
    if attachments:
        message["attachments"] = list(attachments)
    return message


def shorten_context(
    history: List[Any],
    current_prompt: str,
    attachments: Optional[List[Dict[str, Any]]] = None,
    max_turns: Optional[int] = None,
    config: Optional[ContextConfig] = None,
) -> List[Dict[str, Any]]:
    """Packages prior history as one read-only reference user message.

    Keeps the newest ``recent_turn_count`` turns at ``recent_turn_max_chars``
    and older retained turns at ``older_turn_max_chars`` so follow-up
    references resolve without smaller models re-answering earlier turns.
    """
    worker_cfg = config.worker if config is not None else WorkerConfig()
    turn_count = max_turns if max_turns is not None else worker_cfg.history_turns
    if not history:
        return [build_user_turn_message(current_prompt, attachments)]

    recent = list(history)[-turn_count:]
    reference_lines: List[str] = []
    recent_cutoff = max(0, len(recent) - worker_cfg.recent_turn_count)
    for index, message in enumerate(recent):
        role = str(_message_field(message, "role", "unknown")).strip()
        content = str(_message_field(message, "content", "")).strip()
        attachment_note = _format_attachments_inline(_message_field(message, "attachments", None))
        if not content and not attachment_note:
            continue
        char_limit = (
            worker_cfg.recent_turn_max_chars if index >= recent_cutoff else worker_cfg.older_turn_max_chars
        )
        if len(content) > char_limit:
            content = content[: char_limit - 3] + "..."
        reference_lines.append(f"- [{role}]: {content}{attachment_note}")

    if not reference_lines:
        return [build_user_turn_message(current_prompt, attachments)]

    packaged_prompt = (
        "[Prior Conversation Reference — READ ONLY. Do NOT repeat, mimic, or re-answer "
        "previous turns. Use this context to resolve references for the Current Subtask below.]\n"
        + "\n".join(reference_lines)
        + "\n\n[Current Subtask — Break this into clear steps, work through them one at a time, verify as you go, checkpoint progress, then give a concise final answer.]\n"
        + current_prompt
    )
    return [build_user_turn_message(packaged_prompt, attachments)]


def _format_attachments_inline(raw_attachments: Any) -> str:
    """Formats historical attachment names for compact read-only reference."""
    if not isinstance(raw_attachments, list) or not raw_attachments:
        return ""
    names: List[str] = []
    for item in raw_attachments:
        if isinstance(item, dict):
            label = item.get("filename") or item.get("path") or item.get("url") or "attachment"
            names.append(str(label))
    return f" [attachments: {', '.join(names)}]" if names else ""


def resolve_message_window(raw_value: Any, config: Optional[ContextConfig] = None) -> int:
    """Resolves a ReAct window limit from a metadata override.

    Explicit overrides (e.g. research modes) win over the configured
    default; invalid values fall back to the default. Floored at the
    configured minimum so trimming never starves the loop.
    """
    worker_cfg = config.worker if config is not None else WorkerConfig()
    try:
        requested = int(raw_value)
    except (TypeError, ValueError):
        requested = worker_cfg.react_message_window
    return max(worker_cfg.react_min_message_window, requested)


def trim_message_window(
    messages: List[Dict[str, Any]],
    max_messages: Optional[int] = None,
    config: Optional[ContextConfig] = None,
) -> List[Dict[str, Any]]:
    """Keeps the first message plus the newest turn-aligned suffix.

    Never starts the retained tail on a ``tool`` message so assistant
    tool-call / tool-result pairs stay intact. Returns the same list
    object when already within the window (historical engine behavior).
    """
    limit = resolve_message_window(max_messages, config)
    if len(messages) <= limit:
        return messages

    tail_budget = max(1, limit - 1)
    start_idx = len(messages) - tail_budget
    while start_idx < len(messages) and messages[start_idx].get("role") == "tool":
        start_idx += 1

    if start_idx >= len(messages):
        return [messages[0]]
    return [messages[0]] + messages[start_idx:]


def truncate_tool_output(
    output: str,
    max_chars: Optional[int] = None,
    config: Optional[ContextConfig] = None,
) -> str:
    """Hard-caps one tool output, appending a targeted-slicing notice."""
    worker_cfg = config.worker if config is not None else WorkerConfig()
    cap = max_chars if max_chars is not None else worker_cfg.max_tool_output_chars
    if len(output) <= cap:
        return output
    return (
        output[:cap]
        + f"\n\n[Output truncated: exceeded {cap} characters limit. "
        "Use targeted file/data slicing to inspect specific portions.]"
    )
