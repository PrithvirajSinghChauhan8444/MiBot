"""Unified Layer 5 Memory Layer Package (lazy public exports)."""

from __future__ import annotations

from importlib import import_module
from typing import Any

_EXPORTS = {
    "EpisodicRecord": ("src.memory.contracts", "EpisodicRecord"),
    "MemoryContextSnapshot": ("src.memory.contracts", "MemoryContextSnapshot"),
    "MemoryMutationEvent": ("src.memory.contracts", "MemoryMutationEvent"),
    "MemoryObserver": ("src.memory.contracts", "MemoryObserver"),
    "MemorySearchResponse": ("src.memory.contracts", "MemorySearchResponse"),
    "MemorySearchResult": ("src.memory.contracts", "MemorySearchResult"),
    "ReflectionAction": ("src.memory.contracts", "ReflectionAction"),
    "RetrievedFactSnapshot": ("src.memory.contracts", "RetrievedFactSnapshot"),
    "DeterministicMockEmbedder": ("src.memory.embeddings", "DeterministicMockEmbedder"),
    "EmbeddingEngineProtocol": ("src.memory.embeddings", "EmbeddingEngineProtocol"),
    "FastEmbedEmbedder": ("src.memory.embeddings", "FastEmbedEmbedder"),
    "SentenceTransformerEmbedder": ("src.memory.embeddings", "SentenceTransformerEmbedder"),
    "create_embedder": ("src.memory.embeddings", "create_embedder"),
    "MemoryEngine": ("src.memory.engine", "MemoryEngine"),
    "resolve_memory_base_dir": ("src.memory.engine", "resolve_memory_base_dir"),
    "AccountsContextManager": ("src.memory.profiles", "AccountsContextManager"),
    "UserProfileManager": ("src.memory.profiles", "UserProfileManager"),
    "MemoryReflectionAgent": ("src.memory.reflection", "MemoryReflectionAgent"),
    "DEFAULT_SIMILARITY_THRESHOLD": ("src.memory.storage", "DEFAULT_SIMILARITY_THRESHOLD"),
    "RECENCY_HALF_LIFE_DAYS": ("src.memory.storage", "RECENCY_HALF_LIFE_DAYS"),
    "EpisodicMemoryStore": ("src.memory.storage", "EpisodicMemoryStore"),
    "RagIndexEvent": ("src.memory.telemetry", "RagIndexEvent"),
    "RagRetrievalEvent": ("src.memory.telemetry", "RagRetrievalEvent"),
    "RagTelemetryRecorder": ("src.memory.telemetry", "RagTelemetryRecorder"),
    "create_rag_telemetry_recorder": ("src.memory.telemetry", "create_rag_telemetry_recorder"),
    "MEMORY_TOOLS": ("src.memory.tools", "MEMORY_TOOLS"),
    "MemoryToolExecutor": ("src.memory.tools", "MemoryToolExecutor"),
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
