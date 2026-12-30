"""End-to-end RAG evaluation runner over the real episodic memory store."""

from __future__ import annotations

from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
import os
import tempfile
import time
from typing import Any, Dict, Iterator, List, Optional, Sequence, Tuple

from src.memory.contracts import EmbeddingEngineProtocol
from src.memory.evaluation.rag_eval_dataset import (
    RAG_EVAL_FACTS,
    RAG_EVAL_QUERIES,
    RagEvalFact,
    RagEvalQuery,
)
from src.memory.evaluation.rag_metrics import (
    mean,
    ndcg_at_k,
    percentile,
    recall_at_k,
    reciprocal_rank,
)
from src.memory.storage.episodic_store import (
    DEFAULT_SIMILARITY_THRESHOLD,
    EpisodicMemoryStore,
)
from src.memory.telemetry.recorder import RagTelemetryRecorder


@dataclass
class RagEvalQueryResult:
    query_id: str
    query: str
    category: str
    query_type: str
    relevant_ids: List[str]
    retrieved_ids: List[str]
    retrieved_scores: List[float]
    recall_at_1: float
    recall_at_3: float
    recall_at_5: float
    reciprocal_rank: float
    ndcg_at_5: float
    latency_ms: float
    embed_latency_ms: float
    index_latency_ms: float
    chunks_returned: int
    top_score: float
    status: str = "ok"
    error: str = ""


@dataclass
class RagEvalReport:
    generated_at: str
    embedder: str
    dataset_facts: int
    dataset_queries: int
    top_k: int
    query_type_counts: Dict[str, int] = field(default_factory=dict)
    metrics: Dict[str, float] = field(default_factory=dict)
    metrics_by_type: Dict[str, Dict[str, float]] = field(default_factory=dict)
    per_query: List[RagEvalQueryResult] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def _embedder_label(embedder: EmbeddingEngineProtocol) -> str:
    model_name = getattr(embedder, "model_name", "")
    class_name = type(embedder).__name__
    fallback = getattr(embedder, "is_fallback", False)
    label = f"{class_name}:{model_name}" if model_name else class_name
    return f"{label} (fallback)" if fallback else label


def _compute_metrics(results: Sequence[RagEvalQueryResult]) -> Dict[str, float]:
    scored = [r for r in results if r.relevant_ids]
    latencies = [r.latency_ms for r in results]
    embed_latencies = [r.embed_latency_ms for r in results]
    index_latencies = [r.index_latency_ms for r in results]
    return {
        "recall_at_1": round(mean([r.recall_at_1 for r in scored]), 4),
        "recall_at_3": round(mean([r.recall_at_3 for r in scored]), 4),
        "recall_at_5": round(mean([r.recall_at_5 for r in scored]), 4),
        "mrr": round(mean([r.reciprocal_rank for r in scored]), 4),
        "ndcg_at_5": round(mean([r.ndcg_at_5 for r in scored]), 4),
        "hit_rate_at_5": round(
            mean([1.0 if r.chunks_returned > 0 and r.recall_at_5 > 0 else 0.0 for r in scored]),
            4,
        ),
        "zero_result_rate": round(
            mean([1.0 if r.chunks_returned == 0 else 0.0 for r in results]),
            4,
        ),
        "avg_chunks_returned": round(mean([float(r.chunks_returned) for r in results]), 2),
        "avg_top_score": round(mean([r.top_score for r in scored]), 4),
        "median_latency_ms": round(percentile(latencies, 50), 2),
        "p95_latency_ms": round(percentile(latencies, 95), 2),
        "median_embed_ms": round(percentile(embed_latencies, 50), 2),
        "p95_embed_ms": round(percentile(embed_latencies, 95), 2),
        "median_index_ms": round(percentile(index_latencies, 50), 2),
        "p95_index_ms": round(percentile(index_latencies, 95), 2),
        "error_rate": round(mean([1.0 if r.status != "ok" else 0.0 for r in results]), 4),
    }


def build_rag_eval_report(
    results: Sequence[RagEvalQueryResult],
    *,
    embedder_label: str,
    dataset_facts: int,
    dataset_queries: int,
    top_k: int,
) -> RagEvalReport:
    """Aggregates per-query results into a portfolio-ready report."""
    counts: Dict[str, int] = {}
    for result in results:
        counts[result.query_type] = counts.get(result.query_type, 0) + 1
    metrics_by_type = {
        query_type: _compute_metrics([r for r in results if r.query_type == query_type])
        for query_type in sorted(counts)
    }
    return RagEvalReport(
        generated_at=datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        embedder=embedder_label,
        dataset_facts=dataset_facts,
        dataset_queries=dataset_queries,
        top_k=top_k,
        query_type_counts=counts,
        metrics=_compute_metrics(results),
        metrics_by_type=metrics_by_type,
        per_query=list(results),
    )


