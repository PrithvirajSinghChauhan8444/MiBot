"""Episodic and vector storage subsystem for memory facts (lazy public exports)."""

from __future__ import annotations

from importlib import import_module
from typing import Any

_EXPORTS = {
    "DEFAULT_SIMILARITY_THRESHOLD": ("src.memory.storage.episodic_store", "DEFAULT_SIMILARITY_THRESHOLD"),
    "EpisodicMemoryStore": ("src.memory.storage.episodic_store", "EpisodicMemoryStore"),
    "EpisodicSqliteRepository": ("src.memory.storage.sqlite_repository", "EpisodicSqliteRepository"),
    "FaissIndexManager": ("src.memory.storage.faiss_index", "FaissIndexManager"),
    "ProcessLock": ("src.memory.storage.process_lock", "ProcessLock"),
    "RECENCY_HALF_LIFE_DAYS": ("src.memory.storage.temporal_ranker", "RECENCY_HALF_LIFE_DAYS"),
    "compute_blended_score": ("src.memory.storage.temporal_ranker", "compute_blended_score"),
    "compute_temporal_decay": ("src.memory.storage.temporal_ranker", "compute_temporal_decay"),
}

__all__ = list(_EXPORTS)


def __getattr__(name: str) -> Any:
    target = _EXPORTS.get(name)
    if target is None:
        raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
    module_name, attribute = target
    value = getattr(import_module(module_name), attribute)
    globals()[name] = value
    return value


def __dir__() -> list[str]:
    return sorted(set(globals()) | set(__all__))
