"""Governed provider client wrapper with rate budgets, retries, and egress metrics."""

from __future__ import annotations

import json
from typing import Any, AsyncIterator, Dict, List, Optional

from .base import BaseLLMClient
from .provider_governance import ProviderGovernance, is_quota_error
from .types import ModelEngineError, StreamChunk


class GovernedLLMClient(BaseLLMClient):
    """Wraps a concrete provider client with budget enforcement and real metrics.

    Measures each provider request duration, records quota/retry/fallback counts,
    token/byte counts, and local-vs-cloud inference classification.
    """

    def __init__(
        self,
        client: BaseLLMClient,
        governance: ProviderGovernance,
        *,
        provider: Optional[str] = None,
        max_retries: int = 0,
    ) -> None:
        super().__init__(
            model_name=getattr(client, "model_name", "unknown"),
            temperature=getattr(client, "temperature", 0.0),
            timeout_seconds=getattr(client, "timeout_seconds", 60.0),
        )
        self.client = client
        self.governance = governance
        self.provider = (provider or getattr(client, "provider", "") or type(client).__name__).strip().lower()
        self.max_retries = max(0, int(max_retries))

    def __getattr__(self, name: str) -> Any:
        """Preserves provider-specific attributes and methods (e.g. close, provider extras)."""
        client = self.__dict__.get("client")
        if client is None:
            raise AttributeError(name)
        return getattr(client, name)

    @staticmethod
    def _prompt_bytes(system_prompt: str, messages: List[Dict[str, Any]]) -> int:
        try:
            serialized = json.dumps({"system": system_prompt, "messages": messages}, default=str)
        except Exception:
            serialized = str(system_prompt) + str(messages)
        return len(serialized.encode("utf-8"))

    def _record_outcome(
        self,
        *,
        started: float,
        status: str,
        retrying: bool,
        fallback_count: int,
        prompt_tokens: Optional[int],
        completion_tokens: Optional[int],
        prompt_bytes: int,
        completion_bytes: int,
        error: str = "",
    ) -> None:
        duration_ms = (self.governance._clock() - started) * 1000.0
        self.governance.record_request(
            self.provider,
            self.model_name,
            duration_ms,
            status=status,
            error=error,
            retry=retrying,
            fallback_count=fallback_count,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            prompt_bytes=prompt_bytes,
            completion_bytes=completion_bytes,
        )

    async def stream_chat(
        self,
        system_prompt: str,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
    ) -> AsyncIterator[StreamChunk]:
        prompt_bytes = self._prompt_bytes(system_prompt, messages)
        last_error: Optional[BaseException] = None
        for attempt in range(self.max_retries + 1):
            retrying = attempt > 0
            started = self.governance._clock()
            prompt_tokens: Optional[int] = None
            completion_tokens: Optional[int] = None
            fallback_count = 0
            completion_bytes = 0
            emitted = False
            try:
                async with self.governance.guard(self.provider):
                    async for chunk in self.client.stream_chat(system_prompt, messages, tools):
                        emitted = True
                        if chunk.prompt_tokens is not None:
                            prompt_tokens = chunk.prompt_tokens
                        if chunk.completion_tokens is not None:
                            completion_tokens = chunk.completion_tokens
                        if chunk.fallback_count is not None:
                            fallback_count = max(fallback_count, int(chunk.fallback_count))
                        if chunk.text_delta:
                            completion_bytes += len(chunk.text_delta.encode("utf-8"))
                        if chunk.thought:
                            completion_bytes += len(chunk.thought.encode("utf-8"))
                        yield chunk
                self._record_outcome(
                    started=started,
                    status="ok",
                    retrying=retrying,
                    fallback_count=fallback_count,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    prompt_bytes=prompt_bytes,
                    completion_bytes=completion_bytes,
                )
                return
            except Exception as exc:
                last_error = exc
                quota = is_quota_error(exc)
                if not getattr(exc, "_recorded_by_governance", False):
                    self._record_outcome(
                        started=started,
                        status="quota_error" if quota else "error",
                        retrying=retrying,
                        fallback_count=fallback_count,
                        prompt_tokens=prompt_tokens,
                        completion_tokens=completion_tokens,
                        prompt_bytes=prompt_bytes,
                        completion_bytes=completion_bytes,
                        error=str(exc),
                    )
                budget_error = bool(getattr(exc, "_recorded_by_governance", False))
                retryable = not budget_error and (
                    isinstance(exc, (ModelEngineError, TimeoutError, ConnectionError)) or quota
                )
                if attempt >= self.max_retries or emitted or not retryable:
                    raise
        if last_error is not None:
            raise last_error

    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        tools: Optional[List[Dict[str, Any]]] = None,
        attachments: Optional[List[Any]] = None,
    ) -> str:
        """Governed non-streaming generation that preserves provider-specific generate behavior."""
        user_message: Dict[str, Any] = {"role": "user", "content": user_prompt}
        if attachments:
            user_message["attachments"] = attachments
        prompt_bytes = self._prompt_bytes(system_prompt, [user_message])
        last_error: Optional[BaseException] = None
        for attempt in range(self.max_retries + 1):
            retrying = attempt > 0
            started = self.governance._clock()
            try:
                async with self.governance.guard(self.provider):
                    result = await self.client.generate(
                        system_prompt=system_prompt,
                        user_prompt=user_prompt,
                        tools=tools,
                        attachments=attachments,
                    )
                metrics = getattr(self.client, "last_call_metrics", None)
                last_call_metrics = dict(metrics) if isinstance(metrics, dict) else {}
                self.last_call_metrics = last_call_metrics
                self._record_outcome(
                    started=started,
                    status="ok",
                    retrying=retrying,
                    fallback_count=_metric_int(last_call_metrics.get("fallback_count")),
                    prompt_tokens=_metric_optional_int(last_call_metrics.get("prompt_tokens")),
                    completion_tokens=_metric_optional_int(last_call_metrics.get("completion_tokens")),
                    prompt_bytes=prompt_bytes,
                    completion_bytes=len(str(result).encode("utf-8")),
                )
                return result
            except Exception as exc:
                last_error = exc
                quota = is_quota_error(exc)
                if not getattr(exc, "_recorded_by_governance", False):
                    self._record_outcome(
                        started=started,
                        status="quota_error" if quota else "error",
                        retrying=retrying,
                        fallback_count=0,
                        prompt_tokens=None,
                        completion_tokens=None,
                        prompt_bytes=prompt_bytes,
                        completion_bytes=0,
                        error=str(exc),
                    )
                budget_error = bool(getattr(exc, "_recorded_by_governance", False))
                retryable = not budget_error and (
                    isinstance(exc, (ModelEngineError, TimeoutError, ConnectionError)) or quota
                )
                if attempt >= self.max_retries or not retryable:
                    raise
        if last_error is not None:
            raise last_error
        return ""


def _metric_int(raw: Any) -> int:
    try:
        return max(0, int(raw))
    except (TypeError, ValueError):
        return 0


def _metric_optional_int(raw: Any) -> Optional[int]:
    if raw is None:
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None
