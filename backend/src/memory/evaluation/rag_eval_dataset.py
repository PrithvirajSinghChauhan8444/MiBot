"""Golden dataset for evaluating episodic-memory RAG retrieval quality."""

from __future__ import annotations

from dataclasses import dataclass, field
import json
from pathlib import Path
from typing import Any, List, Tuple


@dataclass(frozen=True)
class RagEvalFact:
    id: str
    content: str
    category: str = "note"
    tags: List[str] = field(default_factory=list)


@dataclass(frozen=True)
class RagEvalQuery:
    id: str
    query: str
    relevant_ids: List[str]
    category: str = ""
    top_k: int = 5
    query_type: str = "direct"  # direct | complicated


RAG_EVAL_FACTS: List[RagEvalFact] = [
    RagEvalFact(
        id="fact-architecture",
        content="The assistant backend uses Go for the control plane and Python for the cognitive agent plane.",
        category="project",
        tags=["architecture", "go", "python"],
    ),
    RagEvalFact(
        id="fact-frontend",
        content="The web interface is built with React, TypeScript, and Vite.",
        category="project",
        tags=["frontend", "react", "typescript"],
    ),
    RagEvalFact(
        id="fact-embedding",
        content="Episodic memory embeddings use BAAI/bge-small-en-v1.5 with 384-dimensional normalized vectors.",
        category="system",
        tags=["embeddings", "model"],
    ),
    RagEvalFact(
        id="fact-vector-store",
        content="Episodic memories are persisted in SQLite and indexed with a FAISS IndexIDMap2 vector index.",
        category="system",
        tags=["sqlite", "faiss"],
    ),
    RagEvalFact(
        id="fact-telemetry",
        content="Turn telemetry JSONL records are stored under the workspace logs telemetry directory.",
        category="system",
        tags=["telemetry", "logs"],
    ),
    RagEvalFact(
        id="fact-manager",
        content="The Layer 2 manager agent plans tasks as a DAG and owns zero leaf tools.",
        category="project",
        tags=["manager", "planner"],
    ),
    RagEvalFact(
        id="fact-preference",
        content="The user prefers concise answers without unnecessary technical jargon.",
        category="note",
        tags=["style", "preference"],
    ),
    RagEvalFact(
        id="fact-timezone",
        content="The user's local timezone is Asia/Kolkata.",
        category="note",
        tags=["timezone"],
    ),
    RagEvalFact(
        id="fact-rag-eval",
        content="Retrieval quality is measured with Recall@K, MRR, and NDCG@K metrics.",
        category="conversation",
        tags=["rag", "metrics"],
    ),
    RagEvalFact(
        id="fact-memory-safety",
        content="Memory tools respect safety policies and approval gates for destructive actions.",
        category="system",
        tags=["safety", "hitl"],
    ),
    RagEvalFact(
        id="fact-portfolio",
        content="The user wants project metrics and evaluation numbers for their portfolio and resume.",
        category="note",
        tags=["portfolio", "resume"],
    ),
    RagEvalFact(
        id="fact-embedding-provider",
        content="The configured memory embedding provider is ONNX fastembed with a sentence-transformers fallback.",
        category="system",
        tags=["fastembed", "onnx"],
    ),
]