@contextmanager
def _seeded_store(
    embedder: EmbeddingEngineProtocol,
    facts: Sequence[RagEvalFact],
    *,
    min_relevance_score: float,
    telemetry: Optional[RagTelemetryRecorder],
) -> Iterator[Tuple[EpisodicMemoryStore, Dict[str, str]]]:
    with tempfile.TemporaryDirectory(prefix="rag-eval-") as temp_dir:
        store = EpisodicMemoryStore(
            db_path=os.path.join(temp_dir, "memories.db"),
            index_path=os.path.join(temp_dir, "faiss_index.bin"),
            embedder=embedder,
            min_relevance_score=min_relevance_score,
            telemetry=telemetry,
        )
        id_by_memory_id: Dict[str, str] = {}
        for fact in facts:
            record = store.store_fact(
                content=fact.content,
                category=fact.category,
                tags=list(fact.tags),
            )
            id_by_memory_id[record.id] = fact.id
        yield store, id_by_memory_id


@dataclass
class RagCustomQueryMatch:
    fact_id: str
    content: str
    category: str
    score: float
    rank: int


@dataclass
class RagCustomQueryResult:
    query: str
    category: str
    matches: List[RagCustomQueryMatch]
    chunks_returned: int
    top_score: float
    embed_latency_ms: float
    index_latency_ms: float
    total_latency_ms: float
    status: str = "ok"
    error: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


def run_custom_query(
    embedder: EmbeddingEngineProtocol,
    query: str,
    *,
    facts: Optional[Sequence[RagEvalFact]] = None,
    category: Optional[str] = None,
    top_k: int = 5,
    min_relevance_score: float = DEFAULT_SIMILARITY_THRESHOLD,
    telemetry: Optional[RagTelemetryRecorder] = None,
) -> RagCustomQueryResult:
    """Runs one arbitrary query against an isolated corpus and returns ranked matches."""
    eval_facts = list(facts if facts is not None else RAG_EVAL_FACTS)
    status = "ok"
    error = ""
    matches: List[RagCustomQueryMatch] = []
    chunks_returned = 0
    top_score = 0.0
    embed_ms = 0.0
    index_ms = 0.0
    total_ms = 0.0
    with _seeded_store(
        embedder,
        eval_facts,
        min_relevance_score=min_relevance_score,
        telemetry=telemetry,
    ) as (store, id_by_memory_id):
        started = time.perf_counter()
        try:
            response = store.search(
                query=query,
                category=category or None,
                top_k=top_k,
            )
            for item in response.results:
                matches.append(
                    RagCustomQueryMatch(
                        fact_id=id_by_memory_id.get(item.record.id, item.record.id),
                        content=item.record.content,
                        category=item.record.category,
                        score=round(float(item.score), 6),
                        rank=item.rank,
                    )
                )
            chunks_returned = len(response.results)
            top_score = float(response.telemetry.top_score)
            embed_ms = float(response.telemetry.embed_latency_ms)
            index_ms = float(response.telemetry.index_latency_ms)
        except Exception as exc:
            status = "error"
            error = str(exc)
        total_ms = (time.perf_counter() - started) * 1000.0
    return RagCustomQueryResult(
        query=query,
        category=category or "",
        matches=matches,
        chunks_returned=chunks_returned,
        top_score=round(top_score, 6),
        embed_latency_ms=round(embed_ms, 3),
        index_latency_ms=round(index_ms, 3),
        total_latency_ms=round(total_ms, 3),
        status=status,
        error=error,
    )


