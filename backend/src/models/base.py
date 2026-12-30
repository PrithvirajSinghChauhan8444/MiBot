"""Base abstract interface for all LLM providers in Layer 7 Model Engine."""

import asyncio
import time
from abc import ABC, abstractmethod
from typing import Any, AsyncIterator, Dict, List, Optional

from .types import StreamChunk


async def iter_stream_with_timeout(stream: AsyncIterator[Any], timeout_seconds: float) -> AsyncIterator[Any]:
    """Yields items from an async stream, raising TimeoutError when any item stalls past timeout_seconds."""
    iterator = stream.__aiter__()
    while True:
        try:
            yield await asyncio.wait_for(iterator.__anext__(), timeout=timeout_seconds)
        except StopAsyncIteration:
            return


class BaseLLMClient(ABC):
    """Abstract parent class establishing the unified contract for all LLM providers."""

    def __init__(self, model_name: str, temperature: float = 0.0, timeout_seconds: float = 60.0, **kwargs: Any) -> None:
        self.model_name = model_name
        self.temperature = temperature
        self.timeout_seconds = timeout_seconds
        self.extra_kwargs = kwargs
        self.last_call_metrics: Dict[str, Any] = {}

    @abstractmethod
    async def stream_chat(
        self,
        system_prompt: str,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
    ) -> AsyncIterator[StreamChunk]:
        """Streams normalized chunks from the underlying LLM provider.

        Yields:
            StreamChunk: Normalized chunk containing text deltas, thoughts, or tool calls.
        """
        pass

    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        tools: Optional[List[Dict[str, Any]]] = None,
        attachments: Optional[List[Any]] = None,
    ) -> str:
        """Convenience method for non-streaming single-turn generation with optional media attachments."""
        user_message: Dict[str, Any] = {"role": "user", "content": user_prompt}
        if attachments:
            user_message["attachments"] = attachments
        messages = [user_message]
        text_parts: List[str] = []
        start = time.perf_counter()
        first_chunk_at: Optional[float] = None
        metrics: Dict[str, Any] = {}
        try:
            async for chunk in self.stream_chat(system_prompt, messages, tools):
                if first_chunk_at is None:
                    first_chunk_at = time.perf_counter()
                for field in ("prompt_tokens", "completion_tokens", "thinking_tokens", "cached_tokens"):
                    value = getattr(chunk, field, None)
                    if value is not None:
                        metrics[field] = value
                if getattr(chunk, "actual_model", None):
                    metrics["actual_model"] = chunk.actual_model
                if getattr(chunk, "fallback_count", None) is not None:
                    metrics["fallback_count"] = chunk.fallback_count
                if chunk.text_delta:
                    text_parts.append(chunk.text_delta)
            return "".join(text_parts)
        finally:
            end = time.perf_counter()
            metrics["total_ms"] = int(round((end - start) * 1000))
            if first_chunk_at is not None:
                metrics["ttft_ms"] = int(round((first_chunk_at - start) * 1000))
            self.last_call_metrics = metrics

    def normalize_tools(self, tools: Optional[List[Dict[str, Any]]]) -> Any:
        """Converts generic JSON schemas into provider-specific tool representations."""
        return tools
