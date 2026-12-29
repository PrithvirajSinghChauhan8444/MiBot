"""Maps BrowserAgent tool schemas to official Playwright MCP calls and formats results."""

from __future__ import annotations

from typing import Any, Dict, Optional, Tuple

from src.agents.browser.bridge_config import resolve_output_filename
from src.agents.browser.response_format import (
    DEFAULT_READ_CONTENT_CHARS,
    DEFAULT_SCROLL_PIXELS,
    DEFAULT_SNAPSHOT_CHARS,
    build_scroll_function,
    format_read_content_output,
    format_scroll_output,
    format_snapshot_output,
)

_READ_CONTENT_FUNCTION = (
    "() => ({ title: document.title || '', url: location.href || '', "
    "text: ((document.body && document.body.innerText) || '').trim() })"
)

_KEY_ALIASES = {
    "enter": "Enter",
    "return": "Enter",
    "esc": "Escape",
    "escape": "Escape",
    "tab": "Tab",
    "backspace": "Backspace",
    "delete": "Delete",
    "space": "Space",
    "up": "ArrowUp",
    "down": "ArrowDown",
    "left": "ArrowLeft",
    "right": "ArrowRight",
    "pagedown": "PageDown",
    "pageup": "PageUp",
}


def _move_selector(args: Dict[str, Any]) -> None:
    if "selector" not in args:
        return
    selector = args.pop("selector")
    args.setdefault("target", selector)
    args.setdefault("element", str(selector))


def _anchor_filename(args: Dict[str, Any], output_dir: str) -> None:
    if "filename" not in args:
        return
    resolved = resolve_output_filename(args.get("filename"), output_dir)
    if resolved:
        args["filename"] = resolved
    else:
        args.pop("filename", None)


def _normalize_url(raw: Any) -> str:
    url = str(raw or "").strip()
    if url and "://" not in url and not url.startswith(("about:", "data:")):
        url = "https://" + url
    return url


def _normalize_fields(args: Dict[str, Any]) -> None:
    for field in args.get("fields") or []:
        if not isinstance(field, dict):
            continue
        _move_selector(field)
        field.setdefault("name", str(field.get("target", "")))
        field.setdefault("type", "textbox")
        if "value" in field:
            field["value"] = str(field["value"])


def normalize_tool_call(
    tool_name: str, arguments: Optional[Dict[str, Any]], output_dir: str
) -> Tuple[str, Dict[str, Any]]:
    """Maps BrowserAgent tool args to official Playwright MCP tool names/args."""
    args = dict(arguments or {})
    if tool_name == "browser_navigate":
        args["url"] = _normalize_url(args.get("url"))
        return "browser_navigate", args
    if tool_name == "browser_snapshot":
        args.pop("offset", None)
        args.pop("max_chars", None)
        _anchor_filename(args, output_dir)
        return "browser_snapshot", args
    if tool_name == "browser_read_content":
        return "browser_evaluate", {"function": _READ_CONTENT_FUNCTION, "format": "json"}
    if tool_name == "browser_find":
        if "max_results" in args:
            args.setdefault("maxResults", args.pop("max_results"))
        _anchor_filename(args, output_dir)
        return "browser_find", args
    if tool_name == "browser_click":
        _move_selector(args)
        if "double_click" in args:
            args.setdefault("doubleClick", args.pop("double_click"))
        return "browser_click", args
    if tool_name == "browser_type":
        _move_selector(args)
        if "press_enter" in args:
            args.setdefault("submit", args.pop("press_enter"))
        return "browser_type", args
    if tool_name == "browser_fill_form":
        _normalize_fields(args)
        return "browser_fill_form", args
    if tool_name == "browser_select_option":
        _move_selector(args)
        if "value" in args and "values" not in args:
            args["values"] = [args.pop("value")]
        return "browser_select_option", args
    if tool_name == "browser_press_key":
        if isinstance(args.get("key"), str):
            key = args["key"].strip()
            args["key"] = _KEY_ALIASES.get(key.lower(), key)
        return "browser_press_key", args
    if tool_name == "browser_hover":
        _move_selector(args)
        return "browser_hover", args
    if tool_name == "browser_scroll":
        try:
            amount = int(args.get("amount") or DEFAULT_SCROLL_PIXELS)
        except (TypeError, ValueError):
            amount = DEFAULT_SCROLL_PIXELS
        return "browser_evaluate", {
            "function": build_scroll_function(str(args.get("direction") or "down"), amount),
            "format": "json",
        }
    if tool_name == "browser_wait_for":
        if "text_gone" in args:
            args.setdefault("textGone", args.pop("text_gone"))
        if "seconds" in args:
            args.setdefault("time", args.pop("seconds"))
        return "browser_wait_for", args
    if tool_name in ("browser_take_screenshot", "browser_screenshot"):
        _move_selector(args)
        if "path" in args:
            args.setdefault("filename", args.pop("path"))
        if "full_page" in args:
            args.setdefault("fullPage", args.pop("full_page"))
        _anchor_filename(args, output_dir)
        return "browser_take_screenshot", args
    if tool_name == "browser_evaluate":
        if "code" in args:
            args.setdefault("function", args.pop("code"))
        _move_selector(args)
        function = args.get("function")
        if isinstance(function, str) and function.strip():
            trimmed = function.strip()
            if "=>" not in trimmed and not trimmed.startswith(("function", "async")):
                args["function"] = f"() => ({trimmed})"
        _anchor_filename(args, output_dir)
        return "browser_evaluate", args
    if tool_name == "browser_handle_dialog":
        if "prompt_text" in args:
            args.setdefault("promptText", args.pop("prompt_text"))
        return "browser_handle_dialog", args
    if tool_name == "browser_file_upload":
        if isinstance(args.get("paths"), str):
            args["paths"] = [args["paths"]]
        return "browser_file_upload", args
    if tool_name == "browser_tabs":
        args["action"] = str(args.get("action") or "list").strip().lower()
        url = _normalize_url(args.get("url"))
        if url:
            args["url"] = url
        return "browser_tabs", args
    if tool_name == "browser_console_messages":
        args.setdefault("level", "error")
        return "browser_console_messages", args
    return tool_name, args


def postprocess_tool_output(tool_name: str, original_args: Dict[str, Any], output: str) -> str:
    """Applies snapshot/text pagination and scroll summary formatting."""
    if tool_name == "browser_snapshot":
        return format_snapshot_output(
            output,
            int(original_args.get("offset") or 0),
            int(original_args.get("max_chars") or DEFAULT_SNAPSHOT_CHARS),
        )
    if tool_name == "browser_read_content":
        return format_read_content_output(
            output,
            int(original_args.get("offset") or 0),
            int(original_args.get("max_length") or DEFAULT_READ_CONTENT_CHARS),
        )
    if tool_name == "browser_scroll":
        return format_scroll_output(output)
    return output
