"""SQLite Repository for Episodic Memory records, migrations, and audit trails."""

import json
import os
import sqlite3
import threading
import time
from contextlib import contextmanager
from typing import Dict, Iterator, List, Optional, Tuple

from src.memory.contracts import EpisodicRecord


class EpisodicSqliteRepository:
    """Manages SQLite schema, persistence, audit trails, and queries for episodic memory."""

    def __init__(self, db_path: str) -> None:
        self.db_path = os.path.abspath(os.path.expanduser(db_path))
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        self._lock = threading.RLock()
        self._conn: Optional[sqlite3.Connection] = None
        self._init_sqlite()

    def _open_connection(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=10.0, check_same_thread=False)
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA busy_timeout=5000;")
        return conn

    def _ensure_connection(self) -> sqlite3.Connection:
        if self._conn is None:
            self._conn = self._open_connection()
        return self._conn

    def get_connection(self) -> sqlite3.Connection:
        """Returns the persistent SQLite connection configured once with WAL and busy timeout."""
        with self._lock:
            return self._ensure_connection()

    @contextmanager
    def _connection(self) -> Iterator[sqlite3.Connection]:
        """Yields the shared connection under the repository lock, rolling back on error."""
        with self._lock:
            conn = self._ensure_connection()
            try:
                yield conn
            except Exception:
                conn.rollback()
                raise

    def close(self) -> None:
        """Closes the persistent connection, if open."""
        with self._lock:
            if self._conn is not None:
                self._conn.close()
                self._conn = None

    def _init_sqlite(self) -> None:
        """Initializes episodic_memories schema with versioning, audit, and normalized lookup support."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                CREATE TABLE IF NOT EXISTS episodic_memories (
                    auto_id INTEGER PRIMARY KEY AUTOINCREMENT,
                    id TEXT UNIQUE NOT NULL,
                    content TEXT NOT NULL,
                    normalized_content TEXT NOT NULL DEFAULT '',
                    category TEXT NOT NULL,
                    tags TEXT DEFAULT '[]',
                    source_session_id TEXT,
                    source_turn_id TEXT,
                    confidence REAL DEFAULT 1.0,
                    embedding_dim INTEGER NOT NULL,
                    created_at INTEGER NOT NULL,
                    updated_at INTEGER NOT NULL,
                    is_active INTEGER DEFAULT 1,
                    supersedes TEXT,
                    version INTEGER DEFAULT 1,
                    deletion_reason TEXT
                );
            """)
            cursor.execute("PRAGMA table_info(episodic_memories);")
            existing_columns = {row[1] for row in cursor}
            # Apply backward-compatible migrations
            migrations = [
                ("is_active", "INTEGER DEFAULT 1"),
                ("supersedes", "TEXT"),
                ("version", "INTEGER DEFAULT 1"),
                ("deletion_reason", "TEXT"),
                ("normalized_content", "TEXT NOT NULL DEFAULT ''"),
            ]
            added_normalized = False
            for col_name, col_type in migrations:
                if col_name in existing_columns:
                    continue
                cursor.execute(f"ALTER TABLE episodic_memories ADD COLUMN {col_name} {col_type};")
                if col_name == "normalized_content":
                    added_normalized = True
            if added_normalized:
                cursor.execute(
                    "UPDATE episodic_memories SET normalized_content = LOWER(TRIM(content))"
                )

            cursor.execute("""
                CREATE TABLE IF NOT EXISTS memory_metadata (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
            """)
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_memories_cat ON episodic_memories(category);")
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_memories_time ON episodic_memories(created_at DESC);")
            cursor.execute("CREATE INDEX IF NOT EXISTS idx_memories_active ON episodic_memories(is_active);")
            cursor.execute(
                "CREATE INDEX IF NOT EXISTS idx_memories_exact_active "
                "ON episodic_memories(category, is_active, normalized_content);"
            )
            conn.commit()

    def find_exact_active_fact(self, content: str, category: str) -> Optional[Tuple[int, EpisodicRecord]]:
        """Checks if an identical active factual statement exists."""
        clean_content = content.strip().lower()
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT auto_id, id, content, category, tags, source_session_id,
                       source_turn_id, confidence, embedding_dim, created_at, updated_at,
                       is_active, supersedes, version
                FROM episodic_memories
                WHERE normalized_content = ? AND category = ? AND is_active = 1
                LIMIT 1
                """,
                (clean_content, category),
            )
            row = cursor.fetchone()
            if not row:
                return None

            rec = EpisodicRecord(
                id=row[1],
                content=row[2],
                category=row[3],
                tags=json.loads(row[4] or "[]"),
                source_session_id=row[5],
                source_turn_id=row[6],
                confidence=row[7],
                embedding_dim=row[8],
                created_at=row[9],
                updated_at=row[10],
                is_active=bool(row[11]),
                supersedes=row[12],
                version=row[13] or 1,
            )
            return (row[0], rec)

    def update_tags(self, auto_id: int, tags: List[str], updated_at_ms: int) -> None:
        """Updates tags and timestamp for an existing memory record."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "UPDATE episodic_memories SET tags = ?, updated_at = ? WHERE auto_id = ?",
                (json.dumps(tags), updated_at_ms, auto_id),
            )
            conn.commit()

    def get_superseded_info(self, auto_id: int) -> Optional[Tuple[str, str, int]]:
        """Returns (id, category, version) for an active record."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT id, category, version FROM episodic_memories WHERE auto_id = ? AND is_active = 1",
                (auto_id,),
            )
            row = cursor.fetchone()
            if row:
                return (row[0], row[1], row[2] or 1)
        return None

    def soft_delete(self, auto_id: int, reason: str, updated_at_ms: int) -> None:
        """Marks a record as inactive with an audit reason."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "UPDATE episodic_memories SET is_active = 0, deletion_reason = ?, updated_at = ? WHERE auto_id = ?",
                (reason, updated_at_ms, auto_id),
            )
            conn.commit()

    def insert_record(
        self,
        mem_id: str,
        content: str,
        category: str,
        tags: List[str],
        source_session_id: Optional[str],
        source_turn_id: Optional[str],
        confidence: float,
        embedding_dim: int,
        supersedes_id: Optional[str],
        version: int,
        timestamp_ms: int,
    ) -> int:
        """Inserts a new active memory record and returns its SQLite auto_id."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                INSERT INTO episodic_memories (
                    id, content, normalized_content, category, tags, source_session_id, source_turn_id,
                    confidence, embedding_dim, created_at, updated_at, is_active,
                    supersedes, version
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
                """,
                (
                    mem_id,
                    content,
                    content.strip().lower(),
                    category,
                    json.dumps(tags),
                    source_session_id,
                    source_turn_id,
                    confidence,
                    embedding_dim,
                    timestamp_ms,
                    timestamp_ms,
                    supersedes_id,
                    version,
                ),
            )
            auto_id = cursor.lastrowid
            conn.commit()
            return auto_id

    def hydrate_records(self, auto_ids: List[int]) -> Dict[int, EpisodicRecord]:
        """Hydrates multiple active EpisodicRecord instances by auto_id."""
        if not auto_ids:
            return {}

        placeholders = ",".join("?" for _ in auto_ids)
        records: Dict[int, EpisodicRecord] = {}

        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                f"""
                SELECT auto_id, id, content, category, tags, source_session_id,
                       source_turn_id, confidence, embedding_dim, created_at, updated_at,
                       is_active, supersedes, version
                FROM episodic_memories
                WHERE auto_id IN ({placeholders}) AND is_active = 1
                """,
                auto_ids,
            )
            for row in cursor:
                aid = row[0]
                records[aid] = EpisodicRecord(
                    id=row[1],
                    content=row[2],
                    category=row[3],
                    tags=json.loads(row[4] or "[]"),
                    source_session_id=row[5],
                    source_turn_id=row[6],
                    confidence=row[7],
                    embedding_dim=row[8],
                    created_at=row[9],
                    updated_at=row[10],
                    is_active=bool(row[11]),
                    supersedes=row[12],
                    version=row[13] or 1,
                )
        return records

    def get_by_id(self, memory_id: str) -> Optional[EpisodicRecord]:
        """Fetches a single active record by string id."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                """
                SELECT id, content, category, tags, source_session_id, source_turn_id,
                       confidence, embedding_dim, created_at, updated_at, is_active,
                       supersedes, version
                FROM episodic_memories
                WHERE id = ? AND is_active = 1
                """,
                (memory_id.strip(),),
            )
            row = cursor.fetchone()
            if not row:
                return None
            return EpisodicRecord(
                id=row[0],
                content=row[1],
                category=row[2],
                tags=json.loads(row[3] or "[]"),
                source_session_id=row[4],
                source_turn_id=row[5],
                confidence=row[6],
                embedding_dim=row[7],
                created_at=row[8],
                updated_at=row[9],
                is_active=bool(row[10]),
                supersedes=row[11],
                version=row[12] or 1,
            )

    def find_auto_id_by_string_id(self, memory_id: str) -> Optional[int]:
        """Returns auto_id for an active memory string id."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT auto_id FROM episodic_memories WHERE id = ? AND is_active = 1",
                (memory_id.strip(),),
            )
            row = cursor.fetchone()
            return row[0] if row else None

    def get_metadata(self, key: str) -> Optional[str]:
        """Reads a persisted memory-store metadata value."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT value FROM memory_metadata WHERE key = ?", (key,))
            row = cursor.fetchone()
            return str(row[0]) if row else None

    def set_metadata(self, key: str, value: str) -> None:
        """Persists a memory-store metadata value atomically."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "INSERT INTO memory_metadata (key, value) VALUES (?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, value),
            )
            conn.commit()

    def list_active_auto_ids(self) -> List[int]:
        """Returns active SQLite auto_ids for vector-index consistency checks."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT auto_id FROM episodic_memories WHERE is_active = 1 ORDER BY auto_id ASC")
            return [int(row[0]) for row in cursor]

    def get_all_active_for_rebuild(self) -> List[Tuple[int, str]]:
        """Returns list of (auto_id, content) for all active records."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT auto_id, content FROM episodic_memories WHERE is_active = 1 ORDER BY auto_id ASC"
            )
            return list(cursor)

    def count_active(self) -> int:
        """Returns total active record count."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute("SELECT COUNT(*) FROM episodic_memories WHERE is_active = 1")
            row = cursor.fetchone()
            return row[0] if row else 0

    def count_unembedded_active(self) -> int:
        """Returns active record count still missing vector embeddings (embedding_dim = 0)."""
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                "SELECT COUNT(*) FROM episodic_memories WHERE is_active = 1 AND COALESCE(embedding_dim, 0) = 0"
            )
            row = cursor.fetchone()
            return row[0] if row else 0

    def update_embedding_dimensions(self, auto_ids: List[int], dim: int) -> None:
        """Updates embedding_dim for active records after index reconstruction."""
        if not auto_ids or dim <= 0:
            return
        placeholders = ",".join("?" for _ in auto_ids)
        with self._connection() as conn:
            cursor = conn.cursor()
            cursor.execute(
                f"UPDATE episodic_memories SET embedding_dim = ? WHERE auto_id IN ({placeholders}) AND COALESCE(embedding_dim, 0) = 0",
                [dim, *auto_ids],
            )
            conn.commit()
