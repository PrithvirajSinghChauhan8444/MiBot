"""Response formatting and pagination helpers for BrowserAgent tool outputs."""

from __future__ import annotations

import json
from typing import Any, Dict, Tuple

DEFAULT_SNAPSHOT_CHARS = 9000
MAX_SNAPSHOT_CHARS = 40000
DEFAULT_READ_CONTENT_CHARS = 8000
MAX_READ_CONTENT_CHARS = 40000
DEFAULT_SCROLL_PIXELS = 600
MAX_SCROLL_PIXELS = 20000


def strip_playwright_boilerplate(text: str) -> str:
    """Removes generated 'Ran Playwright code' blocks from MCP tool output."""
    marker = "### Ran Playwright code"
    while marker in text:
        idx = text.index(marker)
        rest = text[idx + len(marker) :]
        next_section = rest.find("\n### ")
        if next_section < 0:
            text = text[:idx]
            break
        text = text[:idx] + rest[next_section + 1 :]
    return text.strip()


def extract_markdown_section(text: str, heading: str) -> Tuple[str, bool]:
    """Returns the content under a top-level '### Heading' marker."""
    prefix = heading + "\n"
    if text.startswith(prefix):
        start = len(prefix)
    else:
        marker = "\n" + prefix
        idx = text.find(marker)
        if idx < 0:
            return "", False
        start = idx + len(marker)
    rest = text[start:]
    next_section = rest.find("\n### ")
    if next_section >= 0:
        rest = rest[:next_section]
    return rest.strip(), True


def format_snapshot_output(raw: str, offset: int = 0, max_chars: int = DEFAULT_SNAPSHOT_CHARS) -> str:
    """Strips boilerplate and pages oversized accessibility snapshots."""
    text = strip_playwright_boilerplate(raw)
    if max_chars <= 0:
        max_chars = DEFAULT_SNAPSHOT_CHARS
    max_chars = min(max_chars, MAX_SNAPSHOT_CHARS)
    offset = max(0, offset)
    total = len(text)
    if total == 0:
        return text
    if offset >= total:
        return (
            f"[Snapshot offset {offset} is past the end of the snapshot ({total} chars). "
            "Call browser_snapshot without offset or use browser_read_content / browser_find.]"
        )
    end = min(offset + max_chars, total)
    chunk = text[offset:end]
    if offset == 0 and end == total:
        return chunk
    if end >= total:
        notice = f"[Snapshot chars {offset + 1}-{end} of {total} (end of snapshot).]"
    else:
        notice = (
            f"[Snapshot chars {offset + 1}-{end} of {total}. "
            f"Call browser_snapshot with offset={end} for the rest, or use browser_find / "
            "browser_read_content for targeted extraction.]"
        )
    return f"{chunk}\n\n{notice}"


def _paginate_plain_text(text: str, offset: int, max_length: int, tool_name: str) -> str:
    offset = max(0, offset)
    total = len(text)
    end = min(offset + max_length, total)
    chunk = text[offset:end]
    if end < total:
        return (
            f"{chunk}\n\n[Output chars {offset + 1}-{end} of {total}. "
            f"Call {tool_name} with offset={end} for more.]"
        )
    return chunk


def format_read_content_output(
    raw: str, offset: int = 0, max_length: int = DEFAULT_READ_CONTENT_CHARS
) -> str:
    """Formats browser_evaluate JSON into title/URL/visible text with paging."""
    cleaned = strip_playwright_boilerplate(raw)
    if max_length <= 0:
        max_length = DEFAULT_READ_CONTENT_CHARS
    max_length = min(max_length, MAX_READ_CONTENT_CHARS)
    offset = max(0, offset)

    result_text, ok = extract_markdown_section(cleaned, "### Result")
    if not ok:
        result_text = cleaned
    try:
        payload: Dict[str, Any] = json.loads(result_text)
    except (json.JSONDecodeError, TypeError):
        return _paginate_plain_text(cleaned, offset, max_length, "browser_read_content")

    if not isinstance(payload, dict):
        return _paginate_plain_text(cleaned, offset, max_length, "browser_read_content")

    title = str(payload.get("title") or "").strip()
    url = str(payload.get("url") or "").strip()
    text = str(payload.get("text") or "").strip()
    total = len(text)
    if offset > total:
        offset = total
    end = min(offset + max_length, total)
    chunk = text[offset:end]

    lines = []
    if title:
        lines.append(f"Title: {title}")
    if url:
        lines.append(f"URL: {url}")
    if total == 0:
        lines.append("\n(No visible page text found. The page may still be loading or rendered on a canvas.)")
        return "\n".join(lines)
    lines.append(f"\nPage text ({total} chars):\n{chunk}")
    if end < total:
        lines.append(
            f"\n[Page text chars {offset + 1}-{end} of {total}. Call browser_read_content with "
            f"offset={end} for more, or use browser_find / browser_evaluate for targeted extraction.]"
        )
    return "\n".join(lines)


def build_scroll_function(direction: str = "down", amount: int = DEFAULT_SCROLL_PIXELS) -> str:
    """Builds a JS function that scrolls the viewport and reports position."""
    if amount <= 0:
        amount = DEFAULT_SCROLL_PIXELS
    amount = min(amount, MAX_SCROLL_PIXELS)
    normalized = (direction or "down").strip().lower()
    if normalized == "up":
        target_expr = f"Math.max(0, window.scrollY - {amount})"
    elif normalized == "top":
        target_expr = "0"
    elif normalized == "bottom":
        target_expr = "maxY"
    else:
        target_expr = f"Math.min(maxY, window.scrollY + {amount})"
    return (
        "() => { const maxY = Math.max(document.documentElement ? document.documentElement.scrollHeight : 0, "
        "document.body ? document.body.scrollHeight : 0); "
        f"const targetY = {target_expr}; "
        "window.scrollTo(window.scrollX, Math.max(0, targetY)); "
        "return { scrollY: Math.round(window.scrollY), innerHeight: window.innerHeight, scrollHeight: maxY }; }"
    )


def format_scroll_output(raw: str) -> str:
    """Formats the scroll evaluate result into a concise status line."""
    cleaned = strip_playwright_boilerplate(raw)
    result_text, ok = extract_markdown_section(cleaned, "### Result")
    if not ok:
        return cleaned
    try:
        payload = json.loads(result_text)
    except (json.JSONDecodeError, TypeError):
        return cleaned
    if not isinstance(payload, dict):
        return cleaned
    try:
        scroll_y = float(payload.get("scrollY", 0))
        inner_height = float(payload.get("innerHeight", 0))
        scroll_height = float(payload.get("scrollHeight", 0))
    except (TypeError, ValueError):
        return cleaned
    suffix = " (at bottom of page)" if scroll_y + inner_height >= scroll_height - 2 else ""
    return (
        f"Scrolled. scrollY={scroll_y:.0f}, viewport={inner_height:.0f}, "
        f"scrollHeight={scroll_height:.0f}{suffix}"
    )
