"""Python-side telemetry recorder contracts and in-memory collectors."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import List, Optional, Protocol, runtime_checkable

from .telemetry_models import ModelCallRecord, SpanRecord, TokenUsage


@runtime_checkable
class TelemetryRecorder(Protocol):
    """Narrow consumer-facing protocol for Python telemetry recording."""

    def record_model_call_start(self, record: ModelCallRecord) -> None:
        ...

    def record_model_call(self, record: ModelCallRecord) -> None:
        ...

    def record_span(self, span: SpanRecord) -> None:
        ...

    def record_turn_usage(self, usage: TokenUsage) -> None:
        ...


class NullRecorder:
    """No-op recorder preserving existing behavior when telemetry is disabled."""

    def record_model_call_start(self, record: ModelCallRecord) -> None:
        return None

    def record_model_call(self, record: ModelCallRecord) -> None:
        return None

    def record_span(self, span: SpanRecord) -> None:
        return None

    def record_turn_usage(self, usage: TokenUsage) -> None:
        return None


class AggregatingRecorder:
    """Forwards records to a delegate while summing provider-reported token usage."""

    def __init__(self, delegate: Optional[TelemetryRecorder] = None) -> None:
        self.delegate = delegate or NullRecorder()
        self.prompt_tokens: Optional[int] = None
        self.completion_tokens: Optional[int] = None
        self.thinking_tokens: Optional[int] = None
        self.cached_tokens: Optional[int] = None
        self.model_call_count = 0

    def record_model_call_start(self, record: ModelCallRecord) -> None:
        self.delegate.record_model_call_start(record)

    def record_model_call(self, record: ModelCallRecord) -> None:
        self.model_call_count += 1
        if record.prompt_tokens is not None:
            self.prompt_tokens = (self.prompt_tokens or 0) + record.prompt_tokens
        if record.completion_tokens is not None:
            self.completion_tokens = (self.completion_tokens or 0) + record.completion_tokens
        if record.thinking_tokens is not None:
            self.thinking_tokens = (self.thinking_tokens or 0) + record.thinking_tokens
        if record.cached_tokens is not None:
            self.cached_tokens = (self.cached_tokens or 0) + record.cached_tokens
        self.delegate.record_model_call(record)

    def record_span(self, span: SpanRecord) -> None:
        self.delegate.record_span(span)

    def record_turn_usage(self, usage: TokenUsage) -> None:
        self.delegate.record_turn_usage(usage)


@dataclass
class CollectingRecorder:
    """In-memory recorder used by tests, manager sidecars, and local inspection."""

    model_call_starts: List[ModelCallRecord] = field(default_factory=list)
    model_calls: List[ModelCallRecord] = field(default_factory=list)
    spans: List[SpanRecord] = field(default_factory=list)
    turn_usages: List[TokenUsage] = field(default_factory=list)

    def record_model_call_start(self, record: ModelCallRecord) -> None:
        self.model_call_starts.append(record)

    def record_model_call(self, record: ModelCallRecord) -> None:
        self.model_calls.append(record)

    def record_span(self, span: SpanRecord) -> None:
        self.spans.append(span)

    def record_turn_usage(self, usage: TokenUsage) -> None:
        self.turn_usages.append(usage)

    def clear(self) -> None:
        self.model_call_starts.clear()
        self.model_calls.clear()
        self.spans.clear()
        self.turn_usages.clear()

    def total_tokens(self) -> tuple[Optional[int], Optional[int]]:
        prompt_total: Optional[int] = None
        completion_total: Optional[int] = None
        for call in self.model_calls:
            if call.prompt_tokens is not None:
                prompt_total = (prompt_total or 0) + call.prompt_tokens
            if call.completion_tokens is not None:
                completion_total = (completion_total or 0) + call.completion_tokens
        return prompt_total, completion_total
