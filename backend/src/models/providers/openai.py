"""OpenAI LLM provider using official AsyncOpenAI SDK with streaming."""

import asyncio
import json
import os
from typing import Any, AsyncIterator, Dict, List, Optional
from uuid import uuid4

from ..base import BaseLLMClient, iter_stream_with_timeout
from ..multimodal import build_openai_content
from ..types import (
    AuthenticationError,
    ModelEngineError,
    ProviderConnectionError,
    QuotaExceededError,
    StreamChunk,
    ToolCallChunk,
)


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

        from openai import AsyncOpenAI
        self._client = AsyncOpenAI(api_key=self.api_key, base_url=base_url, timeout=self.timeout_seconds)

    async def stream_chat(
        self,
        system_prompt: str,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
    ) -> AsyncIterator[StreamChunk]:
        """Streams text deltas, tool call chunks, and token usage from OpenAI."""
        payload_messages = self._build_messages(system_prompt, messages)
        stream_kwargs = self._build_kwargs(payload_messages, tools)

        try:
            stream = await asyncio.wait_for(
                self._client.chat.completions.create(**stream_kwargs),
                timeout=self.timeout_seconds,
            )
            async for chunk in iter_stream_with_timeout(stream, self.timeout_seconds):
                if chunk.usage:
                    usage = chunk.usage
                    prompt_details = getattr(usage, "prompt_tokens_details", None)
                    completion_details = getattr(usage, "completion_tokens_details", None)
                    cached = getattr(prompt_details, "cached_tokens", None) if prompt_details else None
                    reasoning = getattr(completion_details, "reasoning_tokens", None) if completion_details else None
                    yield StreamChunk(
                        prompt_tokens=usage.prompt_tokens,
                        completion_tokens=usage.completion_tokens,
                        thinking_tokens=reasoning,
                        cached_tokens=cached,
                        actual_model=self.model_name,
                    )

                if not chunk.choices:
                    continue

                choice = chunk.choices[0]
                delta = choice.delta

                if getattr(delta, "content", None):
                    yield StreamChunk(text_delta=delta.content, actual_model=self.model_name)

                if getattr(delta, "tool_calls", None):
                    for tc in delta.tool_calls:
                        fn = tc.function
                        if fn and fn.name:
                            call_id = tc.id or f"call_{uuid4().hex[:12]}"
                            yield StreamChunk(
                                tool_calls=[
                                    ToolCallChunk(
                                        call_id=call_id,
                                        tool_name=fn.name,
                                        arguments_json=fn.arguments or "{}",
                                    )
                                ],
                                actual_model=self.model_name,
                            )

                if choice.finish_reason:
                    yield StreamChunk(finish_reason=choice.finish_reason, actual_model=self.model_name)

        except Exception as exc:
            self._handle_exception(exc)

    def _build_messages(self, system_prompt: str, messages: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Formats system prompt, chat messages, tool calls, and multimodal attachments for OpenAI."""
        result: List[Dict[str, Any]] = []
        if system_prompt:
            result.append({"role": "system", "content": system_prompt})

        for msg in messages:
            role = msg.get("role", "user")
            text = str(msg.get("content", ""))

            if role == "tool":
                result.append({
                    "role": "tool",
                    "tool_call_id": msg.get("tool_call_id") or msg.get("call_id") or "",
                    "content": text,
                })
                if msg.get("attachments"):
                    result.append({
                        "role": "user",
                        "content": build_openai_content("Media returned by tool:", msg.get("attachments")),
                    })
                continue

            entry: Dict[str, Any] = {
                "role": role,
                "content": build_openai_content(text, msg.get("attachments")),
            }
            if msg.get("tool_calls"):
                entry["tool_calls"] = self._format_tool_calls(msg["tool_calls"])
            result.append(entry)

        return result

    @staticmethod
    def _format_tool_calls(tool_calls: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Normalizes tool call dictionaries into OpenAI chat completions schema."""
        formatted: List[Dict[str, Any]] = []
        for tc in tool_calls:
            fn = tc.get("function", {})
            args = fn.get("arguments", {})
            args_str = args if isinstance(args, str) else json.dumps(args)
            formatted.append({
                "id": tc.get("id", ""),
                "type": "function",
                "function": {
                    "name": fn.get("name", ""),
                    "arguments": args_str,
                },
            })
        return formatted

    def _build_kwargs(self, messages: List[Dict[str, Any]], tools: Optional[List[Dict[str, Any]]]) -> Dict[str, Any]:
        """Assembles arguments for create() call."""
        kwargs: Dict[str, Any] = {
            "model": self.model_name,
            "messages": messages,
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        # Temperature is omitted or kept at 1 for o-series reasoning models
        if not self.model_name.startswith("o"):
            kwargs["temperature"] = self.temperature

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
