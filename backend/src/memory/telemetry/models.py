"""Versioned, JSON-serializable RAG telemetry records."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
import hashlib
from typing import Any, Dict

from src.memory.contracts import RetrievalTelemetry

RAG_TELEMETRY_SCHEMA_VERSION = 1
RECORD_TYPE_RETRIEVAL = "rag_retrieval"
RECORD_TYPE_INDEX = "rag_index"

STATUS_OK = "ok"
STATUS_ERROR = "error"

QUERY_PREVIEW_MAX_CHARS = 120


def utc_now_iso() -> str:
    """Returns the current UTC timestamp in RFC3339 form."""
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def hash_query(query: str) -> str:
    """Returns a stable short digest so repeated queries can be grouped without storing raw text."""
    return hashlib.sha256(query.encode("utf-8")).hexdigest()[:16]


def preview_query(query: str, max_chars: int = QUERY_PREVIEW_MAX_CHARS) -> str:
    """Collapses whitespace and truncates a query for safe human-readable telemetry."""
    collapsed = " ".join(query.split())
    if len(collapsed) <= max_chars:
        return collapsed
    return collapsed[: max_chars - 1] + "…"


@dataclass
class RagRetrievalEvent:
    """Measured telemetry for one episodic-memory semantic retrieval."""

    query_preview: str
    query_hash: str
    category: str = ""
    top_k: int = 0
    probe_k: int = 0
    index_size: int = 0
    candidate_count: int = 0
    chunks_returned: int = 0
    top_score: float = 0.0
    min_relevance_score: float = 0.0
    reconcile_latency_ms: float = 0.0
    embed_latency_ms: float = 0.0
    index_latency_ms: float = 0.0
    rank_latency_ms: float = 0.0
    total_latency_ms: float = 0.0
    status: str = STATUS_OK
    error: str = ""
    timestamp: str = field(default_factory=utc_now_iso)
    schema_version: int = RAG_TELEMETRY_SCHEMA_VERSION
    record_type: str = RECORD_TYPE_RETRIEVAL

    @classmethod
    def from_response(
        cls,
        *,
        query: str,
        category: str = "",
        top_k: int = 0,
        probe_k: int = 0,
        index_size: int = 0,
        candidate_count: int = 0,
        min_relevance_score: float = 0.0,
        reconcile_latency_ms: float = 0.0,
        embed_latency_ms: float = 0.0,
        index_latency_ms: float = 0.0,
        rank_latency_ms: float = 0.0,
        total_latency_ms: float = 0.0,
        telemetry: RetrievalTelemetry,
        status: str = STATUS_OK,
        error: str = "",
    ) -> "RagRetrievalEvent":
        return cls(
            query_preview=preview_query(query),
            query_hash=hash_query(query),
            category=category or "",
            top_k=top_k,
            probe_k=probe_k,
            index_size=index_size,
            candidate_count=candidate_count,
            chunks_returned=telemetry.chunks_returned,
            top_score=round(float(telemetry.top_score), 6),
            min_relevance_score=float(min_relevance_score),
            reconcile_latency_ms=round(reconcile_latency_ms, 3),
            embed_latency_ms=round(embed_latency_ms, 3),
            index_latency_ms=round(index_latency_ms, 3),
            rank_latency_ms=round(rank_latency_ms, 3),
            total_latency_ms=round(total_latency_ms, 3),
            status=status,
            error=error,
        )

    def to_dict(self) -> Dict[str, Any]:
        data = asdict(self)
        if not data.get("error"):
            data.pop("error", None)
        if not data.get("category"):
            data.pop("category", None)
        return data


@dataclass
class RagIndexEvent:
    """Measured telemetry for one episodic-memory index mutation."""

    operation: str
    category: str = ""
    record_id: str = ""
    duration_ms: float = 0.0
    index_size: int = 0
    status: str = STATUS_OK
    error: str = ""
    timestamp: str = field(default_factory=utc_now_iso)
    schema_version: int = RAG_TELEMETRY_SCHEMA_VERSION
    record_type: str = RECORD_TYPE_INDEX

    def to_dict(self) -> Dict[str, Any]:
        data = asdict(self)
        if not data.get("error"):
            data.pop("error", None)
        if not data.get("category"):
            data.pop("category", None)
        if not data.get("record_id"):
            data.pop("record_id", None)
        data["duration_ms"] = round(float(data["duration_ms"]), 3)
        return data