def run_rag_evaluation(
    embedder: EmbeddingEngineProtocol,
    *,
    facts: Optional[Sequence[RagEvalFact]] = None,
    queries: Optional[Sequence[RagEvalQuery]] = None,
    top_k: int = 5,
    min_relevance_score: float = DEFAULT_SIMILARITY_THRESHOLD,
    telemetry: Optional[RagTelemetryRecorder] = None,
) -> RagEvalReport:
    """Seeds an isolated memory store and evaluates real semantic retrieval metrics."""
    eval_facts = list(facts if facts is not None else RAG_EVAL_FACTS)
    eval_queries = list(queries if queries is not None else RAG_EVAL_QUERIES)
    with _seeded_store(
        embedder,
        eval_facts,
        min_relevance_score=min_relevance_score,
        telemetry=telemetry,
    ) as (store, id_by_memory_id):
        results: List[RagEvalQueryResult] = []
        for query in eval_queries:
            started = time.perf_counter()
            status = "ok"
            error = ""
            retrieved_ids: List[str] = []
            retrieved_scores: List[float] = []
            chunks_returned = 0
            top_score = 0.0
            embed_ms = 0.0
            index_ms = 0.0
            try:
                response = store.search(
                    query=query.query,
                    category=query.category or None,
                    top_k=query.top_k or top_k,
                )
                for item in response.results:
                    mapped = id_by_memory_id.get(item.record.id)
                    if mapped:
                        retrieved_ids.append(mapped)
                    retrieved_scores.append(round(float(item.score), 6))
                chunks_returned = len(response.results)
                top_score = float(response.telemetry.top_score)
                embed_ms = float(response.telemetry.embed_latency_ms)
                index_ms = float(response.telemetry.index_latency_ms)
            except Exception as exc:
                status = "error"
                error = str(exc)
            latency_ms = (time.perf_counter() - started) * 1000.0
            results.append(
                RagEvalQueryResult(
                    query_id=query.id,
                    query=query.query,
                    category=query.category,
                    query_type=query.query_type,
                    relevant_ids=list(query.relevant_ids),
                    retrieved_ids=retrieved_ids,
                    retrieved_scores=retrieved_scores,
                    recall_at_1=recall_at_k(retrieved_ids, query.relevant_ids, 1),
                    recall_at_3=recall_at_k(retrieved_ids, query.relevant_ids, 3),
                    recall_at_5=recall_at_k(retrieved_ids, query.relevant_ids, 5),
                    reciprocal_rank=reciprocal_rank(retrieved_ids, query.relevant_ids),
                    ndcg_at_5=ndcg_at_k(retrieved_ids, query.relevant_ids, 5),
                    latency_ms=round(latency_ms, 3),
                    embed_latency_ms=round(embed_ms, 3),
                    index_latency_ms=round(index_ms, 3),
                    chunks_returned=chunks_returned,
                    top_score=round(top_score, 6),
                    status=status,
                    error=error,
                )
            )
    return build_rag_eval_report(
        results,
        embedder_label=_embedder_label(embedder),
        dataset_facts=len(eval_facts),
        dataset_queries=len(eval_queries),
        top_k=top_k,
    )


def format_rag_eval_report(report: RagEvalReport) -> str:
    """Formats a human-readable evaluation summary for CLI and logs."""
    metrics = report.metrics
    lines = [
        f"RAG eval — {report.embedder}",
        (
            f"Dataset: {report.dataset_facts} facts, {report.dataset_queries} queries "
            f"({report.query_type_counts.get('direct', 0)} direct, "
            f"{report.query_type_counts.get('complicated', 0)} complicated), top_k={report.top_k}"
        ),
        (
            "Quality: "
            f"Recall@1={metrics['recall_at_1']:.2f} "
            f"Recall@3={metrics['recall_at_3']:.2f} "
            f"Recall@5={metrics['recall_at_5']:.2f} "
            f"MRR={metrics['mrr']:.2f} NDCG@5={metrics['ndcg_at_5']:.2f}"
        ),
        (
            "Behavior: "
            f"hit@5={metrics['hit_rate_at_5']:.2f} "
            f"zero_result_rate={metrics['zero_result_rate']:.2f} "
            f"avg_chunks={metrics['avg_chunks_returned']:.2f} "
            f"avg_top_score={metrics['avg_top_score']:.3f}"
        ),
        (
            "Latency: "
            f"median={metrics['median_latency_ms']:.2f}ms "
            f"p95={metrics['p95_latency_ms']:.2f}ms "
            f"(embed p95={metrics['p95_embed_ms']:.2f}ms, "
            f"index p95={metrics['p95_index_ms']:.2f}ms)"
        ),
    ]
    for query_type in ("direct", "complicated"):
        type_metrics = report.metrics_by_type.get(query_type)
        if not type_metrics:
            continue
        lines.append(
            f"  {query_type}: "
            f"Recall@1={type_metrics['recall_at_1']:.2f} "
            f"Recall@5={type_metrics['recall_at_5']:.2f} "
            f"MRR={type_metrics['mrr']:.2f} "
            f"NDCG@5={type_metrics['ndcg_at_5']:.2f} "
            f"zero_result_rate={type_metrics['zero_result_rate']:.2f}"
        )
    return "\n".join(lines)
