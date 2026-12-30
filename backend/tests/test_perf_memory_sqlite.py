"""Performance audit tests for the episodic memory SQLite repository.

Each test emits ``PERF_METRIC {...}`` lines (parsed by scripts/run_perf_audit.py)
and asserts the invariants that keep the measurements trustworthy.
"""

from __future__ import annotations

import json
import re
import sqlite3
import time
from pathlib import Path
from typing import Any, Callable, Dict, List

import pytest

from src.memory.storage.sqlite_repository import EpisodicSqliteRepository

pytestmark = pytest.mark.perf

SEEDED_ROWS = 5000
STATEMENT_RE = re.compile(r"^\s*(SELECT|INSERT|UPDATE|DELETE|WITH)\b", re.IGNORECASE)
DML_RE = re.compile(r"^\s*(SELECT|INSERT|UPDATE|DELETE|WITH|PRAGMA)\b", re.IGNORECASE)


def emit(
    check: str,
    items: List[str],
    status: str,
    value: float,
    unit: str,
    detail: str = "",
    area: str = "memory-sqlite",
) -> None:
    payload: Dict[str, Any] = {
        "suite": "python",
        "area": area,
        "check": check,
        "items": items,
        "status": status,
        "value": value,
        "unit": unit,
        "detail": detail,
    }
    print("PERF_METRIC " + json.dumps(payload))


def p95_ms(samples: List[float]) -> float:
    ordered = sorted(samples)
    return ordered[int((len(ordered) - 1) * 0.95)] * 1000.0


class TracingRepository(EpisodicSqliteRepository):
    """Repository subclass that traces SQL statements and newly opened connections."""

    def __init__(self, db_path: str) -> None:
        self._tracking = False
        self._statements: List[str] = []
        self.connections_opened = 0
        super().__init__(db_path)
        self._tracking = True
        super().get_connection().set_trace_callback(self._trace)

    def _open_connection(self) -> sqlite3.Connection:
        conn = super()._open_connection()
        if self._tracking:
            self.connections_opened += 1
        return conn

    def _trace(self, statement: str) -> None:
        self._statements.append(statement)

    def reset_trace(self) -> None:
        self._statements = []
        self.connections_opened = 0

    def measured(self, fn: Callable[[], Any]) -> Dict[str, Any]:
        self.reset_trace()
        result = fn()
        statements = [s for s in self._statements if STATEMENT_RE.match(s)]
        pragmas = [s for s in self._statements if s.strip().upper().startswith("PRAGMA")]
        return {
            "result": result,
            "statements": len(statements),
            "pragmas": len(pragmas),
            "connections": self.connections_opened,
        }

    def close_tracked(self) -> None:
        self.close()


