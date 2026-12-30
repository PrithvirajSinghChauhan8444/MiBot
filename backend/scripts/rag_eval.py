#!/usr/bin/env python3
"""CLI for reproducible Layer 5 RAG retrieval evaluation and custom queries.

Examples (from backend/):
    ../.venv/bin/python scripts/rag_eval.py --provider onnx
    ../.venv/bin/python scripts/rag_eval.py --query "What timezone is the user in?" --telemetry-dir /tmp/rag-telemetry
    ../.venv/bin/python scripts/rag_eval.py --dataset my_dataset.json --json
    ../.venv/bin/python scripts/rag_eval.py --memory-dir /path/to/Memory --query "project facts"
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
import time
from typing import Any, Dict, List

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from src.memory.embeddings import create_embedder  # noqa: E402
from src.memory.evaluation.rag_eval_dataset import (  # noqa: E402
    RAG_EVAL_FACTS,
    load_eval_dataset,
)
from src.memory.evaluation.rag_eval_runner import (  # noqa: E402
    format_rag_eval_report,
    run_custom_query,
    run_rag_evaluation,
)
from src.memory.storage.episodic_store import EpisodicMemoryStore  # noqa: E402
from src.memory.telemetry import (  # noqa: E402
    JsonlRagTelemetryRecorder,
    JsonlRagTelemetrySink,
    RagTelemetryRecorder,
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Evaluate memory RAG retrieval quality")
    parser.add_argument(
        "--provider",
        default="onnx",
        help="Embedding provider (onnx, huggingface, mock)",
    )
    parser.add_argument(
        "--model",
        default="BAAI/bge-small-en-v1.5",
        help="Embedding model name",
    )
    parser.add_argument("--top-k", type=int, default=5, help="Retrieval depth")
    parser.add_argument(
        "--min-score",
        type=float,
        default=0.60,
        help="Minimum raw cosine similarity required before temporal blending",
    )
    parser.add_argument(
        "--dataset",
        default="",
        help="Optional JSON file with custom facts and queries",
    )
    parser.add_argument(
        "--query",
        action="append",
        default=[],
        help="Run one custom query against the dataset facts (repeatable)",
    )
    parser.add_argument(
        "--category",
        default="",
        help="Optional category filter for --query runs",
    )
    parser.add_argument(
        "--memory-dir",
        default="",
        help="Query an existing Memory directory (storage/memories.db + faiss_index.bin) instead of an isolated corpus",
    )
    parser.add_argument(
        "--telemetry-dir",
        default="",
        help="Telemetry root directory; JSONL is written to <dir>/rag/YYYY-MM-DD.jsonl",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Print the full result as JSON instead of a summary",
    )
    parser.add_argument(
        "--output",
        default="",
        help="Optional path to write the JSON result",
    )
    return parser.parse_args()


def resolve_telemetry_target(args: argparse.Namespace) -> Path | None:
    if args.telemetry_dir:
        return Path(args.telemetry_dir).expanduser() / "rag"
    if args.memory_dir:
        workspace = Path(args.memory_dir).expanduser().resolve().parent
        return workspace / "logs" / "telemetry" / "rag"
    return None


def build_recorder(args: argparse.Namespace) -> RagTelemetryRecorder | None:
    target = resolve_telemetry_target(args)
    if target is not None:
        return JsonlRagTelemetryRecorder(JsonlRagTelemetrySink(str(target)))
    return None


def describe_telemetry_target(args: argparse.Namespace) -> str:
    target = resolve_telemetry_target(args)
    if target is not None:
        return str(target)
    return "(disabled; pass --telemetry-dir to capture JSONL)"


def query_existing_store(
    args: argparse.Namespace,
    embedder: Any,
    recorder: RagTelemetryRecorder | None,
) -> List[Dict[str, Any]]:
    memory_dir = Path(args.memory_dir).expanduser()
    store = EpisodicMemoryStore(
        db_path=str(memory_dir / "storage" / "memories.db"),
        index_path=str(memory_dir / "storage" / "faiss_index.bin"),
        embedder=embedder,
        min_relevance_score=args.min_score,
        telemetry=recorder,
    )
    outputs: List[Dict[str, Any]] = []
    for query_text in args.query:
        started = time.perf_counter()
        response = store.search(
            query=query_text,
            category=args.category or None,
            top_k=args.top_k,
        )
        total_ms = (time.perf_counter() - started) * 1000.0
        outputs.append(
            {
                "query": query_text,
                "category": args.category,
                "matches": [
                    {
                        "fact_id": item.record.id,
                        "content": item.record.content,
                        "category": item.record.category,
                        "score": round(float(item.score), 6),
                        "rank": item.rank,
                    }
                    for item in response.results
                ],
                "chunks_returned": len(response.results),
                "top_score": round(float(response.telemetry.top_score), 6),
                "embed_latency_ms": round(float(response.telemetry.embed_latency_ms), 3),
                "index_latency_ms": round(float(response.telemetry.index_latency_ms), 3),
                "total_latency_ms": round(total_ms, 3),
                "status": "ok",
                "error": "",
            }
        )
    return outputs


def format_custom_results(results: List[Dict[str, Any]]) -> str:
    lines: List[str] = []
    for result in results:
        lines.append(f"Query: {result['query']}")
        if result.get("category"):
            lines.append(f"Category filter: {result['category']}")
        matches = result.get("matches") or []
        if not matches:
            lines.append("  No matching memory above threshold.")
        for match in matches:
            lines.append(
                f"  {match['rank']}. [{match['fact_id']}] score={match['score']:.3f} "
                f"({match['category']}) {match['content']}"
            )
        lines.append(
            "  Timing: "
            f"total={result.get('total_latency_ms', 0.0):.2f}ms "
            f"embed={result.get('embed_latency_ms', 0.0):.2f}ms "
            f"index={result.get('index_latency_ms', 0.0):.2f}ms"
        )
        if result.get("status") != "ok":
            lines.append(f"  Error: {result.get('error', '')}")
    return "\n".join(lines)


def main() -> int:
    args = parse_args()
    embedder = create_embedder(provider=args.provider, model_name=args.model)
    facts = RAG_EVAL_FACTS
    queries = None
    if args.dataset:
        facts, queries = load_eval_dataset(args.dataset)

    if args.query:
        recorder = build_recorder(args)
        if args.memory_dir:
            custom_payload = query_existing_store(args, embedder, recorder)
        else:
            custom_payload = [
                run_custom_query(
                    embedder,
                    query_text,
                    facts=facts,
                    category=args.category or None,
                    top_k=args.top_k,
                    min_relevance_score=args.min_score,
                    telemetry=recorder,
                ).to_dict()
                for query_text in args.query
            ]
        print(f"Telemetry: {describe_telemetry_target(args)}", file=sys.stderr)
        payload: Any = custom_payload
        if args.output:
            Path(args.output).write_text(json.dumps(payload, indent=2), encoding="utf-8")
        if args.json:
            print(json.dumps(payload, indent=2))
        else:
            print(format_custom_results(payload))
        return 0

    if args.memory_dir:
        print("--memory-dir requires at least one --query", file=sys.stderr)
        return 2
    recorder = build_recorder(args)
    report = run_rag_evaluation(
        embedder,
        facts=facts,
        queries=queries,
        top_k=args.top_k,
        min_relevance_score=args.min_score,
        telemetry=recorder,
    )
    if args.telemetry_dir:
        print(f"Telemetry: {describe_telemetry_target(args)}", file=sys.stderr)
    payload = report.to_dict()
    if args.output:
        Path(args.output).write_text(json.dumps(payload, indent=2), encoding="utf-8")
    if args.json:
        print(json.dumps(payload, indent=2))
    else:
        print(format_rag_eval_report(report))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
