"""Non-invasive instrumentation wrappers for Layer 7 LLM client calls."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
import sys
import time
from typing import Any, AsyncIterator, Awaitable, Callable, Dict, List, Optional

from .telemetry_models import (
    ModelCallRecord,
    SPAN_STATUS_CANCELLED,
    SPAN_STATUS_ERROR,
    SPAN_STATUS_OK,
    USAGE_SOURCE_PROVIDER,
    USAGE_SOURCE_UNAVAILABLE,
)
from .telemetry_recorder import TelemetryRecorder


@dataclass
class ModelCallContext:
    """Telemetry attribution passed into an instrumented provider call."""

    agent: str = ""
    session_id: str = ""
    turn_id: str = ""
    subtask_id: str = ""
    trace_id: str = ""
    provider: str = ""
    requested_model: str = ""
    component: str = "model"
    operation: str = "model_call"


def _safe_record(fn: Callable[[], None]) -> None:
    try:
        fn()
    except Exception as exc:  # Telemetry must never alter model call behavior.
        sys.stderr.write(f"[telemetry] recorder failure: {exc}\n")


def resolve_provider(client: Any) -> str:
    provider = getattr(client, "provider", None)
    if isinstance(provider, str) and provider.strip():
        return provider.strip().lower()
    name = type(client).__name__.lower()
    for prefix in ("google", "gemini"):
        if prefix in name:
            return "google"
    if "opencode" in name:
        return "opencode"
    if "openai" in name:
        return "openai"
    if "anthropic" in name or "claude" in name:
        return "anthropic"
    if "ollama" in name:
        return "ollama"
    return name


def resolve_requested_model(client: Any) -> str:
    model = getattr(client, "model_name", None) or getattr(client, "model", None)
    return str(model or "")


def _resolve_context(client: Any, context: Optional[ModelCallContext]) -> ModelCallContext:
    base = context or ModelCallContext()
    provider = base.provider or resolve_provider(client)
    requested = base.requested_model or resolve_requested_model(client)
    return ModelCallContext(
        agent=base.agent,
        session_id=base.session_id,
        turn_id=base.turn_id,
        subtask_id=base.subtask_id,
        trace_id=base.trace_id,
        provider=provider,
        requested_model=requested,
        component=base.component,
        operation=base.operation,
    )


def _extract_chunk_metadata(chunk: Any, state: Dict[str, Any]) -> None:
    for attr in ("prompt_tokens", "completion_tokens", "thinking_tokens", "cached_tokens"):
        value = getattr(chunk, attr, None)
        if value is not None:
            state[attr] = int(value)
    actual_model = getattr(chunk, "actual_model", None)
    if actual_model:
        state["actual_model"] = str(actual_model)
    fallback_count = getattr(chunk, "fallback_count", None)
    if fallback_count is not None:
        try:
            state["fallback_count"] = max(int(state.get("fallback_count") or 0), int(fallback_count))
        except (TypeError, ValueError):
            pass


def _build_record(
    client: Any,
    context: ModelCallContext,
    state: Dict[str, Any],
    started_at_ms: int,
    ttft_ms: Optional[int],
    total_ms: int,
    status: str,
    error: str = "",
) -> ModelCallRecord:
    actual_model = str(state.get("actual_model") or context.requested_model or "")
    usage_source = USAGE_SOURCE_PROVIDER if any(
        state.get(attr) is not None
        for attr in ("prompt_tokens", "completion_tokens", "thinking_tokens", "cached_tokens")
    ) else USAGE_SOURCE_UNAVAILABLE
    return ModelCallRecord(
        provider=context.provider,
        requested_model=context.requested_model,
        actual_model=actual_model,
        fallback_count=int(state.get("fallback_count") or 0),
        prompt_tokens=state.get("prompt_tokens"),
        completion_tokens=state.get("completion_tokens"),
        thinking_tokens=state.get("thinking_tokens"),
        cached_tokens=state.get("cached_tokens"),
        ttft_ms=ttft_ms,
        total_ms=total_ms,
        usage_source=usage_source,
        status=status,
        error=error,
        agent=context.agent,
        component=context.component,
        operation=context.operation,
        trace_id=context.trace_id,
        session_id=context.session_id,
        turn_id=context.turn_id,
        subtask_id=context.subtask_id,
        started_at_ms=started_at_ms,
    )


def instrument_stream_chat(
    stream_factory: Callable[[], AsyncIterator[Any]],
    client: Any,
    recorder: Optional[TelemetryRecorder],
    context: Optional[ModelCallContext] = None,
) -> AsyncIterator[Any]:
    """Wrap an async provider stream with real TTFT/duration/usage measurement.

    Yields the exact same chunk objects produced by the provider without mutation.
    """
    ctx = _resolve_context(client, context)
    start = time.perf_counter()
    started_at_ms = int(time.time() * 1000)
    state: Dict[str, Any] = {}
    start_record = _build_record(
        client, ctx, state, started_at_ms, None, 0, status="in_progress"
    )
    if recorder is not None:
        _safe_record(lambda: recorder.record_model_call_start(start_record))

    async def _iterate() -> AsyncIterator[Any]:
        first_chunk_time: Optional[float] = None
        status = SPAN_STATUS_OK
        error_text = ""
        try:
            stream = stream_factory()
            async for chunk in stream:
                if first_chunk_time is None:
                    first_chunk_time = time.perf_counter()
                _extract_chunk_metadata(chunk, state)
                yield chunk
        except asyncio.CancelledError:
            status = SPAN_STATUS_CANCELLED
            raise
        except GeneratorExit:
            status = SPAN_STATUS_CANCELLED
            raise
        except Exception as exc:
            status = SPAN_STATUS_ERROR
            error_text = str(exc)
            raise
        finally:
            end = time.perf_counter()
            ttft_ms = (
                int(round((first_chunk_time - start) * 1000))
                if first_chunk_time is not None
                else None
            )
            total_ms = int(round((end - start) * 1000))
            record = _build_record(
                client, ctx, state, started_at_ms, ttft_ms, total_ms, status, error_text
            )
            if recorder is not None:
                _safe_record(lambda: recorder.record_model_call(record))

    return _iterate()


async def instrument_generate(
    client: Any,
    recorder: Optional[TelemetryRecorder],
    context: Optional[ModelCallContext],
    call: Callable[[], Awaitable[Any]],
) -> Any:
    """Measure a non-streaming ``generate`` call and return its result unchanged.

    Provider clients may expose ``last_call_metrics`` populated while generating so
    TTFT, actual model, fallback count, and token usage can be captured truthfully.
    """
    ctx = _resolve_context(client, context)
    start = time.perf_counter()
    started_at_ms = int(time.time() * 1000)
    start_record = _build_record(
        client, ctx, {}, started_at_ms, None, 0, status="in_progress"
    )
    if recorder is not None:
        _safe_record(lambda: recorder.record_model_call_start(start_record))

    status = SPAN_STATUS_OK
    error_text = ""
    result: Any = None
    try:
        result = await call()
        return result
    except asyncio.CancelledError:
        status = SPAN_STATUS_CANCELLED
        raise
    except Exception as exc:
        status = SPAN_STATUS_ERROR
        error_text = str(exc)
        raise
    finally:
        end = time.perf_counter()
        total_ms = int(round((end - start) * 1000))
        metrics = getattr(client, "last_call_metrics", None)
        state: Dict[str, Any] = dict(metrics) if isinstance(metrics, dict) else {}
        ttft = state.get("ttft_ms")
        ttft_ms = int(ttft) if ttft is not None else None
        record = _build_record(
            client, ctx, state, started_at_ms, ttft_ms, total_ms, status, error_text
        )
        if recorder is not None:
            _safe_record(lambda: recorder.record_model_call(record))


async def instrumented_generate(
    client: Any,
    recorder: Optional[TelemetryRecorder],
    context: Optional[ModelCallContext],
    **kwargs: Any,
) -> Any:
    """Convenience wrapper around ``client.generate`` with telemetry enabled."""
    return await instrument_generate(
        client, recorder, context, lambda: client.generate(**kwargs)
    )
