"""Token accounting and token-bounded truncation for the context layer.

Uses ``tiktoken`` (cl100k_base) when available so budgets track actual model
tokens instead of character counts. Falls back to a conservative ~4-char per
token heuristic when the tokenizer cannot be loaded (e.g. minimal runtime).
"""

from __future__ import annotations

import math
import re
import sys
from functools import lru_cache
from typing import Any, Optional

_ENCODING_NAME = "cl100k_base"
_TOKEN_RE = re.compile(r"\w+|[^\w\s]")
_WARNED_FALLBACK = False


@lru_cache(maxsize=2)
def _load_encoding(name: str) -> Any:
    """Loads and caches a tiktoken encoding; returns None when unavailable."""
    global _WARNED_FALLBACK
    try:
        import tiktoken

        return tiktoken.get_encoding(name)
    except Exception as err:  # ImportError, network/cache failures
        if not _WARNED_FALLBACK:
            sys.stderr.write(
                f"[context] Warning: tiktoken encoding {name!r} unavailable ({err}); "
                "using heuristic token estimator.\n"
            )
            _WARNED_FALLBACK = True
        return None


def _heuristic_tokens(text: str) -> int:
    """Approximates BPE token count: ~4 word chars per token, 1 per symbol."""
    if not text:
        return 0
    tokens = 0
    for match in _TOKEN_RE.finditer(text):
        piece = match.group(0)
        if piece[0].isalnum() or piece[0] == "_":
            tokens += max(1, math.ceil(len(piece) / 4))
        else:
            tokens += 1
    return max(1, tokens)


def count_tokens(text: Any) -> int:
    """Counts tokens for arbitrary text using cl100k_base or a fallback."""
    if text is None:
        return 0
    value = text if isinstance(text, str) else str(text)
    if not value:
        return 0
    encoding = _load_encoding(_ENCODING_NAME)
    if encoding is not None:
        return len(encoding.encode(value, disallowed_special=()))
    return _heuristic_tokens(value)


def chars_to_token_budget(chars: int) -> int:
    """Converts a legacy character limit to a roughly equivalent token budget."""
    if chars is None or chars <= 0:
        return 0
    return max(1, math.ceil(chars / 4))


def _largest_prefix_within(text: str, max_tokens: int) -> str:
    """Returns the longest character prefix whose token count fits the budget."""
    if max_tokens <= 0 or not text:
        return ""
    if count_tokens(text) <= max_tokens:
        return text
    low, high = 0, len(text)
    while low < high:
        mid = (low + high + 1) // 2
        if count_tokens(text[:mid]) <= max_tokens:
            low = mid
        else:
            high = mid - 1
    return text[:low]


def _smallest_suffix_within(text: str, max_tokens: int) -> str:
    """Returns the longest character suffix whose token count fits the budget."""
    if max_tokens <= 0 or not text:
        return ""
    if count_tokens(text) <= max_tokens:
        return text
    low, high = 0, len(text)
    while low < high:
        mid = (low + high + 1) // 2
        if count_tokens(text[len(text) - mid :]) <= max_tokens:
            low = mid
        else:
            high = mid - 1
    return text[len(text) - low :] if low else ""


def truncate_to_tokens(
    text: Any,
    max_tokens: int,
    *,
    mode: str = "head",
    suffix: str = "...",
) -> str:
    """Truncates ``text`` to a token budget.

    ``mode`` is ``head`` (keep start), ``tail`` (keep end), or
    ``head_tail`` (keep both ends with an ellipsis marker between them).
    Returns the original string when it already fits.
    """
    if text is None:
        return ""
    value = text if isinstance(text, str) else str(text)
    if max_tokens <= 0 or not value:
        return ""
    if count_tokens(value) <= max_tokens:
        return value

    marker = suffix if count_tokens(suffix) < max_tokens else ""
    budget = max_tokens - count_tokens(marker) if marker else max_tokens
    if budget <= 0:
        return _largest_prefix_within(value, max_tokens)

    if mode == "tail":
        return _smallest_suffix_within(value, budget) + marker
    if mode == "head_tail":
        if budget < 2:
            return _largest_prefix_within(value, max_tokens)
        head_budget = budget // 2
        tail_budget = budget - head_budget
        head = _largest_prefix_within(value, head_budget).rstrip()
        tail = _smallest_suffix_within(value, tail_budget).lstrip()
        if not head:
            return _smallest_suffix_within(value, budget) + marker
        if not tail:
            return head + marker
        return f"{head}{marker}{tail}"
    return _largest_prefix_within(value, budget).rstrip() + marker


def trim_to_token_budget(text: str, max_tokens: int) -> str:
    """Convenience alias: head-preserving token truncation with ellipsis."""
    return truncate_to_tokens(text, max_tokens, mode="head")


def message_tokens(message: Any, overhead: int = 4) -> int:
    """Estimates token cost of one chat message including framing overhead."""
    if isinstance(message, dict):
        content = message.get("content", "")
        attachments = message.get("attachments") or []
    else:
        content = getattr(message, "content", "")
        attachments = getattr(message, "attachments", None) or []
    total = count_tokens(content) + overhead
    if attachments:
        total += count_tokens(str(attachments))
    return total
