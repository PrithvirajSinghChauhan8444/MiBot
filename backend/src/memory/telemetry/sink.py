"""Append-only daily JSONL storage for memory RAG telemetry."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import threading
from typing import Callable, Dict, Optional, Protocol, runtime_checkable

from .models import RECORD_TYPE_INDEX, RECORD_TYPE_RETRIEVAL, utc_now_iso


@runtime_checkable
class RagTelemetrySink(Protocol):
    """Narrow sink contract for writing RAG telemetry records."""

    def write(self, record: Dict[str, object]) -> None:
        ...


class JsonlRagTelemetrySink:
    """Writes one JSON object per line to daily UTC files under a directory."""

    def __init__(
        self,
        directory: str,
        now_fn: Optional[Callable[[], datetime]] = None,
    ) -> None:
        self.directory = str(Path(directory).expanduser())
        self._now_fn = now_fn or (lambda: datetime.now(timezone.utc))
        self._lock = threading.Lock()

    def _date_key(self) -> str:
        now = self._now_fn()
        if now.tzinfo is None:
            now = now.replace(tzinfo=timezone.utc)
        return now.astimezone(timezone.utc).strftime("%Y-%m-%d")

    def write(self, record: Dict[str, object]) -> None:
        if not self.directory.strip():
            raise ValueError("RAG telemetry directory is empty")
        record_type = str(record.get("record_type") or "")
        if record_type not in (RECORD_TYPE_RETRIEVAL, RECORD_TYPE_INDEX):
            raise ValueError(f"unsupported RAG telemetry record_type: {record_type!r}")
        payload = dict(record)
        if not payload.get("timestamp"):
            payload["timestamp"] = utc_now_iso()
        line = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
        with self._lock:
            directory = Path(self.directory)
            directory.mkdir(parents=True, exist_ok=True)
            path = directory / f"{self._date_key()}.jsonl"
            with path.open("a", encoding="utf-8") as handle:
                handle.write(line + "\n")
                handle.flush()
