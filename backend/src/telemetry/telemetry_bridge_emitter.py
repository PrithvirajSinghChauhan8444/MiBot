"""Emit completed Python telemetry records as Layer 4 bridge frames."""

from __future__ import annotations

import asyncio
import sys
from typing import Any, Awaitable, Callable, Dict, List, Optional, Set

from .telemetry_models import ModelCallRecord, SpanRecord, TokenUsage


SendPayload = Callable[[Dict[str, Any]], Awaitable[None]]


class BridgeTelemetryEmitter:
    """TelemetryRecorder implementation that buffers/emits JSON telemetry payloads."""

    def __init__(
        self,
        send_payload: Optional[SendPayload] = None,
        *,
        immediate_starts: bool = True,
    ) -> None:
        self._send_payload = send_payload
        self._immediate_starts = immediate_starts
        self._pending: List[Dict[str, Any]] = []
        self._tasks: Set[asyncio.Task[None]] = set()
        self.emitted: List[Dict[str, Any]] = []
        self.errors: List[str] = []

    def record_model_call_start(self, record: ModelCallRecord) -> None:
        payload = self._payload("model_call_start", record.to_dict())
        if self._immediate_starts and self._send_payload is not None:
            self._schedule(payload)
        else:
            self._pending.append(payload)

    def record_model_call(self, record: ModelCallRecord) -> None:
        self._pending.append(self._payload("model_call", record.to_dict()))

    def record_span(self, span: SpanRecord) -> None:
        payload = span.to_dict()
        span_kind = payload.pop("kind", "")
        payload["kind"] = "span"
        payload["span_kind"] = span_kind
        self._pending.append(payload)

    def record_turn_usage(self, usage: TokenUsage) -> None:
        payload = {"kind": "turn_usage"}
        payload.update(usage.to_dict())
        self._pending.append(payload)

    @staticmethod
    def _payload(kind: str, record: Dict[str, Any]) -> Dict[str, Any]:
        payload = dict(record)
        payload["kind"] = kind
        return payload

    def _schedule(self, payload: Dict[str, Any]) -> None:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            self._pending.append(payload)
            return
        task = loop.create_task(self._send(payload))
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _send(self, payload: Dict[str, Any]) -> None:
        self.emitted.append(payload)
        if self._send_payload is None:
            return
        try:
            await self._send_payload(payload)
        except Exception as exc:
            self._record_error(f"send telemetry frame failed: {exc}")

    def _record_error(self, message: str) -> None:
        self.errors.append(message)
        sys.stderr.write(f"[telemetry] {message}\n")

    async def flush(self) -> None:
        """Await immediate start sends, then emit buffered completion payloads."""
        if self._tasks:
            await asyncio.gather(*list(self._tasks), return_exceptions=True)
        pending = self._pending
        self._pending = []
        for payload in pending:
            await self._send(payload)
