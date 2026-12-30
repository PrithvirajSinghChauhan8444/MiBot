"""Pure retrieval-quality metrics for RAG evaluation."""

from __future__ import annotations

from typing import Iterable, List, Sequence


def recall_at_k(ranked_ids: Sequence[str], relevant_ids: Iterable[str], k: int) -> float:
    """Fraction of relevant documents found in the top-k ranked results."""
    relevant = set(relevant_ids)
    if not relevant or k <= 0:
        return 0.0
    hits = sum(1 for item in ranked_ids[:k] if item in relevant)
    return hits / len(relevant)


def reciprocal_rank(ranked_ids: Sequence[str], relevant_ids: Iterable[str]) -> float:
    """Reciprocal rank of the first relevant document (0.0 if absent)."""
    relevant = set(relevant_ids)
    if not relevant:
        return 0.0
    for rank, item in enumerate(ranked_ids, start=1):
        if item in relevant:
            return 1.0 / rank
    return 0.0


def ndcg_at_k(ranked_ids: Sequence[str], relevant_ids: Iterable[str], k: int) -> float:
    """Binary-relevance normalized discounted cumulative gain at k."""
    relevant = set(relevant_ids)
    if not relevant or k <= 0:
        return 0.0
    import math

    dcg = 0.0
    for rank, item in enumerate(ranked_ids[:k], start=1):
        if item in relevant:
            dcg += 1.0 / math.log2(rank + 1)
    ideal_hits = min(len(relevant), k)
    idcg = sum(1.0 / math.log2(rank + 1) for rank in range(1, ideal_hits + 1))
    if idcg == 0.0:
        return 0.0
    return dcg / idcg


def percentile(values: Sequence[float], p: float) -> float:
    """Linear-interpolated percentile (0-100) matching the Go telemetry aggregator."""
    if not values:
        return 0.0
    ordered: List[float] = sorted(float(v) for v in values)
    if len(ordered) == 1:
        return ordered[0]
    if p <= 0:
        return ordered[0]
    if p >= 100:
        return ordered[-1]
    idx = (p / 100.0) * (len(ordered) - 1)
    lower = int(idx)
    upper = min(lower + 1, len(ordered) - 1)
    frac = idx - lower
    return ordered[lower] + frac * (ordered[upper] - ordered[lower])


def mean(values: Sequence[float]) -> float:
    """Arithmetic mean, returning 0.0 for an empty sequence."""
    if not values:
        return 0.0
    return sum(values) / len(values)
