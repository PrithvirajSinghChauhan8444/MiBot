"""Evaluation primitives and golden dataset for the Layer 5 memory RAG pipeline."""

from .rag_eval_dataset import (
    RAG_EVAL_FACTS,
    RAG_EVAL_QUERIES,
    RagEvalFact,
    RagEvalQuery,
    load_eval_dataset,
)
from .rag_eval_runner import (
    RagCustomQueryMatch,
    RagCustomQueryResult,
    RagEvalReport,
    build_rag_eval_report,
    format_rag_eval_report,
    run_custom_query,
    run_rag_evaluation,
)
from .rag_metrics import (
    ndcg_at_k,
    percentile,
    recall_at_k,
    reciprocal_rank,
)

__all__ = [
    "RAG_EVAL_FACTS",
    "RAG_EVAL_QUERIES",
    "RagCustomQueryMatch",
    "RagCustomQueryResult",
    "RagEvalFact",
    "RagEvalQuery",
    "RagEvalReport",
    "build_rag_eval_report",
    "format_rag_eval_report",
    "load_eval_dataset",
    "ndcg_at_k",
    "percentile",
    "recall_at_k",
    "reciprocal_rank",
    "run_custom_query",
    "run_rag_evaluation",
]
