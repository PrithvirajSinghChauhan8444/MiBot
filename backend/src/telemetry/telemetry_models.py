"""JSON-serializable telemetry data models mirroring the Go span/usage schema."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Dict, List, Optional
import time
import uuid

from src.redaction import redact_secrets

SCHEMA_VERSION = 1

USAGE_SOURCE_PROVIDER = "provider"
USAGE_SOURCE_PARTIAL = "partial"
USAGE_SOURCE_UNAVAILABLE = "unavailable"

SPAN_STATUS_OK = "ok"
SPAN_STATUS_ERROR = "error"
SPAN_STATUS_CANCELLED = "cancelled"


def _new_span_id() -> str:
    return "span_" + str(uuid.uuid4())


def _now_ms() -> int:
    return int(time.time() * 1000)


@dataclass
class TokenUsage:
    """Provider-reported token usage; ``None`` means the provider did not expose it."""

    prompt_tokens: Optional[int] = None
    completion_tokens: Optional[int] = None
    thinking_tokens: Optional[int] = None
    cached_tokens: Optional[int] = None
    usage_source: str = USAGE_SOURCE_UNAVAILABLE

    def has_any(self) -> bool:
        return any(
            value is not None
            for value in (
                self.prompt_tokens,
                self.completion_tokens,
                self.thinking_tokens,
                self.cached_tokens,
            )
        )

    def resolve_source(self) -> str:
        if self.usage_source and self.usage_source != USAGE_SOURCE_UNAVAILABLE:
            return self.usage_source
        return USAGE_SOURCE_PROVIDER if self.has_any() else USAGE_SOURCE_UNAVAILABLE

    def to_dict(self) -> Dict[str, Any]:
        return {
            "prompt_tokens": self.prompt_tokens,
            "completion_tokens": self.completion_tokens,
            "thinking_tokens": self.thinking_tokens,
            "cached_tokens": self.cached_tokens,
            "usage_source": self.resolve_source(),
        }

    @classmethod
    def from_dict(cls, data: Optional[Dict[str, Any]]) -> "TokenUsage":
        if not isinstance(data, dict):
            return cls()
        usage = cls(
            prompt_tokens=data.get("prompt_tokens"),
            completion_tokens=data.get("completion_tokens"),
            thinking_tokens=data.get("thinking_tokens"),
            cached_tokens=data.get("cached_tokens"),
            usage_source=str(data.get("usage_source") or USAGE_SOURCE_UNAVAILABLE),
        )
        usage.usage_source = usage.resolve_source()
        return usage


@dataclass
class SpanRecord:
    """One measured span emitted for a turn, phase, model call, tool, or subtask."""

    kind: str
    operation: str
    component: str = ""
    agent: str = ""
    status: str = SPAN_STATUS_OK
    started_at_ms: int = field(default_factory=_now_ms)
    duration_ms: int = 0
    error: str = ""
    subtask_id: str = ""
    attributes: Dict[str, Any] = field(default_factory=dict)
    span_id: str = field(default_factory=_new_span_id)
    parent_span_id: str = ""
    trace_id: str = ""
    session_id: str = ""
    turn_id: str = ""
    schema_version: int = SCHEMA_VERSION
    record_type: str = "span"

    def __post_init__(self) -> None:
        if self.error:
            self.error = redact_secrets(self.error)

    def to_dict(self) -> Dict[str, Any]:
        data = asdict(self)
        if not data.get("error"):
            data.pop("error", None)
        if not data.get("attributes"):
            data.pop("attributes", None)
        return data

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "SpanRecord":
        return cls(
            kind=str(data.get("kind") or ""),
            operation=str(data.get("operation") or ""),
            component=str(data.get("component") or ""),
            agent=str(data.get("agent") or ""),
            status=str(data.get("status") or SPAN_STATUS_OK),
            started_at_ms=int(data.get("started_at_ms") or data.get("started_at_ms", 0) or 0),
            duration_ms=int(data.get("duration_ms") or 0),
            error=str(data.get("error") or ""),
            subtask_id=str(data.get("subtask_id") or ""),
            attributes=dict(data.get("attributes") or {}),
            span_id=str(data.get("span_id") or _new_span_id()),
            parent_span_id=str(data.get("parent_span_id") or ""),
            trace_id=str(data.get("trace_id") or ""),
            session_id=str(data.get("session_id") or ""),
            turn_id=str(data.get("turn_id") or ""),
            schema_version=int(data.get("schema_version") or SCHEMA_VERSION),
            record_type=str(data.get("record_type") or "span"),
        )


@dataclass
class ModelCallRecord:
    """Measured result of a single provider model call."""

    provider: str = ""
    requested_model: str = ""
    actual_model: str = ""
    fallback_count: int = 0
    prompt_tokens: Optional[int] = None
    completion_tokens: Optional[int] = None
    thinking_tokens: Optional[int] = None
    cached_tokens: Optional[int] = None
    ttft_ms: Optional[int] = None
    total_ms: int = 0
    usage_source: str = USAGE_SOURCE_UNAVAILABLE
    status: str = SPAN_STATUS_OK
    error: str = ""
    agent: str = ""
    component: str = "model"
    operation: str = "model_call"
    trace_id: str = ""
    session_id: str = ""
    turn_id: str = ""
    subtask_id: str = ""
    started_at_ms: int = field(default_factory=_now_ms)
    span_id: str = field(default_factory=_new_span_id)
    parent_span_id: str = ""
    schema_version: int = SCHEMA_VERSION

    def __post_init__(self) -> None:
        if self.error:
            self.error = redact_secrets(self.error)

    def token_usage(self) -> TokenUsage:
        return TokenUsage(
            prompt_tokens=self.prompt_tokens,
            completion_tokens=self.completion_tokens,
            thinking_tokens=self.thinking_tokens,
            cached_tokens=self.cached_tokens,
            usage_source=self.usage_source,
        )

    def resolved_usage_source(self) -> str:
        return self.token_usage().resolve_source()

    def to_dict(self) -> Dict[str, Any]:
        data = asdict(self)
        data["usage_source"] = self.resolved_usage_source()
        data["duration_ms"] = self.total_ms
        if not data.get("error"):
            data.pop("error", None)
        return data

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "ModelCallRecord":
        usage = TokenUsage.from_dict(data)
        record = cls(
            provider=str(data.get("provider") or ""),
            requested_model=str(data.get("requested_model") or ""),
            actual_model=str(data.get("actual_model") or ""),
            fallback_count=int(data.get("fallback_count") or 0),
            prompt_tokens=usage.prompt_tokens,
            completion_tokens=usage.completion_tokens,
            thinking_tokens=usage.thinking_tokens,
            cached_tokens=usage.cached_tokens,
            ttft_ms=data.get("ttft_ms"),
            total_ms=int(data.get("total_ms") if data.get("total_ms") is not None else data.get("duration_ms") or 0),
            usage_source=usage.usage_source,
            status=str(data.get("status") or SPAN_STATUS_OK),
            error=str(data.get("error") or ""),
            agent=str(data.get("agent") or ""),
            component=str(data.get("component") or "model"),
            operation=str(data.get("operation") or "model_call"),
            trace_id=str(data.get("trace_id") or ""),
            session_id=str(data.get("session_id") or ""),
            turn_id=str(data.get("turn_id") or ""),
            subtask_id=str(data.get("subtask_id") or ""),
            started_at_ms=int(data.get("started_at_ms") or 0),
            span_id=str(data.get("span_id") or _new_span_id()),
            parent_span_id=str(data.get("parent_span_id") or ""),
            schema_version=int(data.get("schema_version") or SCHEMA_VERSION),
        )
        if record.ttft_ms is not None:
            record.ttft_ms = int(record.ttft_ms)
        return record
