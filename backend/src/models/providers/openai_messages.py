"""Shared message formatting for OpenAI-compatible chat completions providers."""

from __future__ import annotations

import json
from typing import Any, Callable, Dict, List, Optional, Union

from ..multimodal import build_openai_content

ContentBuilder = Callable[[str, Optional[List[Any]]], Union[str, List[Dict[str, Any]]]]


def build_chat_messages(
    system_prompt: str,
    messages: List[Dict[str, Any]],
    content_builder: ContentBuilder = build_openai_content,
) -> List[Dict[str, Any]]:
    """Converts generic conversation messages into OpenAI chat completions schema."""
    formatted: List[Dict[str, Any]] = []
    if system_prompt:
        formatted.append({"role": "system", "content": system_prompt})
    for msg in messages:
        formatted.extend(_format_chat_message(msg, content_builder))
    return formatted


def _format_chat_message(
    msg: Dict[str, Any],
    content_builder: ContentBuilder,
) -> List[Dict[str, Any]]:
    role = msg.get("role", "user")
    text = str(msg.get("content", ""))

    if role == "tool":
        entries: List[Dict[str, Any]] = [{
            "role": "tool",
            "tool_call_id": msg.get("tool_call_id") or msg.get("call_id") or "",
            "content": text,
        }]
        if msg.get("attachments"):
            entries.append({
                "role": "user",
                "content": content_builder("Media returned by tool:", msg.get("attachments")),
            })
        return entries

    entry: Dict[str, Any] = {
        "role": role,
        "content": content_builder(text, msg.get("attachments")),
    }
    if msg.get("tool_calls"):
        entry["tool_calls"] = format_tool_calls(msg["tool_calls"])
    return [entry]


def format_tool_calls(tool_calls: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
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
