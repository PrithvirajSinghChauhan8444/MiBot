"""Performance audit behavior tests for LLM provider connection reuse and backoff jitter."""

from __future__ import annotations

import json

import pytest

from src.models.providers.anthropic import AnthropicClient
from src.models.providers.google import _fallback_delay_seconds
from src.models.providers.ollama import OllamaClient

pytestmark = pytest.mark.perf


def _emit(check: str, items: list[str], status: str, value: float, unit: str, detail: str) -> None:
    print(
        "PERF_METRIC "
        + json.dumps(
            {
                "suite": "python",
                "area": "provider-http",
                "check": check,
                "items": items,
                "status": status,
                "value": value,
                "unit": unit,
                "detail": detail,
            }
        )
    )


@pytest.mark.asyncio
async def test_perf_provider_shared_http_client_reuse() -> None:
    anthropic = AnthropicClient(model_name="claude-3-7-sonnet", api_key="test-key")
    ollama = OllamaClient(model_name="llama3.2")
    try:
        anthropic_ids = {id(anthropic._http_client) for _ in range(5)}
        ollama_ids = {id(ollama._http_client) for _ in range(5)}
        reused = len(anthropic_ids) == 1 and len(ollama_ids) == 1
        _emit(
            "provider_shared_http_clients",
            ["16", "34"],
            "PASS" if reused else "WARN",
            2 if reused else 0,
            "instances",
            f"anthropic_ids={len(anthropic_ids)} ollama_ids={len(ollama_ids)} reused across streams",
        )
        assert reused
    finally:
        await anthropic.close()
        await ollama.close()


def test_perf_google_fallback_backoff_jitter_bounds() -> None:
    first = [_fallback_delay_seconds(0) for _ in range(64)]
    later = [_fallback_delay_seconds(4) for _ in range(64)]
    within_bounds = all(0.0 <= delay <= 0.5 for delay in first) and all(0.0 <= delay <= 5.0 for delay in later)
    jittered = len(set(first)) > 1 and len(set(later)) > 1
    ok = within_bounds and jittered
    _emit(
        "google_fallback_backoff_jitter",
        ["15"],
        "PASS" if ok else "WARN",
        len(set(first)),
        "distinct_delays",
        f"attempt0_max={max(first):.4f}s attempt4_max={max(later):.4f}s",
    )
    assert ok
