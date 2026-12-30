"""Anthropic Claude LLM provider using direct async HTTP SSE streaming."""

import asyncio
import json
import os
from typing import Any, AsyncIterator, Dict, List, Optional
from uuid import uuid4

import httpx

from ..base import BaseLLMClient, iter_stream_with_timeout
from ..multimodal import build_anthropic_content
from ..runtime_config import (
    parse_thinking_kwargs,
    resolve_anthropic_thinking_budget,
    resolve_thinking_options,
)
from ..types import (
    AuthenticationError,
    ModelEngineError,
    ProviderConnectionError,
    QuotaExceededError,
    StreamChunk,
    ToolCallChunk,
)


class AnthropicClient(BaseLLMClient):
    """Client for Anthropic Claude models with streaming and thinking support."""

    API_URL = "https://api.anthropic.com/v1/messages"
    DEFAULT_ANTHROPIC_VERSION = "2023-06-01"

    def __init__(
        self,
        model_name: str = "claude-3-7-sonnet-20250219",
        temperature: float = 0.0,
        api_key: Optional[str] = None,
        max_tokens: int = 4096,
        **kwargs: Any,
    ) -> None:
        super().__init__(model_name=model_name, temperature=temperature, **kwargs)
        self.api_key = api_key or os.environ.get("ANTHROPIC_API_KEY")
        if not self.api_key:
            raise AuthenticationError("ANTHROPIC_API_KEY is not configured in environment or client.")
        self.max_tokens = max_tokens
        thinking = resolve_thinking_options(parse_thinking_kwargs(kwargs))
        self.thinking_budget = resolve_anthropic_thinking_budget(thinking)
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
        """Streams text deltas, thinking blocks, and tool use blocks from Anthropic."""
        headers = {
            "x-api-key": self.api_key,
            "anthropic-version": self.DEFAULT_ANTHROPIC_VERSION,
            "content-type": "application/json",
        }

        payloads = [self._build_payload(system_prompt, messages, tools)]
        if "thinking" in payloads[0]:
            payloads.append(self._build_payload(system_prompt, messages, tools, include_thinking=False))

        try:
            for idx, payload in enumerate(payloads):
                emitted = False
                try:
                    async for chunk in self._stream_payload(headers, payload):
                        emitted = True
                        yield chunk
                    return
                except ProviderConnectionError as exc:
                    if idx + 1 < len(payloads) and not emitted and self._is_thinking_rejected(exc):
                        continue
                    raise
        except ModelEngineError:
            raise
        except (asyncio.TimeoutError, TimeoutError, httpx.TimeoutException) as exc:
            raise ProviderConnectionError(
                f"Anthropic stream timed out after {self.timeout_seconds}s: {exc}"
            ) from exc
        except Exception as exc:
            raise ProviderConnectionError(f"Anthropic connection failure: {exc}") from exc

    async def _stream_payload(self, headers: Dict[str, str], payload: Dict[str, Any]) -> AsyncIterator[StreamChunk]:
        async with self._http_client.stream("POST", self.API_URL, headers=headers, json=payload) as response:
            if response.status_code in (401, 403):
                err_text = await response.aread()
                raise AuthenticationError(f"Anthropic authentication failed: {err_text.decode('utf-8', 'ignore')}")
            if response.status_code == 429:
                err_text = await response.aread()
                raise QuotaExceededError(f"Anthropic rate limit/quota error: {err_text.decode('utf-8', 'ignore')}")
            if response.status_code != 200:
                err_text = await response.aread()
                raise ProviderConnectionError(f"Anthropic API error (status {response.status_code}): {err_text.decode('utf-8', 'ignore')}")

            async for chunk in iter_stream_with_timeout(self._parse_sse_stream(response), self.timeout_seconds):
                yield chunk

    @staticmethod
    def _is_thinking_rejected(exc: Exception) -> bool:
        msg = str(exc).lower()
        return "400" in msg and ("thinking" in msg or "temperature" in msg)

    def _build_payload(
        self,
        system_prompt: str,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]],
        include_thinking: bool = True,
    ) -> Dict[str, Any]:
        """Formats request body for Anthropic Messages API with multimodal support."""
        formatted_messages = [
            self._format_message(msg)
            for msg in messages
            if msg.get("role") != "system"
        ]
        self._apply_prompt_cache(formatted_messages)

        payload: Dict[str, Any] = {
            "model": self.model_name,
            "max_tokens": self.max_tokens,
            "messages": formatted_messages,
        }
        if include_thinking and self.thinking_budget is not None:
            payload["max_tokens"] = max(self.max_tokens, self.thinking_budget + 1024)
            payload["thinking"] = {"type": "enabled", "budget_tokens": self.thinking_budget}
        else:
            payload["temperature"] = self.temperature

        if system_prompt:
            payload["system"] = [{
                "type": "text",
                "text": system_prompt,
                "cache_control": {"type": "ephemeral"},
            }]

        if tools:
            payload["tools"] = tools

        return payload

    @staticmethod
    def _apply_prompt_cache(messages: List[Dict[str, Any]]) -> None:
        """Adds an ephemeral cache breakpoint to the last message content block."""
        if not messages:
            return
        last = messages[-1]
        content = last.get("content")
        if isinstance(content, str):
            if content:
                last["content"] = [{
                    "type": "text",
                    "text": content,
                    "cache_control": {"type": "ephemeral"},
                }]
            return
        if isinstance(content, list) and content:
            block = content[-1]
            if isinstance(block, dict) and block.get("type") in ("text", "image", "document"):
                block["cache_control"] = {"type": "ephemeral"}

    @staticmethod
    def _format_message(msg: Dict[str, Any]) -> Dict[str, Any]:
        """Formats a single message including tool results, tool calls, and media blocks."""
        role = msg.get("role", "user")
        text = str(msg.get("content", ""))

        if role == "tool":
            tool_content: Any = text
            if msg.get("attachments"):
                tool_content = build_anthropic_content(text, msg.get("attachments"))
            return {
                "role": "user",
                "content": [
                    {
                        "type": "tool_result",
                        "tool_use_id": msg.get("tool_call_id") or msg.get("call_id") or "",
                        "content": tool_content,
                    }
                ],
            }

        tool_calls = msg.get("tool_calls") or []
        if role == "assistant" and tool_calls:
            blocks: List[Dict[str, Any]] = []
            if text:
                blocks.append({"type": "text", "text": text})
            for tc in tool_calls:
                fn = tc.get("function", {})
                args = fn.get("arguments", {})
                if isinstance(args, str):
                    try:
                        args = json.loads(args)
                    except json.JSONDecodeError:
                        args = {"raw": args}
                blocks.append({
                    "type": "tool_use",
                    "id": tc.get("id", ""),
                    "name": fn.get("name", ""),
                    "input": args,
                })
            return {"role": "assistant", "content": blocks}

        return {
            "role": role,
            "content": build_anthropic_content(text, msg.get("attachments")),
        }

    async def _parse_sse_stream(self, response: httpx.Response) -> AsyncIterator[StreamChunk]:
        """Parses Server-Sent Events stream from Anthropic."""
        active_tool_id: Optional[str] = None
        active_tool_name: Optional[str] = None
        active_tool_input_json: str = ""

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

            event_type = event.get("type")

            if event_type == "content_block_start":
                block = event.get("content_block", {})
                if block.get("type") == "tool_use":
                    active_tool_id = block.get("id", f"call_{uuid4().hex[:12]}")
                    active_tool_name = block.get("name", "")
                    active_tool_input_json = ""

            elif event_type == "content_block_delta":
                delta = event.get("delta", {})
                delta_type = delta.get("type")

                # Handle Claude internal reasoning / thinking deltas
                if delta_type == "thinking_delta":
                    yield StreamChunk(thought=delta.get("thinking", ""), actual_model=self.model_name)
                elif delta_type == "text_delta":
                    yield StreamChunk(text_delta=delta.get("text", ""), actual_model=self.model_name)
                elif delta_type == "input_json_delta":
                    active_tool_input_json += delta.get("partial_json", "")

            elif event_type == "content_block_stop":
                if active_tool_name:
                    yield StreamChunk(
                        tool_calls=[
                            ToolCallChunk(
                                call_id=active_tool_id or f"call_{uuid4().hex[:12]}",
                                tool_name=active_tool_name,
                                arguments_json=active_tool_input_json or "{}",
                            )
                        ],
                        actual_model=self.model_name,
                    )
                    active_tool_id = None
                    active_tool_name = None
                    active_tool_input_json = ""

            elif event_type == "message_start":
                msg = event.get("message", {})
                usage = msg.get("usage", {})
                if usage:
                    yield StreamChunk(
                        prompt_tokens=usage.get("input_tokens"),
                        cached_tokens=usage.get("cache_read_input_tokens"),
                        actual_model=msg.get("model") or self.model_name,
                    )

            elif event_type == "message_delta":
                usage = event.get("usage", {})
                if usage:
                    yield StreamChunk(
                        completion_tokens=usage.get("output_tokens"),
                        actual_model=self.model_name,
                    )
                stop_reason = event.get("delta", {}).get("stop_reason")
                if stop_reason:
                    yield StreamChunk(finish_reason=stop_reason, actual_model=self.model_name)
