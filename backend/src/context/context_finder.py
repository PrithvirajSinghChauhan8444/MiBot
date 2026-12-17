"""Semantic recall beyond the active session window, via MemoryEngine.

The engine is injected (never constructed here): bridge and workers each
own their instance lifecycle. Duck-typing matches the historical grounding
call sites — engines exposing ``get_context_snapshot`` are preferred,
falling back to the episodic ``storage.search``.
"""

from __future__ import annotations

from typing import Any, List, Optional

from src.context.context_trimmer import _message_field

DEFAULT_TOP_K = 5


def find_context(
    memory_engine: Any,
    query: str,
    user_id: str = "default",
    top_k: int = DEFAULT_TOP_K,
) -> Any:
    """Returns a memory snapshot for ``query``, or None when unavailable.

    Preference order: ``get_context_snapshot(user_id, query)`` (profile +
    accounts + top-k episodic facts), then ``storage.search(query)``.
    A blank query still returns the profile snapshot when supported.
    """
    if memory_engine is None:
        raise ValueError("find_context requires a memory engine instance")
    clean_query = (query or "").strip()

    snapshot_fn = getattr(memory_engine, "get_context_snapshot", None)
    if callable(snapshot_fn):
        try:
            return snapshot_fn(user_id=user_id, query=clean_query or None)
        except TypeError:
            return snapshot_fn(clean_query)
    return _search_storage(memory_engine, clean_query, top_k)


def _search_storage(memory_engine: Any, query: str, top_k: int) -> Any:
    storage = getattr(memory_engine, "storage", None)
    search_fn = getattr(storage, "search", None)
    if not callable(search_fn) or not query:
        return None
    try:
        return search_fn(query=query, top_k=top_k)
    except TypeError:
        return search_fn(query)


def format_retrieved_facts(snapshot: Any) -> str:
    """Renders retrieved episodic facts from a snapshot/search response."""
    if snapshot is None:
        return ""
    facts: List[str] = []
    for fact in getattr(snapshot, "retrieved_facts", None) or []:
        content = str(_message_field(fact, "content", "")).strip()
        if content:
            facts.append(content)
    if not facts:
        for result in getattr(snapshot, "results", None) or []:
            record = getattr(result, "record", None)
            content = str(_message_field(record, "content", "")).strip() if record else ""
            if content:
                facts.append(content)
    if not facts:
        return ""
    return "\n".join(f"- {fact}" for fact in facts)


def find_context_text(
    memory_engine: Any,
    query: str,
    user_id: str = "default",
    top_k: int = DEFAULT_TOP_K,
) -> str:
    """``find_context`` rendered as prompt-ready fact lines ("" if none)."""
    return format_retrieved_facts(
        find_context(memory_engine, query, user_id=user_id, top_k=top_k)
    )
