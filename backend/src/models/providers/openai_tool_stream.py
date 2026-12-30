"""Shared streaming tool-call fragment accumulator for OpenAI-compatible providers."""

from __future__ import annotations

from typing import Dict, List, Optional
from uuid import uuid4

from ..types import ToolCallChunk


class ToolCallAccumulator:
    """Collects streamed tool-call fragments and emits complete ToolCallChunks."""

    def __init__(self) -> None:
        self._pending: Dict[int, Dict[str, str]] = {}

    def add(
        self,
        index: Optional[int] = None,
        call_id: Optional[str] = None,
        name: Optional[str] = None,
        arguments: Optional[str] = None,
    ) -> None:
        """Adds one streamed fragment for a tool call slot."""
        slot = int(index or 0)
        entry = self._pending.setdefault(slot, {"id": "", "name": "", "arguments": ""})
        if call_id:
            entry["id"] = str(call_id)
        if name:
            entry["name"] = str(name)
        if arguments:
            entry["arguments"] += str(arguments)

    def flush(self) -> List[ToolCallChunk]:
        """Emits accumulated complete tool calls and resets the accumulator."""
        if not self._pending:
            return []
        calls: List[ToolCallChunk] = []
        for slot in sorted(self._pending):
            entry = self._pending[slot]
            if not entry["name"]:
                continue
            calls.append(
                ToolCallChunk(
                    call_id=entry["id"] or f"call_{uuid4().hex[:12]}",
                    tool_name=entry["name"],
                    arguments_json=entry["arguments"] or "{}",
                )
            )
        self._pending.clear()
        return calls
