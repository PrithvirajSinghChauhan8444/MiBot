"""Token-budgeted history packaging and ReAct window trimming.

Caps come from ``config/context.json`` (worker section) unless overridden.
History packaging uses token budgets with extractive compression of older
messages instead of character slicing, so prior topics/paths survive while
the total stays inside the model's context budget.
"""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from src.context.context_models import ContextConfig, WorkerConfig
from src.context.history_compression import (
    compress_history,
    format_compressed_history,
)
from src.context.token_budget import count_tokens, message_tokens, truncate_to_tokens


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

    Fits history inside ``worker.history_budget_tokens``: the preserved
    session snapshot is kept, the newest ``recent_turn_count`` messages get
    the larger token cap, older messages get the smaller cap, and any
    overflow is folded into an extractive compressed digest.
    """
    if not history:
        return [build_user_turn_message(current_prompt, attachments)]

    worker_cfg: WorkerConfig = config.worker if config is not None else WorkerConfig()
    max_messages = max_turns if max_turns is not None else worker_cfg.history_max_messages
    compressed = compress_history(
        history,
        budget_tokens=worker_cfg.history_budget_tokens,
        recent_count=worker_cfg.recent_turn_count,
        recent_max_tokens=worker_cfg.recent_turn_max_tokens,
        older_max_tokens=worker_cfg.older_turn_max_tokens,
        max_messages=max_messages,
    )
    reference_text = format_compressed_history(compressed)
    if not reference_text.strip():
        return [build_user_turn_message(current_prompt, attachments)]

    packaged_prompt = (
        "[Prior Conversation Reference — READ ONLY. Do NOT repeat, mimic, or re-answer "
        "previous turns. Use this context to resolve references for the Current Subtask below.]\n"
        + reference_text
        + "\n\n[Current Subtask — Break this into clear steps, work through them one at a time, "
        "verify as you go, checkpoint progress, then give a concise final answer.]\n"
        + current_prompt
    )
    return [build_user_turn_message(packaged_prompt, attachments)]


def resolve_message_window(raw_value: Any, config: Optional[ContextConfig] = None) -> int:
    """Resolves a ReAct message-window limit from metadata or config defaults."""
    worker_cfg = config.worker if config is not None else WorkerConfig()
    try:
        requested = int(raw_value)
    except (TypeError, ValueError):
        requested = worker_cfg.react_message_window
    return max(worker_cfg.react_min_message_window, requested)


def _trim_to_token_budget(messages: List[Dict[str, Any]], budget_tokens: int) -> List[Dict[str, Any]]:
    """Drops oldest turn-aligned messages after the first until tokens fit."""
    if len(messages) <= 1 or budget_tokens <= 0:
        return messages
    total = sum(message_tokens(m) for m in messages)
    if total <= budget_tokens:
        return messages
    start = len(messages) - 1
    used = message_tokens(messages[0]) + message_tokens(messages[start])
    while start - 1 > 0:
        candidate = message_tokens(messages[start - 1])
        if used + candidate > budget_tokens and start < len(messages):
            break
        start -= 1
        used += candidate
    while start < len(messages) and str(messages[start].get("role", "")) == "tool":
        start += 1
    if start >= len(messages):
        start = len(messages) - 1
    return [messages[0]] + messages[start:]


def trim_message_window(
    messages: List[Dict[str, Any]],
    max_messages: Optional[int] = None,
    config: Optional[ContextConfig] = None,
    max_tokens: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Keeps the first message plus the newest turn-aligned suffix.

    Enforces both the message-count safety window and the configured
    token budget (``worker.react_context_budget_tokens``). Never starts the
    retained tail on a ``tool`` message so tool-call/result pairs stay intact.
    """
    worker_cfg = config.worker if config is not None else WorkerConfig()
    limit = resolve_message_window(max_messages, config)
    trimmed = messages
    if len(trimmed) > limit:
        tail_budget = max(1, limit - 1)
        start_idx = len(trimmed) - tail_budget
        while start_idx < len(trimmed) and trimmed[start_idx].get("role") == "tool":
            start_idx += 1
        trimmed = [trimmed[0]] + (trimmed[start_idx:] if start_idx < len(trimmed) else [])
    budget = max_tokens if max_tokens is not None else worker_cfg.react_context_budget_tokens
    return _trim_to_token_budget(trimmed, budget)


def truncate_tool_output(
    output: str,
    max_tokens: Optional[int] = None,
    config: Optional[ContextConfig] = None,
) -> str:
    """Caps a single tool output at the configured token budget."""
    worker_cfg = config.worker if config is not None else WorkerConfig()
    cap = max_tokens if max_tokens is not None else worker_cfg.max_tool_output_tokens
    if cap <= 0 or count_tokens(output) <= cap:
        return output
    notice = (
        f"\n\n[Output truncated: exceeded {cap} tokens limit. "
        "Use targeted file/data slicing to inspect specific portions.]"
    )
    notice_tokens = count_tokens(notice)
    head_budget = max(1, cap - notice_tokens)
    clipped = truncate_to_tokens(output, head_budget, mode="head", suffix="")
    return clipped + notice
