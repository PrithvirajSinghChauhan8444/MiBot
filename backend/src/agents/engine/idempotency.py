"""Idempotency enforcement for side-effecting tool executions."""

from __future__ import annotations

import asyncio
import os
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Awaitable, Callable, Dict, List, Optional, Union

from src.agents.contracts import ToolCallResult
from src.agents.engine.idempotency_store import (
    DEFAULT_CLAIM_TIMEOUT_SECONDS,
    SqliteIdempotencyStore,
)

DEFAULT_IDEMPOTENCY_TTL_SECONDS = 86400.0
DEFAULT_IDEMPOTENCY_MAX_ENTRIES = 10_000
ENV_IDEMPOTENCY_DB_PATH = "AI_ASSISTANT_IDEMPOTENCY_DB_PATH"


@dataclass(frozen=True)
class IdempotencyConfig:
    """Runtime idempotency settings resolved from system config and environment."""

    db_path: Optional[str] = None
    ttl_seconds: Optional[float] = DEFAULT_IDEMPOTENCY_TTL_SECONDS
    max_entries: int = DEFAULT_IDEMPOTENCY_MAX_ENTRIES
    claim_timeout_seconds: float = DEFAULT_CLAIM_TIMEOUT_SECONDS


@dataclass
class IdempotencyMetrics:
    attempts: int = 0
    executed: int = 0
    prevented_duplicates: int = 0
    in_flight_waits: int = 0

    def to_dict(self) -> Dict[str, int]:
        return {
            "attempts": self.attempts,
            "executed": self.executed,
            "prevented_duplicates": self.prevented_duplicates,
            "in_flight_waits": self.in_flight_waits,
        }


def _parse_optional_seconds(value: Any, default: Optional[float]) -> Optional[float]:
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return default
    numeric = float(value)
    return numeric if numeric > 0 else None


