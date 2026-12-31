"""Token-budgeted conversation history compression.

Selects the newest messages that fit a token budget, caps oversized messages
by preserving their head and tail, keeps the preserved session snapshot
separate and always visible, and folds older omitted messages into a compact
extractive digest so earlier topics/paths still survive compression.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Sequence

from src.context.token_budget import count_tokens, message_tokens, truncate_to_tokens

SNAPSHOT_PREFIX = "[PRESERVED SESSION CONTEXT]"
_DIGEST_ENTRY_TOKENS = 32
_FRAME_OVERHEAD = 4


@dataclass
class HistoryCompressionResult:
    """Outcome of fitting history into a token budget."""

    snapshot: str = ""
    selected: List[Dict[str, Any]] = field(default_factory=list)
    omitted_count: int = 0
    digest: str = ""
    raw_tokens: int = 0
    digest_tokens: int = 0

    def total_tokens(self) -> int:
        return count_tokens(self.snapshot) + self.raw_tokens + self.digest_tokens


def _field(message: Any, name: str, default: Any = "") -> Any:
    if isinstance(message, dict):
        return message.get(name, default)
    return getattr(message, name, default)


def _normalize_message(message: Any) -> Dict[str, Any]:
    entry: Dict[str, Any] = {
        "role": str(_field(message, "role", "user") or "user"),
        "content": str(_field(message, "content", "") or ""),
    }
    attachments = _field(message, "attachments", None)
    if attachments:
        entry["attachments"] = list(attachments)
    return entry


def is_snapshot_message(message: Any) -> bool:
    """True for the persisted ``[PRESERVED SESSION CONTEXT]`` block."""
    role = str(_field(message, "role", "") or "").strip().lower()
    content = str(_field(message, "content", "") or "").lstrip()
    return role == "system" or content.startswith(SNAPSHOT_PREFIX)


def format_attachments_note(attachments: Any) -> str:
    """Formats attachment metadata into a compact ``[attachments: ...]`` note."""
    if not isinstance(attachments, list) or not attachments:
        return ""
    names: List[str] = []
    for item in attachments:
        if isinstance(item, dict):
            label = item.get("filename") or item.get("path") or item.get("url") or "attachment"
        else:
            label = str(item)
        names.append(str(label))
    return f" [attachments: {', '.join(names)}]" if names else ""


def _format_entry(message: Dict[str, Any]) -> str:
    return f"[{message['role']}] {message['content']}{format_attachments_note(message.get('attachments'))}".rstrip()


def _truncate_message(message: Dict[str, Any], max_tokens: int) -> Dict[str, Any]:
    """Returns a copy with content fitted to ``max_tokens`` (head+tail preserved)."""
    if max_tokens <= 0:
        return {"role": message["role"], "content": "", **({"attachments": message["attachments"]} if message.get("attachments") else {})}
    available = max(1, max_tokens)
    text = message["content"]
    note = format_attachments_note(message.get("attachments"))
    if note and count_tokens(note) < available:
        available = max(1, available - count_tokens(note))
    else:
        note = ""
    clipped = truncate_to_tokens(text, available, mode="head_tail")
    if note and clipped:
        clipped = f"{clipped}{note}" if note not in clipped else clipped
    elif note:
        clipped = note.strip()
    entry: Dict[str, Any] = {"role": message["role"], "content": clipped}
    if message.get("attachments") and note:
        entry["attachments"] = message["attachments"]
    return entry


def _build_digest(omitted: Sequence[Dict[str, Any]], budget_tokens: int) -> str:
    """Builds a chronological extractive digest of omitted messages."""
    if not omitted or budget_tokens <= 0:
        return ""
    selected: List[str] = []
    used = 0
    # Prefer the newest omitted messages (closest to the active window).
    for message in reversed(omitted):
        line = _format_entry(message)
        if not line.strip():
            continue
        clipped = truncate_to_tokens(line, min(_DIGEST_ENTRY_TOKENS, max(8, budget_tokens - used)))
        cost = count_tokens(clipped) + 1
        if used + cost > budget_tokens:
            if selected:
                break
            clipped = truncate_to_tokens(line, max(1, budget_tokens))
            cost = count_tokens(clipped)
        selected.append(clipped)
        used += cost
        if used >= budget_tokens:
            break
    if not selected:
        return ""
    selected.reverse()
    return "\n".join(f"- {line}" for line in selected)


def compress_history(
    history: Optional[Sequence[Any]],
    *,
    budget_tokens: int,
    recent_count: int = 2,
    recent_max_tokens: int = 220,
    older_max_tokens: int = 80,
    max_messages: Optional[int] = None,
) -> HistoryCompressionResult:
    """Fits history into ``budget_tokens`` with snapshot + recent + digest."""
    entries = [_normalize_message(item) for item in (history or [])]
    snapshots = [entry for entry in entries if is_snapshot_message(entry)]
    conversation = [entry for entry in entries if not is_snapshot_message(entry)]
    snapshot_text = "\n\n".join(entry["content"] for entry in snapshots if entry["content"].strip())

    if not conversation:
        snap = truncate_to_tokens(snapshot_text, budget_tokens, mode="head_tail") if snapshot_text else ""
        return HistoryCompressionResult(snapshot=snap, digest_tokens=0, raw_tokens=0)

    if max_messages is not None and max_messages > 0 and len(conversation) > max_messages:
        candidates = conversation[-max_messages:]
    else:
        candidates = list(conversation)

    if budget_tokens <= 0:
        return HistoryCompressionResult(
            snapshot=snapshot_text,
            omitted_count=len(conversation),
            digest="",
        )

    snapshot = truncate_to_tokens(snapshot_text, max(1, budget_tokens // 3), mode="head_tail") if snapshot_text else ""
    remaining = max(0, budget_tokens - count_tokens(snapshot))

    def _select(raw_budget: int) -> tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        picked_rev: List[Dict[str, Any]] = []
        used = 0
        for offset, message in enumerate(reversed(candidates)):
            cap = recent_max_tokens if offset < max(1, recent_count) else older_max_tokens
            fitted = _truncate_message(message, cap)
            cost = message_tokens(fitted, overhead=_FRAME_OVERHEAD)
            if used + cost > raw_budget:
                break
            picked_rev.append(fitted)
            used += cost
        picked = list(reversed(picked_rev))
        kept_count = len(picked)
        omitted = conversation[: len(conversation) - kept_count] if kept_count else list(conversation)
        return picked, omitted

    selected, omitted = _select(remaining)
    if omitted:
        reserve = min(160, max(24, remaining // 5))
        selected, omitted = _select(max(0, remaining - reserve))
        digest = _build_digest(omitted, min(reserve, max(0, remaining - sum(message_tokens(m) for m in selected))))
    else:
        digest = ""

    raw_tokens = sum(message_tokens(m) for m in selected)
    digest_tokens = count_tokens(digest)
    return HistoryCompressionResult(
        snapshot=snapshot,
        selected=selected,
        omitted_count=len(omitted),
        digest=digest,
        raw_tokens=raw_tokens,
        digest_tokens=digest_tokens,
    )


def format_compressed_history(
    result: HistoryCompressionResult,
    *,
    include_snapshot_header: bool = False,
) -> str:
    """Renders a compression result into the shared context text format."""
    parts: List[str] = []
    if result.snapshot:
        if include_snapshot_header:
            parts.append(f"Preserved Session Context:\n{result.snapshot}")
        else:
            parts.append(result.snapshot)
    if result.digest:
        parts.append(f"Earlier Context (compressed, {result.omitted_count} messages):\n{result.digest}")
    if result.selected:
        lines = [f"- {_format_entry(message)}" for message in result.selected]
        parts.append("Recent Conversation:\n" + "\n".join(lines))
    return "\n\n".join(part for part in parts if part.strip())
