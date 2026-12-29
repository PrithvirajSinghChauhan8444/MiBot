"""Tool definitions for BrowserAgent (Playwright MCP backed)."""

from typing import Any, Dict, List

from src.agents.contracts import ToolDefinition

_CAPABILITY = "browser"


def _tool(
    name: str,
    description: str,
    parameters: Dict[str, Any],
    *,
    risk: str = "LOW",
    tip: str = "",
) -> ToolDefinition:
    return ToolDefinition(
        name=name,
        category="browser",
        description=description,
        risk=risk,
        prompt_usage_tip=tip,
        parameters=parameters,
        execution_domain="mcp_bridge",
        required_capability=_CAPABILITY,
    )


BROWSER_TOOLS: List[ToolDefinition] = [
    _tool(
        "browser_navigate",
        "Open a URL in the active browser tab and wait for the page to load.",
        {
            "type": "object",
            "properties": {"url": {"type": "string", "description": "HTTP/HTTPS URL to open"}},
            "required": ["url"],
        },
        tip="After navigating, use browser_read_content for text extraction or browser_snapshot for clickable element refs.",
    ),
    _tool(
        "browser_snapshot",
        "Capture the accessibility tree of the current page with interactive element refs (e.g. e12).",
        {
            "type": "object",
            "properties": {
                "target": {"type": "string", "description": "Optional element ref or CSS selector to scope the snapshot"},
                "depth": {"type": "integer", "description": "Optional max tree depth"},
                "boxes": {"type": "boolean", "description": "Include element bounding boxes"},
                "offset": {"type": "integer", "description": "Character offset for paging large snapshots (default 0)"},
                "max_chars": {"type": "integer", "description": "Maximum snapshot characters to return (default 9000, max 40000)"},
            },
        },
        tip="Use before clicking/typing so targets come from fresh refs. Page with offset on huge snapshots instead of repeating identical calls.",
    ),
    _tool(
        "browser_read_content",
        "Extract the current page title, URL, and visible text in compact form.",
        {
            "type": "object",
            "properties": {
                "offset": {"type": "integer", "description": "Character offset into page text (default 0)"},
                "max_length": {"type": "integer", "description": "Maximum characters of page text to return (default 8000, max 40000)"},
            },
        },
        tip="Preferred first read for articles, search results, tables, and lists. Use offset to page through long pages.",
    ),
    _tool(
        "browser_find",
        "Search the page accessibility snapshot for text or regex and return matching nodes with refs.",
        {
            "type": "object",
            "properties": {
                "text": {"type": "string", "description": "Case-insensitive text to find"},
                "regex": {"type": "string", "description": "Regex to find (wrap in /slashes/ with flags if needed)"},
                "max_results": {"type": "integer", "description": "Maximum matching items to return"},
            },
        },
        tip="Cheaper than a full snapshot when locating a button, link, or element ref.",
    ),
    _tool(
        "browser_click",
        "Click an interactive element by its snapshot ref or unique CSS selector.",
        {
            "type": "object",
            "properties": {
                "target": {"type": "string", "description": "Element ref from the latest browser_snapshot (e.g. e12) or unique CSS selector"},
                "element": {"type": "string", "description": "Optional human-readable element description"},
                "double_click": {"type": "boolean", "description": "Double-click instead of single-click"},
            },
            "required": ["target"],
        },
        risk="MEDIUM",
        tip="Use fresh refs from the latest snapshot; re-snapshot after navigation or major DOM changes.",
    ),
    _tool(
        "browser_type",
        "Type or fill text into an editable form field or contenteditable element.",
        {
            "type": "object",
            "properties": {
                "target": {"type": "string", "description": "Element ref from snapshot or unique CSS selector"},
                "text": {"type": "string", "description": "Text to enter"},
                "element": {"type": "string", "description": "Optional human-readable element description"},
                "submit": {"type": "boolean", "description": "Press Enter after typing"},
                "slowly": {"type": "boolean", "description": "Type character-by-character to trigger key handlers"},
            },
            "required": ["target", "text"],
        },
        risk="MEDIUM",
        tip="Use submit=true for search fields; verify the result with browser_read_content or browser_snapshot.",
    ),
    _tool(
        "browser_fill_form",
        "Fill multiple form fields in one action (textboxes, checkboxes, radios, comboboxes, sliders).",
        {
            "type": "object",
            "properties": {
                "fields": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "target": {"type": "string", "description": "Element ref or unique CSS selector"},
                            "name": {"type": "string", "description": "Human-readable field name"},
                            "type": {"type": "string", "enum": ["textbox", "checkbox", "radio", "combobox", "slider"]},
                            "value": {"type": "string", "description": "Value to fill; checkbox expects true/false"},
                            "element": {"type": "string", "description": "Optional element description"},
                        },
                        "required": ["target", "name", "type", "value"],
                    },
                }
            },
            "required": ["fields"],
        },
        risk="MEDIUM",
        tip="Prefer one browser_fill_form call over many browser_type calls for multi-field forms.",
    ),
    _tool(
        "browser_select_option",
        "Select one or more options in a dropdown/select element.",
        {
            "type": "object",
            "properties": {
                "target": {"type": "string", "description": "Element ref from snapshot or unique CSS selector"},
                "values": {"type": "array", "items": {"type": "string"}, "description": "Option value(s) or labels to select"},
                "element": {"type": "string", "description": "Optional human-readable element description"},
            },
            "required": ["target", "values"],
        },
        risk="MEDIUM",
        tip="Use after a snapshot identifies a combobox or select element.",
    ),
    _tool(
        "browser_press_key",
        "Press a keyboard key such as Enter, Escape, Tab, ArrowDown, or PageDown.",
        {
            "type": "object",
            "properties": {"key": {"type": "string", "description": "Key name or character (e.g. Enter, Escape, ArrowDown)"}},
            "required": ["key"],
        },
        risk="MEDIUM",
        tip="Useful for closing dialogs, submitting forms, and lazy-loading more content.",
    ),
    _tool(
        "browser_hover",
        "Hover over an element to reveal menus, tooltips, or hover-only controls.",
        {
            "type": "object",
            "properties": {
                "target": {"type": "string", "description": "Element ref from snapshot or unique CSS selector"},
                "element": {"type": "string", "description": "Optional human-readable element description"},
            },
            "required": ["target"],
        },
        risk="MEDIUM",
        tip="Use when a menu or action only appears on hover; follow with a fresh snapshot.",
    ),
    _tool(
        "browser_scroll",
        "Scroll the page viewport up, down, to the top, or to the bottom.",
        {
            "type": "object",
            "properties": {
                "direction": {"type": "string", "enum": ["down", "up", "top", "bottom"], "description": "Scroll direction (default down)"},
                "amount": {"type": "integer", "description": "Pixels to scroll for up/down (default 600)"},
            },
        },
        tip="Use to reveal lazy-loaded content, then read with browser_read_content or a fresh snapshot.",
    ),
    _tool(
        "browser_wait_for",
        "Wait for specific text to appear or disappear, or pause for a number of seconds.",
        {
            "type": "object",
            "properties": {
                "time": {"type": "number", "description": "Seconds to wait (max 30)"},
                "text": {"type": "string", "description": "Text that must appear"},
                "text_gone": {"type": "string", "description": "Text that must disappear"},
            },
        },
        tip="Prefer waiting for exact text over fixed sleeps; max wait time is 30 seconds.",
    ),
    _tool(
        "browser_take_screenshot",
        "Capture a PNG/JPEG/WebP screenshot of the viewport or full page and return it visually.",
        {
            "type": "object",
            "properties": {
                "full_page": {"type": "boolean", "description": "Capture the full scrollable page"},
                "filename": {"type": "string", "description": "Optional filename under the browser artifacts directory"},
                "target": {"type": "string", "description": "Optional element ref to screenshot a single element"},
                "element": {"type": "string", "description": "Optional element description"},
            },
        },
        tip="Use for visual checks or when the accessibility tree is insufficient; screenshots return as image attachments.",
    ),
    _tool(
        "browser_evaluate",
        "Run a JavaScript expression in the page to extract structured data or inspect DOM state.",
        {
            "type": "object",
            "properties": {
                "function": {"type": "string", "description": "JavaScript function string, e.g. () => document.title"},
                "target": {"type": "string", "description": "Optional element ref or selector for (element) => ..."},
                "element": {"type": "string", "description": "Optional element description"},
                "format": {"type": "string", "enum": ["json", "string", "default"], "description": "Result format"},
            },
            "required": ["function"],
        },
        risk="MEDIUM",
        tip="Use read-only expressions for structured extraction (e.g. return arrays of visible links/rows). Do not mutate page state unless the task requires it.",
    ),
    _tool(
        "browser_handle_dialog",
        "Accept or dismiss a JavaScript alert, confirm, or prompt dialog.",
        {
            "type": "object",
            "properties": {
                "accept": {"type": "boolean", "description": "True to accept, false to dismiss"},
                "prompt_text": {"type": "string", "description": "Text to enter for a prompt dialog"},
            },
            "required": ["accept"],
        },
        risk="MEDIUM",
        tip="Use when the page shows a blocking browser dialog; accept only if the task requires confirming it.",
    ),
    _tool(
        "browser_file_upload",
        "Attach one or more local files to a file input on the page.",
        {
            "type": "object",
            "properties": {
                "paths": {"type": "array", "items": {"type": "string"}, "description": "Absolute local file paths to upload"}
            },
            "required": ["paths"],
        },
        risk="MEDIUM",
        tip="Use after a snapshot identifies a file input; verify the uploaded filename in the page.",
    ),
    _tool(
        "browser_tabs",
        "List, create, select, or close browser tabs.",
        {
            "type": "object",
            "properties": {
                "action": {"type": "string", "enum": ["list", "new", "close", "select"], "description": "Tab operation"},
                "index": {"type": "number", "description": "Tab index for select/close"},
                "url": {"type": "string", "description": "URL for a new tab"},
            },
            "required": ["action"],
        },
        tip="Use tabs to preserve a page while opening a search or second source; avoid closing tabs the user may still need.",
    ),
    _tool(
        "browser_console_messages",
        "Inspect browser console messages (errors/warnings) for the current page.",
        {
            "type": "object",
            "properties": {
                "level": {"type": "string", "enum": ["error", "warning", "info", "debug"], "description": "Minimum console level (default error)"},
                "all": {"type": "boolean", "description": "Include messages from before the last navigation"},
            },
        },
        tip="Use to diagnose page failures or client-side errors, not for normal content extraction.",
    ),
    _tool(
        "browser_navigate_back",
        "Navigate back to the previous page in browser history.",
        {"type": "object", "properties": {}},
        tip="Use to return to a previous page without losing the session.",
    ),
    _tool(
        "browser_close",
        "Close the current browser page and all controlled tabs.",
        {"type": "object", "properties": {}},
        risk="MEDIUM",
        tip="Only call when the user explicitly asks to close the browser; normally leave tabs open when a task finishes.",
    ),
]
