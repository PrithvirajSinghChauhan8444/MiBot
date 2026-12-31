"""Episodic Memory Storage engine backed by SQLite repository and FAISS vector index."""

import logging
import os
import time
import uuid
from typing import List, Optional, Tuple

from src.memory.contracts import (
    EpisodicRecord,
    MemorySearchResponse,
    MemorySearchResult,
    RetrievalTelemetry,
)
from src.memory.embeddings import EmbeddingEngineProtocol, create_embedder
from src.memory.storage.faiss_index import FaissIndexManager
from src.memory.storage.process_lock import ProcessLock
from src.memory.storage.sqlite_repository import EpisodicSqliteRepository
from src.memory.storage.temporal_ranker import (
    RECENCY_HALF_LIFE_DAYS,
    rank_and_package_results,
)
from src.memory.telemetry.models import (
    STATUS_ERROR,
    STATUS_OK,
    RagIndexEvent,
    RagRetrievalEvent,
)
from src.memory.telemetry.recorder import (
    NullRagTelemetryRecorder,
    RagTelemetryRecorder,
)

logger = logging.getLogger(__name__)

DEFAULT_SIMILARITY_THRESHOLD = 0.60
SEMANTIC_SUPERSEDE_THRESHOLD = 0.96
RECONCILE_INTERVAL_SECONDS = 30.0


