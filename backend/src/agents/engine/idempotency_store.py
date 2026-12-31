"""SQLite-backed durable idempotency store for cross-dispatcher side-effect dedupe."""

from __future__ import annotations

import json
import os
import sqlite3
import threading
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Union

from src.agents.contracts import ToolCallResult

DEFAULT_CLAIM_TIMEOUT_SECONDS = 300.0

_STATE_PENDING = "pending"
_STATE_SUCCEEDED = "succeeded"


@dataclass(frozen=True)
class IdempotencyClaim:
    """Outcome of atomically claiming or reading an idempotency key."""

    status: str
    owner_token: str = ""
    result: Optional[ToolCallResult] = None


class SqliteIdempotencyStore:
    """Thread-safe SQLite store with WAL, atomic claims, TTL, and retention cap.

    The connection and schema are created lazily on first use so constructing a
    cache from runtime config does not touch the filesystem until a keyed tool
    call actually needs durability.
    """

    def __init__(
        self,
        db_path: Union[str, Path],
        *,
        ttl_seconds: Optional[float] = 86400.0,
        max_entries: int = 10_000,
        claim_timeout_seconds: float = DEFAULT_CLAIM_TIMEOUT_SECONDS,
        clock: Optional[Callable[[], float]] = None,
    ) -> None:
        resolved = str(db_path).strip()
        if resolved != ":memory:":
            resolved = os.path.abspath(os.path.expanduser(os.path.expandvars(resolved)))
        self.db_path = resolved
        self.ttl_seconds = ttl_seconds if ttl_seconds and ttl_seconds > 0 else None
        self.max_entries = max_entries if max_entries and max_entries > 0 else None
        self.claim_timeout_seconds = claim_timeout_seconds
        self._clock = clock or time.time
        self._lock = threading.RLock()
        self._conn: Optional[sqlite3.Connection] = None

    def acquire(self, key: str) -> IdempotencyClaim:
        """Atomically returns a cached result, waits on a pending claim, or claims the key."""
        now = self._clock()
        with self._lock:
            conn = self._ensure_connection()
            self._begin(conn)
            try:
                self._delete_expired(conn, now)
                row = conn.execute(
                    """
                    SELECT state, claimed_at, call_id, output, is_error, artifact_path, attachments
                    FROM idempotency_entries
                    WHERE idempotency_key = ?
                    """,
                    (key,),
                ).fetchone()
                if row is not None:
                    state = str(row[0])
                    if state == _STATE_SUCCEEDED:
                        conn.execute("COMMIT")
                        return IdempotencyClaim(
                            status="cached",
                            result=self._row_to_result(row),
                        )
                    if state == _STATE_PENDING and float(row[1]) > now - self.claim_timeout_seconds:
                        conn.execute("COMMIT")
                        return IdempotencyClaim(status="pending")

                owner_token = uuid.uuid4().hex
                conn.execute(
                    """
                    INSERT INTO idempotency_entries (
                        idempotency_key, state, owner_token, call_id, output, is_error,
                        artifact_path, attachments, claimed_at, completed_at, expires_at
                    ) VALUES (?, ?, ?, '', '', 0, NULL, '[]', ?, NULL, NULL)
                    ON CONFLICT(idempotency_key) DO UPDATE SET
                        state = excluded.state,
                        owner_token = excluded.owner_token,
                        call_id = '',
                        output = '',
                        is_error = 0,
                        artifact_path = NULL,
                        attachments = '[]',
                        claimed_at = excluded.claimed_at,
                        completed_at = NULL,
                        expires_at = NULL
                    """,
                    (key, _STATE_PENDING, owner_token, now),
                )
                conn.execute("COMMIT")
                return IdempotencyClaim(status="acquired", owner_token=owner_token)
            except Exception:
                self._rollback(conn)
                raise

    def complete(self, key: str, owner_token: str, result: ToolCallResult) -> bool:
        """Commits a successful result and enforces TTL/retention cleanup atomically."""
        now = self._clock()
        expires_at = now + self.ttl_seconds if self.ttl_seconds is not None else None
        with self._lock:
            conn = self._ensure_connection()
            self._begin(conn)
            try:
                cursor = conn.execute(
                    """
                    UPDATE idempotency_entries
                    SET state = ?, call_id = ?, output = ?, is_error = ?, artifact_path = ?,
                        attachments = ?, completed_at = ?, expires_at = ?
                    WHERE idempotency_key = ? AND owner_token = ? AND state = ?
                    """,
                    (
                        _STATE_SUCCEEDED,
                        result.call_id,
                        result.output,
                        1 if result.is_error else 0,
                        result.artifact_path,
                        json.dumps(list(result.attachments or []), ensure_ascii=False),
                        now,
                        expires_at,
                        key,
                        owner_token,
                        _STATE_PENDING,
                    ),
                )
                updated = cursor.rowcount > 0
                if updated:
                    self._delete_expired(conn, now)
                    self._enforce_retention_cap(conn)
                conn.execute("COMMIT")
                return updated
            except Exception:
                self._rollback(conn)
                raise

    def release(self, key: str, owner_token: str) -> None:
        """Drops a pending claim after a failed side effect so retries can proceed."""
        with self._lock:
            conn = self._ensure_connection()
            self._begin(conn)
            try:
                conn.execute(
                    """
                    DELETE FROM idempotency_entries
                    WHERE idempotency_key = ? AND owner_token = ? AND state = ?
                    """,
                    (key, owner_token, _STATE_PENDING),
                )
                conn.execute("COMMIT")
            except Exception:
                self._rollback(conn)
                raise

    def cached_keys(self) -> List[str]:
        """Returns sorted non-expired cached keys."""
        now = self._clock()
        with self._lock:
            conn = self._ensure_connection()
            rows = conn.execute(
                """
                SELECT idempotency_key
                FROM idempotency_entries
                WHERE state = ? AND (expires_at IS NULL OR expires_at > ?)
                """,
                (_STATE_SUCCEEDED, now),
            ).fetchall()
        return sorted(str(row[0]) for row in rows)

    def prune(self, now: Optional[float] = None) -> int:
        """Deletes expired/stale rows and trims completed rows to the retention cap."""
        effective_now = self._clock() if now is None else float(now)
        with self._lock:
            conn = self._ensure_connection()
            self._begin(conn)
            try:
                deleted = self._delete_expired(conn, effective_now)
                deleted += self._enforce_retention_cap(conn)
                conn.execute("COMMIT")
                return deleted
            except Exception:
                self._rollback(conn)
                raise

    def close(self) -> None:
        """Closes the persistent SQLite connection if opened."""
        with self._lock:
            if self._conn is not None:
                self._conn.close()
                self._conn = None

    def _ensure_connection(self) -> sqlite3.Connection:
        if self._conn is not None:
            return self._conn
        if self.db_path != ":memory:":
            parent = os.path.dirname(self.db_path)
            if parent:
                os.makedirs(parent, exist_ok=True)
        conn = sqlite3.connect(
            self.db_path,
            timeout=10.0,
            check_same_thread=False,
            isolation_level=None,
        )
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA synchronous=NORMAL;")
        conn.execute("PRAGMA busy_timeout=10000;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS idempotency_entries (
                idempotency_key TEXT PRIMARY KEY,
                state TEXT NOT NULL,
                owner_token TEXT NOT NULL DEFAULT '',
                call_id TEXT NOT NULL DEFAULT '',
                output TEXT NOT NULL DEFAULT '',
                is_error INTEGER NOT NULL DEFAULT 0,
                artifact_path TEXT,
                attachments TEXT NOT NULL DEFAULT '[]',
                claimed_at REAL NOT NULL,
                completed_at REAL,
                expires_at REAL
            )
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_idempotency_entries_expires_at "
            "ON idempotency_entries(expires_at)"
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_idempotency_entries_completed_at "
            "ON idempotency_entries(completed_at)"
        )
        self._conn = conn
        return conn

    @staticmethod
    def _begin(conn: sqlite3.Connection) -> None:
        conn.execute("BEGIN IMMEDIATE")

    @staticmethod
    def _rollback(conn: sqlite3.Connection) -> None:
        try:
            conn.execute("ROLLBACK")
        except sqlite3.Error:
            pass

    def _delete_expired(self, conn: sqlite3.Connection, now: float) -> int:
        expired = conn.execute(
            """
            DELETE FROM idempotency_entries
            WHERE expires_at IS NOT NULL AND expires_at <= ?
            """,
            (now,),
        ).rowcount
        stale_pending = conn.execute(
            """
            DELETE FROM idempotency_entries
            WHERE state = ? AND claimed_at <= ?
            """,
            (_STATE_PENDING, now - self.claim_timeout_seconds),
        ).rowcount
        return int(expired) + int(stale_pending)

    def _enforce_retention_cap(self, conn: sqlite3.Connection) -> int:
        if self.max_entries is None:
            return 0
        row = conn.execute(
            "SELECT COUNT(*) FROM idempotency_entries WHERE state = ?",
            (_STATE_SUCCEEDED,),
        ).fetchone()
        total = int(row[0]) if row else 0
        overflow = total - self.max_entries
        if overflow <= 0:
            return 0
        cursor = conn.execute(
            """
            DELETE FROM idempotency_entries
            WHERE idempotency_key IN (
                SELECT idempotency_key
                FROM idempotency_entries
                WHERE state = ?
                ORDER BY COALESCE(completed_at, claimed_at) ASC
                LIMIT ?
            )
            """,
            (_STATE_SUCCEEDED, overflow),
        )
        return int(cursor.rowcount)

    @staticmethod
    def _row_to_result(row: tuple[Any, ...]) -> ToolCallResult:
        raw_attachments = row[6]
        attachments: List[Dict[str, Any]] = []
        if raw_attachments:
            try:
                parsed = json.loads(str(raw_attachments))
                if isinstance(parsed, list):
                    attachments = [item for item in parsed if isinstance(item, dict)]
            except json.JSONDecodeError:
                attachments = []
        return ToolCallResult(
            call_id=str(row[2] or ""),
            output=str(row[3] or ""),
            is_error=bool(row[4]),
            artifact_path=row[5],
            attachments=attachments,
        )
