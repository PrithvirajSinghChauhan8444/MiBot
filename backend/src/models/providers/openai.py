"""OpenAI LLM provider using official AsyncOpenAI SDK with streaming."""

import asyncio
import os
from typing import Any, AsyncIterator, Dict, List, Optional
from uuid import uuid4

from ..base import BaseLLMClient, iter_stream_with_timeout
from ..runtime_config import parse_thinking_kwargs, resolve_reasoning_effort, resolve_thinking_options
from ..types import (
    AuthenticationError,
    ModelEngineError,
    ProviderConnectionError,
    QuotaExceededError,
    StreamChunk,
)
from .openai_messages import build_chat_messages
from .openai_tool_stream import ToolCallAccumulator


class OpenAIClient(BaseLLMClient):
    """Client for OpenAI models (GPT-4o, o-series) using AsyncOpenAI."""

    def __init__(
        self,
        model_name: str = "gpt-4o",
        temperature: float = 0.0,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        **kwargs: Any,
    ) -> None:
        super().__init__(model_name=model_name, temperature=temperature, **kwargs)
        self.api_key = api_key or os.environ.get("OPENAI_API_KEY")
        if not self.api_key:
            raise AuthenticationError("OPENAI_API_KEY is not configured in environment or client.")

        thinking = resolve_thinking_options(parse_thinking_kwargs(kwargs))
        explicit_effort = kwargs.get("reasoning_effort")
        derived_effort = resolve_reasoning_effort(thinking) if self._supports_reasoning_effort() else None
        self.reasoning_effort = explicit_effort or derived_effort
        self.prompt_cache_key = kwargs.get("prompt_cache_key") or f"assistant-{uuid4()}"

        from openai import AsyncOpenAI
        self._client = AsyncOpenAI(api_key=self.api_key, base_url=base_url, timeout=self.timeout_seconds)

    def _supports_reasoning_effort(self) -> bool:
        name = self.model_name.lower()
        return (
            name.startswith(("o1", "o3", "o4"))
            or "gpt-5" in name
            or "gpt-6" in name
        )

    async def stream_chat(
        self,
        system_prompt: str,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
    ) -> AsyncIterator[StreamChunk]:
        """Streams text deltas, reasoning deltas, tool calls, and token usage from OpenAI."""
        payload_messages = build_chat_messages(system_prompt, messages)
        stream_kwargs = self._build_kwargs(payload_messages, tools)
        tool_calls = ToolCallAccumulator()

        try:
            stream = await asyncio.wait_for(
                self._client.chat.completions.create(**stream_kwargs),
                timeout=self.timeout_seconds,
            )
            async for chunk in iter_stream_with_timeout(stream, self.timeout_seconds):
                if chunk.usage:
                    for emitted in self._usage_chunk(chunk.usage):
                        yield emitted

                if not chunk.choices:
                    continue

                choice = chunk.choices[0]
                delta = choice.delta

                reasoning = _delta_field(delta, "reasoning_content") or _delta_field(delta, "reasoning")
                if reasoning:
                    yield StreamChunk(thought=reasoning, actual_model=self.model_name)

                if getattr(delta, "content", None):
                    yield StreamChunk(text_delta=delta.content, actual_model=self.model_name)

                for tc in getattr(delta, "tool_calls", None) or []:
                    fn = getattr(tc, "function", None)
                    tool_calls.add(
                        index=getattr(tc, "index", None),
                        call_id=getattr(tc, "id", None),
                        name=getattr(fn, "name", None) if fn else None,
                        arguments=getattr(fn, "arguments", None) if fn else None,
                    )

                if choice.finish_reason:
                    pending = tool_calls.flush()
                    if pending:
                        yield StreamChunk(tool_calls=pending, actual_model=self.model_name)
                    yield StreamChunk(finish_reason=choice.finish_reason, actual_model=self.model_name)

        except Exception as exc:
            self._handle_exception(exc)

    def _usage_chunk(self, usage: Any) -> List[StreamChunk]:
        prompt_details = getattr(usage, "prompt_tokens_details", None)
        completion_details = getattr(usage, "completion_tokens_details", None)
        cached = getattr(prompt_details, "cached_tokens", None) if prompt_details else None
        reasoning = getattr(completion_details, "reasoning_tokens", None) if completion_details else None
        return [StreamChunk(
            prompt_tokens=usage.prompt_tokens,
            completion_tokens=usage.completion_tokens,
            thinking_tokens=reasoning,
            cached_tokens=cached,
            actual_model=self.model_name,
        )]

    def _build_kwargs(self, messages: List[Dict[str, Any]], tools: Optional[List[Dict[str, Any]]]) -> Dict[str, Any]:
        """Assembles arguments for create() call."""
        kwargs: Dict[str, Any] = {
            "model": self.model_name,
            "messages": messages,
            "stream": True,
            "stream_options": {"include_usage": True},
            "prompt_cache_key": self.prompt_cache_key,
        }
        # Temperature is omitted or kept at 1 for o-series reasoning models
        if not self.model_name.startswith("o"):
            kwargs["temperature"] = self.temperature
        if self.reasoning_effort:
            kwargs["reasoning_effort"] = self.reasoning_effort
        if tools:
            kwargs["tools"] = tools
        return kwargs

    def _handle_exception(self, exc: Exception) -> None:
        """Translates OpenAI exceptions to typed errors."""
        if isinstance(exc, ModelEngineError):
            raise exc
        err_msg = str(exc).lower()
        if isinstance(exc, (asyncio.TimeoutError, TimeoutError)) or "timeout" in type(exc).__name__.lower() or "timed out" in err_msg:
            raise ProviderConnectionError(f"OpenAI stream timed out after {self.timeout_seconds}s: {exc}") from exc
        if "rate_limit" in err_msg or "429" in err_msg or "insufficient_quota" in err_msg:
            raise QuotaExceededError(f"OpenAI quota/rate limit error: {exc}") from exc
        if "invalid_api_key" in err_msg or "401" in err_msg or "authentication" in err_msg:
            raise AuthenticationError(f"OpenAI authentication failed: {exc}") from exc
        raise ProviderConnectionError(f"OpenAI stream failure: {exc}") from exc


def _delta_field(delta: Any, field: str) -> Any:
    value = getattr(delta, field, None)
    if value is not None:
        return value
    extra = getattr(delta, "model_extra", None) or {}
    if isinstance(extra, dict):
        return extra.get(field)
    return None