# Balanced 50/50: 8 direct lookup queries + 8 complicated queries
# (paraphrase, negation/contrast, multi-fact, category filter, and one negative).
RAG_EVAL_QUERIES: List[RagEvalQuery] = [
    # ---------- Direct: 8 queries ----------
    RagEvalQuery(
        id="q-direct-architecture",
        query="Which languages are used for the backend control plane and cognitive agent plane?",
        relevant_ids=["fact-architecture"],
        query_type="direct",
    ),
    RagEvalQuery(
        id="q-direct-frontend",
        query="What framework and build tool is the web interface built with?",
        relevant_ids=["fact-frontend"],
        query_type="direct",
    ),
    RagEvalQuery(
        id="q-direct-embedding-model",
        query="Which embedding model is used for episodic memory embeddings?",
        relevant_ids=["fact-embedding"],
        query_type="direct",
    ),
    RagEvalQuery(
        id="q-direct-vector-store",
        query="Where are episodic memories persisted and how are they indexed?",
        relevant_ids=["fact-vector-store"],
        query_type="direct",
    ),
    RagEvalQuery(
        id="q-direct-telemetry",
        query="Where are turn telemetry JSONL records stored?",
        relevant_ids=["fact-telemetry"],
        query_type="direct",
    ),
    RagEvalQuery(
        id="q-direct-manager",
        query="What does the Layer 2 manager agent plan, and does it own leaf tools?",
        relevant_ids=["fact-manager"],
        query_type="direct",
    ),
    RagEvalQuery(
        id="q-direct-timezone",
        query="What is the user's local timezone?",
        relevant_ids=["fact-timezone"],
        query_type="direct",
    ),
    RagEvalQuery(
        id="q-direct-rag-metrics",
        query="Which metrics measure retrieval quality?",
        relevant_ids=["fact-rag-eval"],
        query_type="direct",
    ),
    # ---------- Complicated: 8 queries ----------
    RagEvalQuery(
        id="q-complex-preference",
        query="How should explanations be phrased for someone who dislikes verbose jargon?",
        relevant_ids=["fact-preference"],
        query_type="complicated",
    ),
    RagEvalQuery(
        id="q-complex-safety",
        query="Can a destructive memory operation bypass human approval, or does the safety gate block it?",
        relevant_ids=["fact-memory-safety"],
        query_type="complicated",
    ),
    RagEvalQuery(
        id="q-complex-portfolio",
        query="Which outcomes should be highlighted as numbers on a CV or project showcase?",
        relevant_ids=["fact-portfolio"],
        query_type="complicated",
    ),
    RagEvalQuery(
        id="q-complex-embedding-runtime",
        query="Which local runtime executes the configured embedding model, and what fallback exists if it fails?",
        relevant_ids=["fact-embedding-provider"],
        query_type="complicated",
    ),
    RagEvalQuery(
        id="q-complex-storage-stack",
        query="What database and vector index combination keeps long-term facts durable?",
        relevant_ids=["fact-vector-store"],
        query_type="complicated",
    ),
    RagEvalQuery(
        id="q-complex-telemetry-paraphrase",
        query="If a completed turn needs raw inspection on disk as line-delimited JSON, which directory holds those files?",
        relevant_ids=["fact-telemetry"],
        query_type="complicated",
    ),
    RagEvalQuery(
        id="q-complex-telemetry-category",
        query="Where are telemetry files stored?",
        relevant_ids=["fact-telemetry"],
        category="system",
        query_type="complicated",
    ),
    RagEvalQuery(
        id="q-complex-negative",
        query="What is the capital of a fictional planet?",
        relevant_ids=[],
        query_type="complicated",
    ),
]


def load_eval_dataset(path: str) -> Tuple[List[RagEvalFact], List[RagEvalQuery]]:
    """Loads a custom fact/query dataset JSON file with explicit validation."""
    raw = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError("dataset file must contain a JSON object")
    raw_facts: Any = raw.get("facts")
    raw_queries: Any = raw.get("queries")
    if not isinstance(raw_facts, list) or not raw_facts:
        raise ValueError("dataset file must include a non-empty 'facts' list")
    if not isinstance(raw_queries, list) or not raw_queries:
        raise ValueError("dataset file must include a non-empty 'queries' list")

    facts: List[RagEvalFact] = []
    seen_fact_ids: set[str] = set()
    for index, item in enumerate(raw_facts):
        if not isinstance(item, dict):
            raise ValueError(f"facts[{index}] must be an object")
        fact_id = str(item.get("id") or "").strip()
        content = str(item.get("content") or "").strip()
        if not fact_id or not content:
            raise ValueError(f"facts[{index}] requires non-empty id and content")
        if fact_id in seen_fact_ids:
            raise ValueError(f"duplicate fact id: {fact_id}")
        seen_fact_ids.add(fact_id)
        tags = item.get("tags") or []
        if not isinstance(tags, list):
            raise ValueError(f"facts[{index}].tags must be a list")
        facts.append(
            RagEvalFact(
                id=fact_id,
                content=content,
                category=str(item.get("category") or "note").strip() or "note",
                tags=[str(tag) for tag in tags],
            )
        )

    queries: List[RagEvalQuery] = []
    for index, item in enumerate(raw_queries):
        if not isinstance(item, dict):
            raise ValueError(f"queries[{index}] must be an object")
        query_id = str(item.get("id") or f"q-{index + 1}").strip()
        query_text = str(item.get("query") or "").strip()
        if not query_text:
            raise ValueError(f"queries[{index}] requires non-empty query")
        relevant_ids = item.get("relevant_ids")
        if not isinstance(relevant_ids, list):
            raise ValueError(f"queries[{index}].relevant_ids must be a list")
        unknown = [rid for rid in relevant_ids if str(rid) not in seen_fact_ids]
        if unknown:
            raise ValueError(
                f"queries[{index}] references unknown fact ids: {', '.join(map(str, unknown))}"
            )
        try:
            top_k = int(item.get("top_k") or 5)
        except (TypeError, ValueError) as exc:
            raise ValueError(f"queries[{index}].top_k must be an integer") from exc
        if top_k < 1:
            raise ValueError(f"queries[{index}].top_k must be >= 1")
        query_type = str(
            item.get("query_type") or item.get("type") or "direct"
        ).strip().lower()
        if query_type not in ("direct", "complicated"):
            raise ValueError(
                f"queries[{index}].query_type must be 'direct' or 'complicated'"
            )
        queries.append(
            RagEvalQuery(
                id=query_id,
                query=query_text,
                relevant_ids=[str(rid) for rid in relevant_ids],
                category=str(item.get("category") or "").strip(),
                top_k=top_k,
                query_type=query_type,
            )
        )
    return facts, queries
