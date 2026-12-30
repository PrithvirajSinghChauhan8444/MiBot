"""Consumer-facing RAG telemetry recorder contracts and JSONL implementation."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any, Dict, Optional, Protocol, runtime_checkable

from src.config_paths import default_external_workspace_dir

from .models import RagIndexEvent, RagRetrievalEvent
from .sink import JsonlRagTelemetrySink, RagTelemetrySink

logger = logging.getLogger(__name__)

TELEMETRY_ENABLED_ENV = "AI_ASSISTANT_TELEMETRY_ENABLED"
TELEMETRY_DIR_ENV = "AI_ASSISTANT_TELEMETRY_DIR"
WORKSPACE_DIR_ENV = "AI_ASSISTANT_WORKSPACE_DIR"


@runtime_checkable
class RagTelemetryRecorder(Protocol):
    """Narrow recorder protocol injected into the episodic memory store."""

    def record_retrieval(self, event: RagRetrievalEvent) -> None:
        ...

    def record_index(self, event: RagIndexEvent) -> None:
        ...


class NullRagTelemetryRecorder:
    """No-op recorder preserving zero writes when telemetry is disabled."""

    def record_retrieval(self, event: RagRetrievalEvent) -> None:
        return None

    def record_index(self, event: RagIndexEvent) -> None:
        return None


class JsonlRagTelemetryRecorder:
    """Serializes RAG telemetry events to a JSONL sink; records failures without breaking search."""

    def __init__(self, sink: RagTelemetrySink) -> None:
        self.sink = sink
        self.last_error: Optional[str] = None
        self.written_count = 0

    def _write(self, payload: Dict[str, Any]) -> None:
        try:
            self.sink.write(payload)
            self.written_count += 1
            self.last_error = None
        except (OSError, ValueError, TypeError) as exc:
            self.last_error = str(exc)
            logger.warning("Failed to write RAG telemetry record: %s", exc)

    def record_retrieval(self, event: RagRetrievalEvent) -> None:
        self._write(event.to_dict())

    def record_index(self, event: RagIndexEvent) -> None:
        self._write(event.to_dict())


def _telemetry_enabled(config: Optional[Dict[str, Any]]) -> bool:
    env_value = os.environ.get(TELEMETRY_ENABLED_ENV)
    if env_value is not None and env_value.strip() != "":
        return env_value.strip().lower() not in ("0", "false", "no", "off")
    if isinstance(config, dict):
        section = config.get("telemetry")
        if isinstance(section, dict) and "enabled" in section:
            return bool(section.get("enabled"))
    return True


def _resolve_telemetry_dir(
    workspace_dir: Optional[str], config: Optional[Dict[str, Any]]
) -> Path:
    env_dir = os.environ.get(TELEMETRY_DIR_ENV, "").strip()
    if env_dir:
        return Path(os.path.abspath(os.path.expanduser(os.path.expandvars(env_dir))))
    if isinstance(config, dict):
        section = config.get("telemetry")
        if isinstance(section, dict):
            configured = str(section.get("dir") or "").strip()
            if configured:
                base = Path(
                    os.path.abspath(
                        os.path.expanduser(
                            os.path.expandvars(workspace_dir or str(default_external_workspace_dir()))
                        )
                    )
                )
                candidate = Path(os.path.expanduser(os.path.expandvars(configured)))
                if not candidate.is_absolute():
                    candidate = base / candidate
                return candidate
    base = Path(
        os.path.abspath(
            os.path.expanduser(
                os.path.expandvars(
                    workspace_dir
                    or os.environ.get(WORKSPACE_DIR_ENV, "").strip()
                    or str(default_external_workspace_dir())
                )
            )
        )
    )
    return base / "logs" / "telemetry"


def create_rag_telemetry_recorder(
    workspace_dir: Optional[str] = None,
    config: Optional[Dict[str, Any]] = None,
) -> RagTelemetryRecorder:
    """Builds the RAG telemetry recorder from environment and config at the composition root."""
    if not _telemetry_enabled(config):
        return NullRagTelemetryRecorder()
    telemetry_dir = _resolve_telemetry_dir(workspace_dir, config)
    return JsonlRagTelemetryRecorder(JsonlRagTelemetrySink(str(telemetry_dir / "rag")))
