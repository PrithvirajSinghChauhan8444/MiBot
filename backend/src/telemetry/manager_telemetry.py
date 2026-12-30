"""Sidecar telemetry channel for the Layer 2 manager subprocess."""

from __future__ import annotations

import json
import os
from pathlib import Path
import sys
from typing import Any, Dict, List

from .telemetry_models import SCHEMA_VERSION, ModelCallRecord, SpanRecord
from .telemetry_recorder import CollectingRecorder

TELEMETRY_FILE_ENV = "AI_ASSISTANT_MANAGER_TELEMETRY_FILE"


def resolve_telemetry_path() -> str:
    """Returns the configured sidecar file path, or an empty string when absent/disabled."""
    enabled = os.environ.get("AI_ASSISTANT_TELEMETRY_ENABLED", "1").strip().lower()
    if enabled in ("0", "false", "no", "off"):
        return ""
    return os.environ.get(TELEMETRY_FILE_ENV, "").strip()


def build_sidecar_payload(recorder: CollectingRecorder) -> Dict[str, Any]:
    return {
        "schema_version": SCHEMA_VERSION,
        "model_calls": [record.to_dict() for record in recorder.model_calls],
        "spans": [span.to_dict() for span in recorder.spans],
    }


def write_sidecar(path: str, recorder: CollectingRecorder) -> None:
    """Atomically writes manager telemetry JSON without touching stdout."""
    if not path:
        return
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(target.suffix + ".tmp")
    tmp.write_text(json.dumps(build_sidecar_payload(recorder)), encoding="utf-8")
    os.replace(tmp, target)


def read_sidecar(path: str) -> Dict[str, Any]:
    """Reads and validates a manager sidecar telemetry file."""
    raw = Path(path).read_text(encoding="utf-8")
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("manager telemetry payload must be a JSON object")
    return data


def parse_sidecar(path: str) -> tuple[List[ModelCallRecord], List[SpanRecord]]:
    data = read_sidecar(path)
    raw_calls = data.get("model_calls") or []
    raw_spans = data.get("spans") or []
    if not isinstance(raw_calls, list) or not isinstance(raw_spans, list):
        raise ValueError("manager telemetry model_calls/spans must be lists")
    calls = [ModelCallRecord.from_dict(item) for item in raw_calls if isinstance(item, dict)]
    spans = [SpanRecord.from_dict(item) for item in raw_spans if isinstance(item, dict)]
    return calls, spans


def emit_sidecar_if_configured(recorder: CollectingRecorder) -> None:
    """Writes telemetry to the configured sidecar path; logs (never raises) on failure."""
    path = resolve_telemetry_path()
    if not path:
        return
    try:
        write_sidecar(path, recorder)
    except Exception as exc:
        sys.stderr.write(f"[ManagerTelemetry] failed to write sidecar '{path}': {exc}\n")
