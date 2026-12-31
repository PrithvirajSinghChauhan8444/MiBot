"""Per-provider quota/rate governance, request metrics, and egress privacy telemetry."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
import time
from typing import Any, Callable, Dict, List, Optional

from .types import QuotaExceededError

LOCAL_PROVIDERS = frozenset({"ollama", "local", "llama.cpp", "vllm"})
CLOUD_PROVIDERS = frozenset({"google", "openai", "anthropic", "opencode", "gemini"})


def classify_inference_location(provider: str) -> str:
    """Returns local/cloud/unknown for a provider name."""
    normalized = (provider or "").strip().lower()
    if normalized in LOCAL_PROVIDERS:
        return "local"
    if normalized in CLOUD_PROVIDERS:
        return "cloud"
    return "unknown"


def is_quota_error(exc: BaseException) -> bool:
    if isinstance(exc, QuotaExceededError):
        return True
    message = str(exc).lower()
    return any(
        marker in message
        for marker in ("429", "resource_exhausted", "quota", "rate limit", "rate_limit", "too many requests")
    )


@dataclass(frozen=True)
class ProviderBudget:
    """Bounded concurrency and per-minute request budget for one provider."""

    max_concurrency: int = 4
    requests_per_minute: int = 120


@dataclass
class _ProviderStats:
    requests: int = 0
    successes: int = 0
    errors: int = 0
    quota_errors: int = 0
    retries: int = 0
    fallbacks: int = 0
    total_duration_ms: float = 0.0
    active: int = 0
    max_active: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    prompt_bytes: int = 0
    completion_bytes: int = 0
    request_times: List[float] = field(default_factory=list)
    accepted_times: List[float] = field(default_factory=list)
    models: Dict[str, int] = field(default_factory=dict)


class ProviderGovernance:
    """Enforces provider budgets and records request/quota/retry/egress metrics.

    All state is instance-scoped (no global mutable state). The clock is
    injectable for deterministic tests.
    """

    def __init__(
        self,
        *,
        budgets: Optional[Dict[str, ProviderBudget]] = None,
        default_budget: Optional[ProviderBudget] = None,
        clock: Optional[Callable[[], float]] = None,
        clock_ms: Optional[Callable[[], float]] = None,
    ) -> None:
        self._budgets = dict(budgets or {})
        self._default_budget = default_budget or ProviderBudget()
        self._clock = clock or time.monotonic
        self._clock_ms = clock_ms or (lambda: self._clock() * 1000.0)
        self._stats: Dict[str, _ProviderStats] = {}
        self._semaphores: Dict[str, asyncio.Semaphore] = {}
        self._prompt_token_totals: Dict[str, int] = {}

    def budget_for(self, provider: str) -> ProviderBudget:
        return self._budgets.get((provider or "").strip().lower(), self._default_budget)

    def _stats_for(self, provider: str) -> _ProviderStats:
        key = (provider or "").strip().lower()
        stats = self._stats.get(key)
        if stats is None:
            stats = _ProviderStats()
            self._stats[key] = stats
        return stats

    def _prune(self, times: List[float], now: float) -> None:
        cutoff = now - 60.0
        while times and times[0] < cutoff:
            times.pop(0)

    def guard(self, provider: str) -> "_ProviderBudgetGuard":
        return _ProviderBudgetGuard(self, provider)

    def _acquire_rate_slot(self, provider: str) -> None:
        budget = self.budget_for(provider)
        stats = self._stats_for(provider)
        now = self._clock()
        self._prune(stats.accepted_times, now)
        if budget.requests_per_minute > 0 and len(stats.accepted_times) >= budget.requests_per_minute:
            message = (
                f"provider budget exceeded for '{provider}': "
                f"{len(stats.accepted_times)}/{budget.requests_per_minute} requests in the last 60s"
            )
            self.record_request(
                provider,
                model="unknown",
                duration_ms=0.0,
                status="quota_error",
                error=message,
            )
            error = QuotaExceededError(message)
            setattr(error, "_recorded_by_governance", True)
            raise error
        stats.accepted_times.append(now)

    def record_request(
        self,
        provider: str,
        model: str,
        duration_ms: float,
        *,
        status: str = "ok",
        error: str = "",
        retry: bool = False,
        fallback_count: int = 0,
        prompt_tokens: Optional[int] = None,
        completion_tokens: Optional[int] = None,
        prompt_bytes: int = 0,
        completion_bytes: int = 0,
        model_seconds: Optional[float] = None,
    ) -> None:
        del error  # Error detail is carried in telemetry records; metrics aggregate counts by provider/model.
        stats = self._stats_for(provider)
        stats.requests += 1
        model_key = (model or "unknown").strip() or "unknown"
        stats.models[model_key] = stats.models.get(model_key, 0) + 1
        stats.total_duration_ms += max(0.0, float(duration_ms))
        stats.request_times.append(self._clock())
        self._prune(stats.request_times, self._clock())
        if retry:
            stats.retries += 1
        if fallback_count > 0:
            stats.fallbacks += fallback_count
        if prompt_tokens is not None:
            stats.prompt_tokens += int(prompt_tokens)
        if completion_tokens is not None:
            stats.completion_tokens += int(completion_tokens)
        stats.prompt_bytes += max(0, int(prompt_bytes))
        stats.completion_bytes += max(0, int(completion_bytes))
        if status == "ok":
            stats.successes += 1
        else:
            stats.errors += 1
        if status == "quota_error":
            stats.quota_errors += 1
        del model_seconds

    def snapshot(self) -> Dict[str, Any]:
        now = self._clock()
        providers: Dict[str, Dict[str, Any]] = {}
        aggregate = {
            "storage_location": "local",
            "requests": 0,
            "local_inference_requests": 0,
            "cloud_inference_requests": 0,
            "unknown_inference_requests": 0,
            "local_storage_cloud_inference_requests": 0,
            "prompt_tokens": 0,
            "completion_tokens": 0,
            "prompt_bytes": 0,
            "completion_bytes": 0,
            "egress_prompt_bytes": 0,
            "egress_completion_bytes": 0,
        }
        for provider, stats in sorted(self._stats.items()):
            self._prune(stats.request_times, now)
            self._prune(stats.accepted_times, now)
            budget = self.budget_for(provider)
            location = classify_inference_location(provider)
            requests_per_minute = len(stats.request_times)
            providers[provider] = {
                "inference_location": location,
                "storage_location": "local",
                "data_egress": location == "cloud",
                "requests": stats.requests,
                "successes": stats.successes,
                "errors": stats.errors,
                "quota_errors": stats.quota_errors,
                "retries": stats.retries,
                "fallbacks": stats.fallbacks,
                "total_duration_ms": round(stats.total_duration_ms, 3),
                "avg_duration_ms": round(stats.total_duration_ms / stats.requests, 3) if stats.requests else 0.0,
                "requests_per_minute": requests_per_minute,
                "max_concurrency": budget.max_concurrency,
                "requests_per_minute_budget": budget.requests_per_minute,
                "active_concurrency": stats.active,
                "observed_max_concurrency": stats.max_active,
                "prompt_tokens": stats.prompt_tokens,
                "completion_tokens": stats.completion_tokens,
                "prompt_bytes": stats.prompt_bytes,
                "completion_bytes": stats.completion_bytes,
                "models": dict(sorted(stats.models.items())),
            }
            aggregate["requests"] += stats.requests
            aggregate["prompt_tokens"] += stats.prompt_tokens
            aggregate["completion_tokens"] += stats.completion_tokens
            aggregate["prompt_bytes"] += stats.prompt_bytes
            aggregate["completion_bytes"] += stats.completion_bytes
            if location == "local":
                aggregate["local_inference_requests"] += stats.requests
            elif location == "cloud":
                aggregate["cloud_inference_requests"] += stats.requests
                aggregate["local_storage_cloud_inference_requests"] += stats.requests
                aggregate["egress_prompt_bytes"] += stats.prompt_bytes
                aggregate["egress_completion_bytes"] += stats.completion_bytes
            else:
                aggregate["unknown_inference_requests"] += stats.requests
        return {"providers": providers, "aggregate": aggregate, "captured_at": now}


class _ProviderBudgetGuard:
    def __init__(self, governance: ProviderGovernance, provider: str) -> None:
        self._governance = governance
        self._provider = (provider or "").strip().lower()
        self._semaphore: Optional[asyncio.Semaphore] = None
        self._stats: Optional[_ProviderStats] = None

    async def __aenter__(self) -> "_ProviderBudgetGuard":
        self._governance._acquire_rate_slot(self._provider)
        budget = self._governance.budget_for(self._provider)
        semaphore = self._governance._semaphores.get(self._provider)
        if semaphore is None:
            semaphore = asyncio.Semaphore(max(1, budget.max_concurrency))
            self._governance._semaphores[self._provider] = semaphore
        self._semaphore = semaphore
        await semaphore.acquire()
        stats = self._governance._stats_for(self._provider)
        stats.active += 1
        stats.max_active = max(stats.max_active, stats.active)
        self._stats = stats
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        if self._stats is not None:
            self._stats.active = max(0, self._stats.active - 1)
        if self._semaphore is not None:
            self._semaphore.release()