def _parse_positive_float(value: Any, default: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return default
    numeric = float(value)
    return numeric if numeric > 0 else default


def _parse_positive_int(value: Any, default: int) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return default
    numeric = int(value)
    return numeric if numeric > 0 else default


def _resolve_workspace_dir(system_cfg: Dict[str, Any]) -> Path:
    candidates = (
        os.environ.get("AI_ASSISTANT_WORKSPACE_DIR", "").strip(),
        str(system_cfg.get("workspace_dir") or "").strip(),
    )
    for raw in candidates:
        if raw:
            return Path(os.path.abspath(os.path.expanduser(os.path.expandvars(raw))))
    from src.config_paths import default_external_workspace_dir

    return default_external_workspace_dir()


def _resolve_db_path(
    raw_path: str,
    workspace_dir: Path,
) -> str:
    expanded = raw_path.replace("{workspace_dir}", str(workspace_dir))
    expanded = os.path.expanduser(os.path.expandvars(expanded))
    candidate = Path(expanded)
    if not candidate.is_absolute():
        candidate = workspace_dir / candidate
    return str(candidate.resolve())


def load_idempotency_config() -> IdempotencyConfig:
    """Resolves durable idempotency settings from system.json and environment at call time."""
    system_cfg: Dict[str, Any] = {}
    try:
        from src.agents.factory import load_system_config

        loaded = load_system_config()
        if isinstance(loaded, dict):
            system_cfg = loaded
    except (ImportError, OSError, ValueError):
        system_cfg = {}

    raw_block = system_cfg.get("idempotency")
    block: Dict[str, Any] = raw_block if isinstance(raw_block, dict) else {}
    workspace_dir = _resolve_workspace_dir(system_cfg)
    ttl_seconds = _parse_optional_seconds(
        block.get("ttl_seconds"), DEFAULT_IDEMPOTENCY_TTL_SECONDS
    )
    max_entries = _parse_positive_int(
        block.get("max_entries"), DEFAULT_IDEMPOTENCY_MAX_ENTRIES
    )
    claim_timeout_seconds = _parse_positive_float(
        block.get("claim_timeout_seconds"), DEFAULT_CLAIM_TIMEOUT_SECONDS
    )

    if block.get("enabled") is False:
        return IdempotencyConfig(
            db_path=None,
            ttl_seconds=ttl_seconds,
            max_entries=max_entries,
            claim_timeout_seconds=claim_timeout_seconds,
        )

    env_path = os.environ.get(ENV_IDEMPOTENCY_DB_PATH, "").strip()
    configured_path = env_path or str(
        block.get("db_path") or system_cfg.get("idempotency_db_path") or ""
    ).strip()
    if configured_path:
        db_path = _resolve_db_path(configured_path, workspace_dir)
    else:
        db_path = str(workspace_dir / "data" / "idempotency.db")
    return IdempotencyConfig(
        db_path=db_path,
        ttl_seconds=ttl_seconds,
        max_entries=max_entries,
        claim_timeout_seconds=claim_timeout_seconds,
    )


def build_idempotency_cache_from_config() -> "IdempotencyCache":
    """Builds a cache wired to the runtime-configured durable SQLite path."""
    config = load_idempotency_config()
    return IdempotencyCache(
        db_path=config.db_path,
        ttl_seconds=config.ttl_seconds,
        max_entries=config.max_entries,
        claim_timeout_seconds=config.claim_timeout_seconds,
    )


class IdempotencyCache:
    """Deduplicates tool executions keyed by the tool call's idempotency_key.

    With no ``db_path`` configured, successful results are cached in memory for
    the lifetime of this cache instance (backwards-compatible fallback). With a
    ``db_path``, successful results are persisted in SQLite so duplicates across
    dispatcher instances, workers, and process restarts are replayed without
    re-running the side effect. Errors are never cached so transient failures can
    be retried.
    """

    def __init__(
        self,
        db_path: Optional[Union[str, Path]] = None,
        *,
        ttl_seconds: Optional[float] = DEFAULT_IDEMPOTENCY_TTL_SECONDS,
        max_entries: Optional[int] = DEFAULT_IDEMPOTENCY_MAX_ENTRIES,
        claim_timeout_seconds: float = DEFAULT_CLAIM_TIMEOUT_SECONDS,
        poll_interval_seconds: float = 0.02,
        wait_timeout_seconds: float = 60.0,
        clock: Optional[Callable[[], float]] = None,
    ) -> None:
        resolved_path = str(db_path).strip() if db_path is not None else ""
        self._clock = clock or time.time
        self._results: Dict[str, ToolCallResult] = {}
        self._locks: Dict[str, asyncio.Lock] = {}
        self._metrics = IdempotencyMetrics()
        self._poll_interval_seconds = poll_interval_seconds
        self._wait_timeout_seconds = wait_timeout_seconds
        self._store: Optional[SqliteIdempotencyStore] = None
        if resolved_path:
            self._store = SqliteIdempotencyStore(
                resolved_path,
                ttl_seconds=ttl_seconds,
                max_entries=max_entries if max_entries is not None else 0,
                claim_timeout_seconds=claim_timeout_seconds,
                clock=self._clock,
            )

    @property
    def db_path(self) -> Optional[str]:
        return self._store.db_path if self._store is not None else None

    @property
    def is_durable(self) -> bool:
        return self._store is not None

    def metrics(self) -> IdempotencyMetrics:
        return IdempotencyMetrics(
            attempts=self._metrics.attempts,
            executed=self._metrics.executed,
            prevented_duplicates=self._metrics.prevented_duplicates,
            in_flight_waits=self._metrics.in_flight_waits,
        )

    def cached_keys(self) -> List[str]:
        if self._store is not None:
            return self._store.cached_keys()
        return sorted(self._results.keys())

    def prune(self) -> int:
        """Prunes expired/overflow durable entries; no-op for in-memory caches."""
        if self._store is not None:
            return self._store.prune()
        return 0

    def close(self) -> None:
        if self._store is not None:
            self._store.close()

    async def execute_once(
        self,
        key: str,
        factory: Callable[[], Awaitable[ToolCallResult]],
        *,
        call_id: Optional[str] = None,
    ) -> ToolCallResult:
        """Runs factory once per key and replays the cached result afterwards."""
        normalized_key = key.strip()
        if not normalized_key:
            return await factory()

        self._metrics.attempts += 1
        lock = self._locks.setdefault(normalized_key, asyncio.Lock())
        if lock.locked():
            self._metrics.in_flight_waits += 1
        async with lock:
            if self._store is not None:
                return await self._execute_durable(
                    normalized_key, factory, call_id=call_id
                )
            return await self._execute_in_memory(
                normalized_key, factory, call_id=call_id
            )

    async def _execute_in_memory(
        self,
        key: str,
        factory: Callable[[], Awaitable[ToolCallResult]],
        *,
        call_id: Optional[str],
    ) -> ToolCallResult:
        cached = self._results.get(key)
        if cached is not None:
            self._metrics.prevented_duplicates += 1
            return self._replay(cached, call_id)

        result = await factory()
        if not result.is_error:
            self._results[key] = result
            self._metrics.executed += 1
        return result

    async def _execute_durable(
        self,
        key: str,
        factory: Callable[[], Awaitable[ToolCallResult]],
        *,
        call_id: Optional[str],
    ) -> ToolCallResult:
        assert self._store is not None
        wait_started = self._clock()
        waited_for_in_flight = False
        while True:
            claim = self._store.acquire(key)
            if claim.status == "cached" and claim.result is not None:
                self._metrics.prevented_duplicates += 1
                return self._replay(claim.result, call_id)
            if claim.status == "acquired":
                break
            if not waited_for_in_flight:
                self._metrics.in_flight_waits += 1
                waited_for_in_flight = True
            if self._clock() - wait_started >= self._wait_timeout_seconds:
                raise TimeoutError(
                    f"Timed out waiting for in-flight idempotent call '{key}'"
                )
            await asyncio.sleep(self._poll_interval_seconds)

        try:
            result = await factory()
        except BaseException:
            self._store.release(key, claim.owner_token)
            raise

        if result.is_error:
            self._store.release(key, claim.owner_token)
            return result

        self._store.complete(key, claim.owner_token, result)
        self._metrics.executed += 1
        return result

    @staticmethod
    def _replay(cached: ToolCallResult, call_id: Optional[str]) -> ToolCallResult:
        return ToolCallResult(
            call_id=call_id or cached.call_id,
            output=cached.output,
            is_error=cached.is_error,
            artifact_path=cached.artifact_path,
            attachments=list(cached.attachments),
        )