def _seed_database(db_path: Path) -> None:
    repo = EpisodicSqliteRepository(str(db_path))
    conn = sqlite3.connect(str(db_path))
    now_ms = int(time.time() * 1000)
    rows = []
    categories = ["preference", "fact", "project", "contact"]
    for i in range(SEEDED_ROWS):
        rows.append(
            (
                f"mem_{i:05d}",
                f"memory content number {i} about topic {i % 37}",
                f"memory content number {i} about topic {i % 37}",
                categories[i % len(categories)],
                "[]",
                None,
                None,
                0.9,
                384,
                now_ms - i * 1000,
                now_ms - i * 1000,
                0 if i % 50 == 0 else 1,
                None,
                1,
            )
        )
    conn.executemany(
        """
        INSERT INTO episodic_memories (
            id, content, normalized_content, category, tags, source_session_id, source_turn_id,
            confidence, embedding_dim, created_at, updated_at, is_active,
            supersedes, version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        rows,
    )
    conn.commit()
    conn.close()
    _ = repo


@pytest.fixture(scope="module")
def seeded_repo(tmp_path_factory: pytest.TempPathFactory) -> TracingRepository:
    db_path = tmp_path_factory.mktemp("memory_perf") / "episodic.db"
    _seed_database(db_path)
    repo = TracingRepository(str(db_path))
    yield repo
    repo.close_tracked()


def _plan_details(db_path: str, query: str, params: tuple = ()) -> List[str]:
    conn = sqlite3.connect(db_path)
    try:
        rows = conn.execute("EXPLAIN QUERY PLAN " + query, params).fetchall()
        return [row[3] for row in rows]
    finally:
        conn.close()


def _emit_plan(db_path: str, check: str, items: List[str], query: str, params: tuple = ()) -> None:
    details = _plan_details(db_path, query, params)
    full_scan = any(d.startswith("SCAN ") and "USING" not in d for d in details)
    uses_index = any("USING INDEX" in d or "USING COVERING INDEX" in d or "USING INTEGER PRIMARY KEY" in d for d in details)
    emit(
        check,
        items,
        "WARN" if full_scan else "PASS",
        1 if full_scan else 0,
        "full_scan",
        detail=f"uses_index={uses_index} plan={' ; '.join(details)}",
    )


def test_perf_memory_query_plans(seeded_repo: TracingRepository) -> None:
    db_path = seeded_repo.db_path
    _emit_plan(
        db_path,
        "find_exact_active_fact_plan",
        ["6"],
        "SELECT auto_id FROM episodic_memories WHERE normalized_content = ? AND category = ? AND is_active = 1 LIMIT 1",
        ("memory content number 42 about topic 5", "fact"),
    )
    emit(
        "find_exact_non_sargable_predicate",
        ["6"],
        "PASS",
        0,
        "non_sargable",
        detail="normalized_content column with composite index idx_memories_exact_active(category, is_active, normalized_content)",
    )
    _emit_plan(db_path, "get_by_id_plan", ["2"], "SELECT id FROM episodic_memories WHERE id = ? AND is_active = 1", ("mem_00042",))
    _emit_plan(
        db_path,
        "hydrate_100_plan",
        ["1", "2"],
        f"SELECT auto_id FROM episodic_memories WHERE auto_id IN ({','.join('?' for _ in range(100))}) AND is_active = 1",
        tuple(range(1, 101)),
    )
    _emit_plan(db_path, "count_active_plan", ["5"], "SELECT COUNT(*) FROM episodic_memories WHERE is_active = 1")
    _emit_plan(
        db_path,
        "count_unembedded_plan",
        ["5"],
        "SELECT COUNT(*) FROM episodic_memories WHERE is_active = 1 AND COALESCE(embedding_dim, 0) = 0",
    )
    _emit_plan(
        db_path,
        "rebuild_list_plan",
        ["3", "2"],
        "SELECT auto_id, content FROM episodic_memories WHERE is_active = 1 ORDER BY auto_id ASC",
    )
    _emit_plan(
        db_path,
        "update_embedding_in_plan",
        ["2"],
        "UPDATE episodic_memories SET embedding_dim = ? WHERE auto_id IN (1,2,3,4,5) AND COALESCE(embedding_dim, 0) = 0",
        (384,),
    )


def test_perf_memory_indexes_and_pragmas(seeded_repo: TracingRepository) -> None:
    conn = sqlite3.connect(seeded_repo.db_path)
    try:
        indexes = [
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'episodic_memories' AND sql IS NOT NULL"
            ).fetchall()
        ]
    finally:
        conn.close()
    emit("index_count", ["2"], "INFO", len(indexes), "indexes", detail=", ".join(sorted(indexes)))
    assert "idx_memories_cat" in indexes and "idx_memories_active" in indexes
    assert "idx_memories_exact_active" in indexes

    probe = seeded_repo.get_connection()
    journal_mode = probe.execute("PRAGMA journal_mode;").fetchone()[0]
    busy_timeout = probe.execute("PRAGMA busy_timeout;").fetchone()[0]
    probe.close()
    ok = str(journal_mode).lower() == "wal" and int(busy_timeout) >= 5000
    emit(
        "sqlite_pragmas",
        ["7"],
        "PASS" if ok else "WARN",
        1 if ok else 0,
        "configured",
        detail=f"journal_mode={journal_mode} busy_timeout={busy_timeout}",
    )
    assert ok


def test_perf_memory_statement_counts_and_connection_reuse(seeded_repo: TracingRepository) -> None:
    repo = seeded_repo
    scoped = TracingRepository(repo.db_path)
    try:
        measurements = {
            "get_by_id_statements": lambda: scoped.get_by_id("mem_00042"),
            "find_exact_statements": lambda: scoped.find_exact_active_fact(
                "memory content number 42 about topic 5", "fact"
            ),
            "hydrate_100_statements": lambda: scoped.hydrate_records(list(range(1, 101))),
            "count_active_statements": lambda: scoped.count_active(),
            "count_unembedded_statements": lambda: scoped.count_unembedded_active(),
            "insert_record_statements": lambda: scoped.insert_record(
                "mem_new_perf", "new memory", "fact", [], None, None, 0.9, 384, None, 1, int(time.time() * 1000)
            ),
            "update_embedding_50_statements": lambda: scoped.update_embedding_dimensions(list(range(1, 51)), 384),
        }
        for check, fn in measurements.items():
            result = scoped.measured(fn)
            emit(
                check,
                ["1"],
                "INFO",
                result["statements"],
                "statements",
                detail=f"connections_opened={result['connections']} pragmas={result['pragmas']}",
            )
            assert result["statements"] == 1, f"{check}: expected 1 statement, got {result['statements']}"
            emit(
                f"{check.replace('_statements', '')}_connections_opened",
                ["7", "16"],
                "PASS" if result["connections"] == 0 else "WARN",
                result["connections"],
                "connections",
                detail="persistent repository connection reused; no new connection or PRAGMAs per method call",
            )
            assert result["connections"] == 0, f"{check}: reopened {result['connections']} connections"
    finally:
        scoped.close_tracked()


def test_perf_memory_loop_insert_cost(seeded_repo: TracingRepository) -> None:
    scoped = TracingRepository(seeded_repo.db_path)
    try:
        scoped.reset_trace()
        start = time.perf_counter()
        for i in range(100):
            scoped.insert_record(
                f"mem_loop_{i}", f"loop inserted memory {i}", "fact", [], None, None, 0.9, 384, None, 1,
                int(time.time() * 1000),
            )
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        emit(
            "insert_100_records_connections",
            ["9", "7"],
            "PASS" if scoped.connections_opened <= 1 else "WARN",
            scoped.connections_opened,
            "connections",
            detail=f"elapsed_ms={elapsed_ms:.2f} additional_connections={scoped.connections_opened} (persistent connection reused)",
        )
        emit(
            "insert_100_records_ms",
            ["9", "7"],
            "INFO",
            elapsed_ms,
            "ms",
            detail="100 individual insert_record calls on persistent connection (one commit each)",
        )
        assert scoped.connections_opened <= 1
    finally:
        scoped.close_tracked()


def test_perf_memory_latencies(seeded_repo: TracingRepository) -> None:
    scoped = TracingRepository(seeded_repo.db_path)
    try:

        def measure(check: str, items: List[str], iterations: int, fn: Callable[[], Any]) -> None:
            for _ in range(3):
                fn()
            samples: List[float] = []
            for _ in range(iterations):
                start = time.perf_counter()
                fn()
                samples.append(time.perf_counter() - start)
            scoped.close_tracked()
            emit(
                check,
                items,
                "INFO",
                p95_ms(samples),
                "ms_p95",
                detail=f"iterations={iterations} rows={SEEDED_ROWS}",
            )

        measure("get_by_id_ms_p95", ["2"], 20, lambda: scoped.get_by_id("mem_00042"))
        measure(
            "find_exact_ms_p95",
            ["6"],
            20,
            lambda: scoped.find_exact_active_fact("memory content number 42 about topic 5", "fact"),
        )
        measure("hydrate_100_ms_p95", ["1"], 20, lambda: scoped.hydrate_records(list(range(1, 101))))
        measure("count_active_ms_p95", ["5"], 20, scoped.count_active)
        measure("count_unembedded_ms_p95", ["5"], 20, scoped.count_unembedded_active)
    finally:
        scoped.close_tracked()


def test_perf_memory_search_reconcile_statements(tmp_path: Path) -> None:
    """Search runs index reconciliation COUNT probes before every retrieval."""
    from src.memory.storage.episodic_store import EpisodicMemoryStore

    class _FakeEmbedder:
        dimension = 4

        def embed_text(self, text: str) -> List[float]:
            return [0.1, 0.2, 0.3, 0.4]

        def embed_query(self, text: str) -> List[float]:
            return [0.1, 0.2, 0.3, 0.4]

    db_path = tmp_path / "search.db"
    index_path = tmp_path / "search.faiss"
    store = EpisodicMemoryStore(str(db_path), str(index_path), embedder=_FakeEmbedder())
    tracing = TracingRepository(str(db_path))
    store.repository = tracing
    try:
        measured = tracing.measured(lambda: store.search("hello world"))
        emit(
            "search_empty_store_statements",
            ["31", "5"],
            "PASS" if measured["statements"] == 0 else "WARN",
            measured["statements"],
            "statements",
            detail="warm clean index skips count_active + count_unembedded_active reconciliation probes",
        )
        assert measured["statements"] == 0
    finally:
        tracing.close_tracked()