class EpisodicMemoryStore:
    """Manages long-term factual memories via SQLite metadata and FAISS vector indexing."""

    def __init__(
        self,
        db_path: str,
        index_path: str,
        embedder: Optional[EmbeddingEngineProtocol] = None,
        min_relevance_score: float = DEFAULT_SIMILARITY_THRESHOLD,
        telemetry: Optional[RagTelemetryRecorder] = None,
    ) -> None:
        self.db_path = db_path
        self.index_path = index_path
        self.min_relevance_score = min_relevance_score
        self.embedder = embedder or create_embedder()
        self.telemetry: RagTelemetryRecorder = telemetry or NullRagTelemetryRecorder()

        self._lock = ProcessLock(f"{self.index_path}.lock")
        self.repository = EpisodicSqliteRepository(self.db_path)
        self.index_manager = FaissIndexManager(
            index_path=self.index_path,
            dimension=self.embedder.dimension,
            lock=self._lock,
        )
        self._last_reconcile_monotonic = 0.0
        self._embedding_model = self._embedding_signature()
        self._last_reconcile_duration_ms = 0.0
        self._last_drift_count = 0
        self._embedding_mismatch_detected = False
        self._ensure_embedding_metadata()
        self._reconcile_index_if_needed(force=True)

    def _embedding_signature(self) -> str:
        model_name = getattr(self.embedder, "model_name", "") or type(self.embedder).__name__
        return f"{type(self.embedder).__name__}:{model_name}:dim{getattr(self.embedder, 'dimension', 0)}"

    def _ensure_embedding_metadata(self) -> None:
        stored = self.repository.get_metadata("embedding_model")
        if stored is None:
            self.repository.set_metadata("embedding_model", self._embedding_model)
            return
        if stored != self._embedding_model:
            self._embedding_mismatch_detected = True
            logger.info(
                "Embedding model mismatch detected (stored=%s current=%s); rebuilding index.",
                stored,
                self._embedding_model,
            )
            self.rebuild_index_from_sqlite()
            self.repository.set_metadata("embedding_model", self._embedding_model)

    def _index_drift(self) -> Tuple[int, int, int]:
        """Returns (active_ids, stale_ids, missing_ids) comparing SQLite to FAISS IDs."""
        active_ids = set(self.repository.list_active_auto_ids())
        indexed_ids = set(self.index_manager.indexed_ids()) if self.index_manager.total_vectors > 0 else set()
        stale_ids = indexed_ids - active_ids
        missing_ids = active_ids - indexed_ids
        return len(active_ids), len(stale_ids), len(missing_ids)

    def consistency_snapshot(self) -> dict:
        """Returns measured SQLite->FAISS drift, model version, and index-size metrics."""
        active_count, stale_count, missing_count = self._index_drift()
        index_size = self.index_manager.total_vectors
        drift = stale_count + missing_count
        denominator = max(active_count, index_size, 1)
        stored_model = self.repository.get_metadata("embedding_model")
        return {
            "sqlite_active_vectors": active_count,
            "faiss_index_size": index_size,
            "missing_vector_ids": missing_count,
            "stale_vector_ids": stale_count,
            "drift_count": drift,
            "drift_rate": round(drift / denominator, 4),
            "embedding_model_stored": stored_model or "",
            "embedding_model_current": self._embedding_model,
            "embedding_model_match": stored_model == self._embedding_model,
            "embedding_mismatch_detected": self._embedding_mismatch_detected,
            "index_file_exists": os.path.isfile(self.index_path),
            "last_reconcile_duration_ms": round(self._last_reconcile_duration_ms, 3),
        }

    def reconcile_now(self) -> dict:
        """Forces reconciliation and returns post-reconcile consistency metrics."""
        self._reconcile_index_if_needed(force=True)
        return self.consistency_snapshot()

    def _reconcile_index_if_needed(self, force: bool = False) -> None:
        """Reconstructs FAISS vector index when model version or SQLite/FAISS IDs diverge."""
        now = time.monotonic()
        if not force and (now - self._last_reconcile_monotonic) < RECONCILE_INTERVAL_SECONDS:
            return
        self._last_reconcile_monotonic = now
        reconcile_started = time.perf_counter()
        stored_model = self.repository.get_metadata("embedding_model")
        model_changed = stored_model is not None and stored_model != self._embedding_model
        active_count, stale_count, missing_count = self._index_drift()
        unembedded_count = self.repository.count_unembedded_active()
        drift_count = stale_count + missing_count
        self._last_drift_count = drift_count
        if model_changed or drift_count > 0 or unembedded_count > 0:
            if model_changed:
                self._embedding_mismatch_detected = True
            logger.info(
                "Reconciling FAISS index (sqlite active=%d index=%d stale=%d missing=%d unembedded=%d model_changed=%s).",
                active_count,
                self.index_manager.total_vectors,
                stale_count,
                missing_count,
                unembedded_count,
                model_changed,
            )
            self.rebuild_index_from_sqlite()
            if stored_model is None or model_changed:
                self.repository.set_metadata("embedding_model", self._embedding_model)
        self._last_reconcile_duration_ms = (time.perf_counter() - reconcile_started) * 1000.0

    def rebuild_index_from_sqlite(self) -> int:
        """Rebuilds the entire FAISS index directly from active records in SQLite."""
        started = time.perf_counter()
        status = STATUS_OK
        error = ""
        rebuilt = 0
        try:
            active_rows = self.repository.get_all_active_for_rebuild()
            if active_rows:
                auto_ids = [r[0] for r in active_rows]
                texts = [r[1] for r in active_rows]
                vectors = self.embedder.embed_batch(texts)
                rebuilt = self.index_manager.rebuild(auto_ids, vectors)
                if vectors:
                    self.repository.update_embedding_dimensions(auto_ids, len(vectors[0]))
            else:
                rebuilt = self.index_manager.rebuild([], [])
            return rebuilt
        except Exception as exc:
            status = STATUS_ERROR
            error = str(exc)
            raise
        finally:
            self._record_index_event(
                operation="rebuild_index",
                duration_ms=(time.perf_counter() - started) * 1000.0,
                index_size=rebuilt,
                status=status,
                error=error,
            )

    def _record_index_event(
        self,
        *,
        operation: str,
        duration_ms: float,
        index_size: int,
        category: str = "",
        record_id: str = "",
        status: str = STATUS_OK,
        error: str = "",
    ) -> None:
        try:
            self.telemetry.record_index(
                RagIndexEvent(
                    operation=operation,
                    category=category,
                    record_id=record_id,
                    duration_ms=duration_ms,
                    index_size=index_size,
                    status=status,
                    error=error,
                )
            )
        except Exception as exc:
            logger.warning("Failed to record RAG index telemetry: %s", exc)

    def _safe_index_size(self) -> int:
        """Reads index size for telemetry without letting observability break memory writes."""
        try:
            return self.index_manager.total_vectors
        except Exception as exc:
            logger.warning("Could not read FAISS index size for telemetry: %s", exc)
            return 0

    def store_fact(
        self,
        content: str,
        category: str = "note",
        tags: Optional[List[str]] = None,
        source_session_id: Optional[str] = None,
        source_turn_id: Optional[str] = None,
        confidence: float = 1.0,
    ) -> EpisodicRecord:
        """Embeds and persists an atomic factual memory while recording index telemetry."""
        started = time.perf_counter()
        status = STATUS_OK
        error = ""
        record_id = ""
        clean_category = category.strip().lower() or "note"
        try:
            record = self._store_fact_impl(
                content=content,
                category=category,
                tags=tags,
                source_session_id=source_session_id,
                source_turn_id=source_turn_id,
                confidence=confidence,
            )
            record_id = record.id
            return record
        except Exception as exc:
            status = STATUS_ERROR
            error = str(exc)
            raise
        finally:
            self._record_index_event(
                operation="store_fact",
                category=clean_category,
                record_id=record_id,
                duration_ms=(time.perf_counter() - started) * 1000.0,
                index_size=self._safe_index_size(),
                status=status,
                error=error,
            )

    def _store_fact_impl(
        self,
        content: str,
        category: str = "note",
        tags: Optional[List[str]] = None,
        source_session_id: Optional[str] = None,
        source_turn_id: Optional[str] = None,
        confidence: float = 1.0,
    ) -> EpisodicRecord:
        """Embeds and persists an atomic factual memory with deduplication and versioning."""
        clean_content = content.strip()
        if not clean_content:
            raise ValueError("Memory content cannot be empty.")

        clean_category = category.strip().lower() or "note"
        clean_tags = [t.strip() for t in (tags or []) if t.strip()]
        now_ms = int(time.time() * 1000)

        # 1. Exact Duplicate Check
        existing = self.repository.find_exact_active_fact(clean_content, clean_category)
        if existing is not None:
            auto_id, rec = existing
            merged_tags = list(dict.fromkeys(rec.tags + clean_tags))
            self.repository.update_tags(auto_id, merged_tags, now_ms)
            rec.tags = merged_tags
            rec.updated_at = now_ms
            return rec

        # 2. Semantic Near-Duplicate Check
        vector = self.embedder.embed_text(clean_content)
        dim = len(vector)
        supersedes_id, new_version = self._check_semantic_supersession(vector, clean_category, now_ms)

        # 3. Insert fresh record into SQLite
        mem_id = f"mem_{uuid.uuid4().hex[:12]}"
        auto_id = self.repository.insert_record(
            mem_id=mem_id,
            content=clean_content,
            category=clean_category,
            tags=clean_tags,
            source_session_id=source_session_id,
            source_turn_id=source_turn_id,
            confidence=confidence,
            embedding_dim=dim,
            supersedes_id=supersedes_id,
            version=new_version,
            timestamp_ms=now_ms,
        )

        # 4. Add to FAISS index
        self.index_manager.add_vector(auto_id, vector)

        return EpisodicRecord(
            id=mem_id,
            content=clean_content,
            category=clean_category,
            tags=clean_tags,
            source_session_id=source_session_id,
            source_turn_id=source_turn_id,
            confidence=confidence,
            embedding_dim=dim,
            created_at=now_ms,
            updated_at=now_ms,
            is_active=True,
            supersedes=supersedes_id,
            version=new_version,
        )

    def _check_semantic_supersession(
        self, vector: List[float], clean_category: str, now_ms: int
    ) -> Tuple[Optional[str], int]:
        """Detects near-duplicate in same category and marks superseded."""
        supersedes_id: Optional[str] = None
        new_version = 1

        if self.index_manager.total_vectors > 0:
            scores, ids = self.index_manager.search_nearest(vector, 1)
            if scores and scores[0] >= SEMANTIC_SUPERSEDE_THRESHOLD:
                near_auto_id = ids[0]
                if near_auto_id != -1:
                    info = self.repository.get_superseded_info(near_auto_id)
                    if info and info[1].lower() == clean_category:
                        supersedes_id = info[0]
                        new_version = info[2] + 1
                        self.repository.soft_delete(near_auto_id, "superseded", now_ms)
                        self.index_manager.remove_ids([near_auto_id])

        return (supersedes_id, new_version)

    def search(
        self,
        query: str,
        category: Optional[str] = None,
        top_k: int = 3,
    ) -> MemorySearchResponse:
        """Retrieves memories using semantic vector similarity and records retrieval telemetry."""
        started = time.perf_counter()
        status = STATUS_OK
        error = ""
        reconcile_latency_ms = 0.0
        embed_latency_ms = 0.0
        index_latency_ms = 0.0
        rank_latency_ms = 0.0
        probe_k = 0
        candidate_count = 0
        response: Optional[MemorySearchResponse] = None
        try:
            reconcile_started = time.perf_counter()
            self._reconcile_index_if_needed()
            reconcile_latency_ms = (time.perf_counter() - reconcile_started) * 1000.0
            response, probe_k, candidate_count, latencies = self._search_impl(
                query=query,
                category=category,
                top_k=top_k,
            )
            embed_latency_ms, index_latency_ms, rank_latency_ms = latencies
            return response
        except Exception as exc:
            status = STATUS_ERROR
            error = str(exc)
            raise
        finally:
            if response is None:
                response = MemorySearchResponse(
                    results=[],
                    telemetry=RetrievalTelemetry(
                        embed_latency_ms=embed_latency_ms,
                        index_latency_ms=index_latency_ms,
                        top_score=0.0,
                        chunks_returned=0,
                    ),
                )
            event = RagRetrievalEvent.from_response(
                query=query,
                category=category or "",
                top_k=top_k,
                probe_k=probe_k,
                index_size=self._safe_index_size(),
                candidate_count=candidate_count,
                min_relevance_score=self.min_relevance_score,
                reconcile_latency_ms=reconcile_latency_ms,
                embed_latency_ms=embed_latency_ms,
                index_latency_ms=index_latency_ms,
                rank_latency_ms=rank_latency_ms,
                total_latency_ms=(time.perf_counter() - started) * 1000.0,
                telemetry=response.telemetry,
                status=status,
                error=error,
            )
            try:
                self.telemetry.record_retrieval(event)
            except Exception as exc:
                logger.warning("Failed to record RAG retrieval telemetry: %s", exc)

    def _search_impl(
        self,
        query: str,
        category: Optional[str],
        top_k: int,
    ) -> Tuple[MemorySearchResponse, int, int, Tuple[float, float, float]]:
        """Runs the retrieval pipeline and returns response plus measured probe and latency details."""
        clean_query = query.strip()
        if not clean_query or self.index_manager.total_vectors == 0:
            telemetry = RetrievalTelemetry(
                embed_latency_ms=0.0,
                index_latency_ms=0.0,
                top_score=0.0,
                chunks_returned=0,
            )
            return MemorySearchResponse(results=[], telemetry=telemetry), 0, 0, (0.0, 0.0, 0.0)

        # 1. Embed query
        t0 = time.perf_counter()
        if hasattr(self.embedder, "embed_query"):
            query_vector = self.embedder.embed_query(clean_query)
        else:
            query_vector = self.embedder.embed_text(clean_query)
        embed_latency_ms = (time.perf_counter() - t0) * 1000.0

        # 2. Dynamic probe depth
        t1 = time.perf_counter()
        total_vectors = self.index_manager.total_vectors
        probe_k = min(total_vectors, max(top_k * 10, 50)) if category else min(total_vectors, max(top_k * 4, 10))
        raw_scores, raw_ids = self.index_manager.search_nearest(query_vector, probe_k)
        index_latency_ms = (time.perf_counter() - t1) * 1000.0

        # 3. Filter candidates by threshold
        candidates: List[Tuple[int, float]] = []
        for auto_id, score in zip(raw_ids, raw_scores):
            if auto_id != -1 and score >= self.min_relevance_score:
                candidates.append((auto_id, float(score)))

        if not candidates:
            telemetry = RetrievalTelemetry(
                embed_latency_ms=embed_latency_ms,
                index_latency_ms=index_latency_ms,
                top_score=float(raw_scores[0]) if raw_scores else 0.0,
                chunks_returned=0,
            )
            return (
                MemorySearchResponse(results=[], telemetry=telemetry),
                probe_k,
                0,
                (embed_latency_ms, index_latency_ms, 0.0),
            )

        # 4. Hydrate & Rank
        rank_started = time.perf_counter()
        target_ids = [c[0] for c in candidates]
        records_by_auto_id = self.repository.hydrate_records(target_ids)
        now_ms = int(time.time() * 1000)

        matched_results = rank_and_package_results(
            records_by_auto_id=records_by_auto_id,
            candidates=candidates,
            category_filter=category,
            top_k=top_k,
            now_ms=now_ms,
        )
        rank_latency_ms = (time.perf_counter() - rank_started) * 1000.0

        top_score = matched_results[0].score if matched_results else (candidates[0][1] if candidates else 0.0)
        telemetry = RetrievalTelemetry(
            embed_latency_ms=embed_latency_ms,
            index_latency_ms=index_latency_ms,
            top_score=top_score,
            chunks_returned=len(matched_results),
        )

        return (
            MemorySearchResponse(results=matched_results, telemetry=telemetry),
            probe_k,
            len(candidates),
            (embed_latency_ms, index_latency_ms, rank_latency_ms),
        )

    def delete(self, memory_id: str, reason: Optional[str] = None) -> bool:
        """Deletes a memory record with audit trail, updating SQLite and FAISS."""
        started = time.perf_counter()
        status = STATUS_OK
        error = ""
        try:
            auto_id = self.repository.find_auto_id_by_string_id(memory_id)
            if auto_id is None:
                return False

            now_ms = int(time.time() * 1000)
            self.repository.soft_delete(auto_id, reason or "user_deleted", now_ms)
            self.index_manager.remove_ids([auto_id])
            return True
        except Exception as exc:
            status = STATUS_ERROR
            error = str(exc)
            raise
        finally:
            self._record_index_event(
                operation="delete_fact",
                record_id=memory_id,
                duration_ms=(time.perf_counter() - started) * 1000.0,
                index_size=self._safe_index_size(),
                status=status,
                error=error,
            )

    def get_by_id(self, memory_id: str) -> Optional[EpisodicRecord]:
        """Fetches a single active memory record by its string ID."""
        return self.repository.get_by_id(memory_id)

    @property
    def total_records(self) -> int:
        """Returns the total number of active episodic memory records in SQLite."""
        return self.repository.count_active()
