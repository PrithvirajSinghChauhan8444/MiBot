"""OpenCode Go subscription LLM provider using OpenAI-compatible streaming."""

from __future__ import annotations

import asyncio
import json
import os
from typing import Any, AsyncIterator, Dict, List, Optional
from uuid import uuid4

import httpx

from ..base import BaseLLMClient, iter_stream_with_timeout
from ..multimodal import build_opencode_content
from ..runtime_config import parse_thinking_kwargs, resolve_reasoning_effort, resolve_thinking_options
from ..types import (
    AuthenticationError,
    ModelEngineError,
    ModelNotFoundError,
    ProviderConnectionError,
    QuotaExceededError,
    StreamChunk,
)
from .opencode_credentials import OpencodeCredentialResolver
from .openai_messages import build_chat_messages
from .openai_tool_stream import ToolCallAccumulator


class OpencodeClient(BaseLLMClient):
    """Client for models covered by an OpenCode Go subscription via Console inference."""

    DEFAULT_MODEL = "deepseek-v4.1-flash"
    DEFAULT_BASE_URL = "https://opencode.ai/inference/go"
    DEFAULT_TIMEOUT_SECONDS = 120.0
    USER_AGENT = "ai-personal-assistant-backend/1.0"
    CHAT_COMPLETIONS_PATH = "/openai/v1/chat/completions"

    def __init__(
        self,
        model_name: str = DEFAULT_MODEL,
        temperature: float = 0.0,
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        **kwargs: Any,
    ) -> None:
        kwargs.setdefault("timeout_seconds", self.DEFAULT_TIMEOUT_SECONDS)
        super().__init__(model_name=model_name, temperature=temperature, **kwargs)
        self.provider = "opencode"
        self.api_key = OpencodeCredentialResolver().resolve(api_key)
        self.base_url = (base_url or os.environ.get("OPENCODE_BASE_URL") or self.DEFAULT_BASE_URL).rstrip("/")
        self.session_id = self.extra_kwargs.pop("session_id", None) or f"assistant-{uuid4()}"
        self.max_tokens = self.extra_kwargs.pop("max_tokens", None)
        explicit_effort = self.extra_kwargs.pop("reasoning_effort", None)
        thinking = resolve_thinking_options(parse_thinking_kwargs(kwargs))
        self.reasoning_effort = explicit_effort or resolve_reasoning_effort(thinking)
        self.last_opencode_usage: Dict[str, Any] = {}
        self._http_client = httpx.AsyncClient(
            timeout=self.timeout_seconds,
            limits=httpx.Limits(max_connections=100, max_keepalive_connections=20),
        )

    async def close(self) -> None:
        """Closes the shared HTTP connection pool."""
        await self._http_client.aclose()

    async def stream_chat(
        self,
        system_prompt: str,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
    ) -> AsyncIterator[StreamChunk]:
        """Streams thoughts, text deltas, tool calls, and usage from OpenCode Go models."""
        payload = self._build_payload(system_prompt, messages, tools)
        headers = self._build_headers()

        try:
            async with self._http_client.stream(
                "POST", self._chat_url, headers=headers, json=payload
            ) as response:
                if response.status_code != 200:
                    await self._raise_for_response(response)
                async for chunk in iter_stream_with_timeout(
                    self._parse_sse_stream(response), self.timeout_seconds
                ):
                    yield chunk
        except ModelEngineError:
            raise
        except (asyncio.TimeoutError, TimeoutError, httpx.TimeoutException) as exc:
            raise ProviderConnectionError(
                f"OpenCode stream timed out after {self.timeout_seconds}s: {exc}"
            ) from exc
        except httpx.HTTPError as exc:
            raise ProviderConnectionError(f"OpenCode connection failure: {exc}") from exc
        except Exception as exc:
            raise ProviderConnectionError(f"OpenCode stream failure: {exc}") from exc

    @property
    def _chat_url(self) -> str:
        return f"{self.base_url}{self.CHAT_COMPLETIONS_PATH}"

    def _build_headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "User-Agent": self.USER_AGENT,
            "x-opencode-session": self.session_id,
        }

    def _build_payload(
        self,
        system_prompt: str,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]],
    ) -> Dict[str, Any]:
        payload: Dict[str, Any] = {
            "model": self.model_name,
            "messages": build_chat_messages(system_prompt, messages, build_opencode_content),
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        if self.temperature is not None:
            payload["temperature"] = self.temperature
        if self.max_tokens is not None:
            payload["max_tokens"] = self.max_tokens
        if self.reasoning_effort:
            payload["reasoning_effort"] = self.reasoning_effort
        if tools:
            payload["tools"] = tools
        return payload

    async def _raise_for_response(self, response: httpx.Response) -> None:
        status = response.status_code
        body = (await response.aread()).decode("utf-8", "ignore")
        if status in (401, 403):
            raise AuthenticationError(
                f"OpenCode Go authentication/entitlement failed ({status}): {body}"
            )
        if status == 404:
            raise ModelNotFoundError(f"OpenCode model '{self.model_name}' not found: {body}")
        if status == 429:
            raise QuotaExceededError(f"OpenCode Go rate limit/quota exceeded: {body}")
        raise ProviderConnectionError(f"OpenCode API error (status {status}): {body}")

    async def _parse_sse_stream(self, response: httpx.Response) -> AsyncIterator[StreamChunk]:
        tool_calls = ToolCallAccumulator()
        async for line in response.aiter_lines():
            line = line.strip()
            if not line or not line.startswith("data:"):
                continue
            data_str = line[5:].strip()
            if data_str == "[DONE]":
                break
            try:
                event = json.loads(data_str)
            except json.JSONDecodeError:
                continue
            for chunk in self._translate_event(event, tool_calls):
                yield chunk
        pending = tool_calls.flush()
        if pending:
            yield StreamChunk(tool_calls=pending, actual_model=self.model_name)

    def _translate_event(
        self,
        event: Dict[str, Any],
        tool_calls: ToolCallAccumulator,
    ) -> List[StreamChunk]:
        actual_model = str(event.get("model") or self.model_name)
        chunks: List[StreamChunk] = []
        if isinstance(event.get("usage"), dict):
            chunks.append(self._usage_chunk(event["usage"], actual_model))
        choices = event.get("choices") or []
        if not choices:
            return chunks

        choice = choices[0]
        delta = choice.get("delta") or {}
        reasoning = delta.get("reasoning_content") or delta.get("reasoning")
        if reasoning:
            chunks.append(StreamChunk(thought=reasoning, actual_model=actual_model))
        if delta.get("content"):
            chunks.append(StreamChunk(text_delta=delta["content"], actual_model=actual_model))
        for tool_delta in delta.get("tool_calls") or []:
            fn = tool_delta.get("function") or {}
            tool_calls.add(
                index=tool_delta.get("index"),
                call_id=tool_delta.get("id"),
                name=fn.get("name"),
                arguments=fn.get("arguments"),
            )

        finish_reason = choice.get("finish_reason")
        if finish_reason:
            pending = tool_calls.flush()
            if pending:
                chunks.append(StreamChunk(tool_calls=pending, actual_model=actual_model))
            chunks.append(StreamChunk(finish_reason=finish_reason, actual_model=actual_model))
        return chunks

    def _usage_chunk(self, usage: Dict[str, Any], actual_model: str) -> StreamChunk:
        prompt_details = usage.get("prompt_tokens_details") or {}
        completion_details = usage.get("completion_tokens_details") or {}
        if isinstance(usage.get("opencode"), dict):
            self.last_opencode_usage = usage["opencode"]
        return StreamChunk(
            prompt_tokens=usage.get("prompt_tokens"),
            completion_tokens=usage.get("completion_tokens"),
            thinking_tokens=completion_details.get("reasoning_tokens"),
            cached_tokens=prompt_details.get("cached_tokens"),
            actual_model=actual_model,
        )


