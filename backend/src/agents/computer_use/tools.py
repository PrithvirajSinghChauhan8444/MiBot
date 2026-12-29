"""Tool definitions for ComputerUseAgent backed by agent-desktop and mobile-mcp."""

from typing import Any, Dict, List, Optional

from src.agents.computer_use.mobile_tools import MOBILE_TOOLS
from src.agents.contracts import ToolDefinition

_SURFACE_ENUM = [
    "window",
    "focused",
    "menu",
    "menubar",
    "sheet",
    "popover",
    "alert",
    "desktop",
    "taskbar",
    "system-tray",
    "quick-settings",
    "notification-center",
    "toolbar",
    "dock",
    "spotlight",
    "menu-bar-extras",
    "system-tray-overflow",
    "start-menu",
    "action-center",
]

_REF_DESCRIPTION = "Qualified element ref from desktop__desktop_snapshot (@<snapshot_id>:eN)."
_TIMEOUT_SCHEMA = {
    "type": "integer",
    "description": "Maximum wait in milliseconds (default 5000).",
    "default": 5000,
}


def _ref_params(
    extra: Optional[Dict[str, Any]] = None,
    required: Optional[List[str]] = None,
) -> Dict[str, Any]:
    properties: Dict[str, Any] = {
        "ref_id": {"type": "string", "description": _REF_DESCRIPTION},
        "timeout_ms": dict(_TIMEOUT_SCHEMA),
    }
    if extra:
        properties.update(extra)
    return {"type": "object", "properties": properties, "required": required or ["ref_id"]}


def _desktop_tool(
    name: str,
    description: str,
    parameters: Dict[str, Any],
    risk: str,
    usage_tip: str,
) -> ToolDefinition:
    return ToolDefinition(
        name=f"desktop__{name}",
        category="computer_use",
        description=description,
        risk=risk,
        execution_domain="mcp_bridge",
        required_capability="mcp:desktop",
        prompt_usage_tip=usage_tip,
        parameters=parameters,
    )


_DESKTOP_TOOLS: List[ToolDefinition] = [
    _desktop_tool(
        "desktop_status",
        "Show agent-desktop adapter health, platform/session routes, permissions, and state-root info.",
        {"type": "object", "properties": {}},
        "LOW",
        "Call when desktop capabilities or permissions are unclear; do not call it before every action.",
    ),
    _desktop_tool(
        "desktop_list_displays",
        "List connected displays with bounds and scale factor for multi-monitor screenshots.",
        {"type": "object", "properties": {}},
        "LOW",
        "Use before desktop_screenshot(screen=N) on multi-monitor setups.",
    ),
    _desktop_tool(
        "desktop_list_apps",
        "List running GUI applications and their accessibility bus status.",
        {
            "type": "object",
            "properties": {
                "app": {"type": "string", "description": "Filter to application by name (substring)."},
                "timeout_ms": {
                    "type": "integer",
                    "description": "Inventory deadline in milliseconds (default 5000).",
                },
            },
        },
        "LOW",
        "Use to discover the exact app name accepted by snapshot/launch and to spot apps missing from the accessibility bus.",
    ),
    _desktop_tool(
        "desktop_list_windows",
        "List visible windows with app name, title, window id, bounds, and focus state.",
        {
            "type": "object",
            "properties": {
                "app": {
                    "type": "string",
                    "description": "Filter by exact case-insensitive application name.",
                },
                "timeout_ms": {
                    "type": "integer",
                    "description": "Inventory deadline in milliseconds (default 5000).",
                },
            },
        },
        "LOW",
        "Use to get window_id values for scoped snapshots, focus, and window-relative mouse clicks.",
    ),
    _desktop_tool(
        "desktop_snapshot",
        "Capture the accessibility tree of an app or window as structured JSON with @ref element ids.",
        {
            "type": "object",
            "properties": {
                "app": {"type": "string", "description": "Filter to application by name."},
                "window_id": {
                    "type": "string",
                    "description": "Scope to a single window ID from desktop_list_windows.",
                },
                "interactive_only": {"type": "boolean", "description": "Include interactive elements only."},
                "compact": {
                    "type": "boolean",
                    "description": "Collapse single-child unnamed nodes to reduce tree depth.",
                },
                "include_bounds": {
                    "type": "boolean",
                    "description": "Include element bounds (x, y, width, height).",
                },
                "skeleton": {
                    "type": "boolean",
                    "description": "Shallow overview with children_count on truncated containers.",
                },
                "root": {
                    "type": "string",
                    "description": "Start traversal from this ref instead of the window root.",
                },
                "max_depth": {"type": "integer", "description": "Maximum tree depth (default 10).", "default": 10},
                "surface": {
                    "type": "string",
                    "enum": _SURFACE_ENUM,
                    "description": "Surface to snapshot (default window).",
                    "default": "window",
                },
                "force_electron_a11y": {
                    "type": "boolean",
                    "description": "Assume Chromium renderer accessibility is forced; skips activation guidance.",
                },
                "timeout_ms": {
                    "type": "integer",
                    "description": "Observation deadline in milliseconds (default 3000; raise for slow Chromium settles).",
                },
            },
        },
        "LOW",
        "Primary observation tool. Use app + interactive_only + compact for speed; refs expire when the UI changes.",
    ),
    _desktop_tool(
        "desktop_find",
        "Search elements by role, name, value, text, description, or state.",
        {
            "type": "object",
            "properties": {
                "app": {"type": "string", "description": "Filter to application by name."},
                "window_id": {"type": "string", "description": "Scope to a single window."},
                "role": {
                    "type": "string",
                    "description": "Accessibility role, e.g. button, textfield, checkbox.",
                },
                "name": {"type": "string", "description": "Accessible name or label."},
                "text": {
                    "type": "string",
                    "description": "Text in name, value, title, or description.",
                },
                "value": {"type": "string", "description": "Current value."},
                "description": {"type": "string", "description": "Accessible description."},
                "native_id": {"type": "string", "description": "Native automation id (AXIdentifier)."},
                "states": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Filter by state token; append =true or =false.",
                },
                "exact": {"type": "boolean", "description": "Require exact case-insensitive matches."},
                "root": {"type": "string", "description": "Search only inside this ref's subtree."},
                "surface": {
                    "type": "string",
                    "enum": _SURFACE_ENUM,
                    "description": "Surface to search (default window).",
                },
                "first": {"type": "boolean", "description": "Return first match only."},
                "last": {"type": "boolean", "description": "Return last match only."},
                "nth": {"type": "integer", "description": "Return Nth match (0-indexed)."},
                "limit": {"type": "integer", "description": "Return at most N matches (0 for all)."},
                "count": {"type": "boolean", "description": "Return match count only."},
                "timeout_ms": {"type": "integer", "description": "Traversal deadline in milliseconds (default 5000)."},
            },
        },
        "LOW",
        "Use for large or dense windows instead of dumping the whole tree, or to disambiguate duplicate elements.",
    ),
    _desktop_tool(
        "desktop_get",
        "Read one element property (text, value, title, bounds, role, states) to verify state.",
        {
            "type": "object",
            "properties": {
                "ref_id": {"type": "string", "description": _REF_DESCRIPTION},
                "property": {
                    "type": "string",
                    "description": "Property: text, value, title, bounds, role, states (default text).",
                    "default": "text",
                },
                "timeout_ms": {"type": "integer", "description": "Maximum ms for ref resolution and reads (default 5000)."},
            },
            "required": ["ref_id"],
        },
        "LOW",
        "Use after typing/setting a value to confirm the field actually changed before moving on.",
    ),
    _desktop_tool(
        "desktop_screenshot",
        "Capture a PNG screenshot of the screen or a window; saves to output_path when given.",
        {
            "type": "object",
            "properties": {
                "app": {"type": "string", "description": "Filter to application by name."},
                "window_id": {"type": "string", "description": "Scope to a single window."},
                "screen": {"type": "integer", "description": "Capture display by index (0 = primary)."},
                "output_path": {
                    "type": "string",
                    "description": "Save PNG here instead of returning base64. Use a unique writable artifact/temp path.",
                },
            },
        },
        "LOW",
        "Fallback when the accessibility tree is empty or for canvas/custom-drawn UI. Save to a unique temp/artifact path, then call media_read on that path.",
    ),
    _desktop_tool(
        "desktop_clipboard_get",
        "Read plain-text or typed clipboard contents (text, auto, image, file-urls).",
        {
            "type": "object",
            "properties": {
                "format": {
                    "type": "string",
                    "description": "Clipboard format: text (default), auto, image, file-urls.",
                },
                "out": {"type": "string", "description": "Optional path for image clipboard content."},
            },
        },
        "LOW",
        "Use to read copied text or verify a copy action without typing into another field.",
    ),
    _desktop_tool(
        "desktop_wait",
        "Wait for a duration, element, text, window, surface, menu, notification, or desktop event.",
        {
            "type": "object",
            "properties": {
                "ms": {"type": "integer", "description": "Milliseconds to pause."},
                "app": {"type": "string", "description": "Scope the wait to an application."},
                "window_id": {"type": "string", "description": "Scope the wait to a window."},
                "window": {
                    "type": "string",
                    "description": "Wait for a window title, or narrow an event wait to it.",
                },
                "text": {"type": "string", "description": "Block until text appears in the accessibility tree."},
                "element": {"type": "string", "description": "Block until this element ref appears."},
                "predicate": {
                    "type": "string",
                    "description": "Element predicate: exists, enabled, visible, actionable, or value.",
                },
                "value": {"type": "string", "description": "Expected value for predicate value."},
                "count": {"type": "integer", "description": "Expected match count for text waits."},
                "surface": {
                    "type": "string",
                    "description": "Wait for a surface: popover, sheet, alert, menu, or any.",
                },
                "menu": {"type": "boolean", "description": "Block until a menu surface is open."},
                "menu_closed": {"type": "boolean", "description": "Block until the menu surface is dismissed."},
                "notification": {"type": "boolean", "description": "Block until a new notification arrives."},
                "event": {
                    "type": "string",
                    "description": "Desktop lifecycle event: window-opened, window-closed, app-launched, app-terminated, focus-changed, surface-appeared, surface-dismissed.",
                },
                "action": {
                    "type": "string",
                    "description": "Action for actionable predicate: click, type, set-value, or clear.",
                },
                "timeout": {"type": "integer", "description": "Timeout in milliseconds (default 30000)."},
            },
        },
        "LOW",
        "Use instead of guessing or rapid re-snapshotting while a dialog, page, or menu settles.",
    ),
    _desktop_tool(
        "desktop_click",
        "Click an element via its accessibility press action using a snapshot ref.",
        _ref_params(),
        "MEDIUM",
        "Act on a fresh ref; verify with a new snapshot because clicks can open windows or change the tree.",
    ),
    _desktop_tool(
        "desktop_type",
        "Insert text into a text element identified by a snapshot ref.",
        _ref_params(
            {
                "text": {"type": "string", "description": "Text to type."},
                "interval_ms": {
                    "type": "integer",
                    "description": "Type one keystroke every N ms (1-2000) instead of inserting at once.",
                },
            },
            required=["ref_id", "text"],
        ),
        "MEDIUM",
        "Prefer set_value for plain fields; use type when an app requires key events or when interval_ms helps trigger autocomplete.",
    ),
    _desktop_tool(
        "desktop_set_value",
        "Set an element's value directly through its accessibility value/editable-text API.",
        _ref_params(
            {"value": {"type": "string", "description": "Value to set."}},
            required=["ref_id", "value"],
        ),
        "MEDIUM",
        "Preferred for text fields: fast and works headless. Read the field back after setting to verify.",
    ),
    _desktop_tool(
        "desktop_clear",
        "Clear a text field's value to an empty string.",
        _ref_params(),
        "MEDIUM",
        "Use before replacing existing text when set_value leaves old content behind.",
    ),
    _desktop_tool(
        "desktop_select",
        "Select an option in a list or dropdown element.",
        _ref_params(
            {"value": {"type": "string", "description": "Option to select."}},
            required=["ref_id", "value"],
        ),
        "MEDIUM",
        "Some Qt combos need pointer fallback; if refused, snapshot the open list and click the option.",
    ),
    _desktop_tool(
        "desktop_toggle",
        "Toggle a checkbox or switch element.",
        _ref_params(),
        "MEDIUM",
        "Verify the resulting checked state via snapshot or desktop_get states.",
    ),
    _desktop_tool(
        "desktop_scroll_to",
        "Scroll an element into the visible area using its snapshot ref.",
        _ref_params(),
        "MEDIUM",
        "Use to reveal off-screen elements when the accessibility tree includes them; then re-snapshot before clicking.",
    ),
    _desktop_tool(
        "desktop_scroll",
        "Scroll a scrollable element via its accessibility scroll action.",
        _ref_params(
            {
                "direction": {"type": "string", "description": "Direction: up, down, left, right."},
                "amount": {"type": "integer", "description": "Number of scroll units (default 3)."},
            }
        ),
        "MEDIUM",
        "Semantic scrolling fallback for virtualized lists, docs pages, and panes; re-snapshot after scrolling.",
    ),
    _desktop_tool(
        "desktop_press",
        "Send a keyboard shortcut or key combo (return, escape, ctrl+c, shift+tab, ...).",
        {
            "type": "object",
            "properties": {
                "combo": {
                    "type": "string",
                    "description": "Key combo, e.g. return, escape, ctrl+c, ctrl+l, shift+tab.",
                },
                "app": {"type": "string", "description": "Target application name."},
                "window_id": {"type": "string", "description": "Target the app owning this window id."},
            },
            "required": ["combo"],
        },
        "MEDIUM",
        "On Wayland, scope the app/window after focusing it; if refused as wayland_session, use semantic ref actions instead.",
    ),
    _desktop_tool(
        "desktop_mouse_click",
        "Click at window-relative coordinates (headless) or absolute coordinates (requires headed mode).",
        {
            "type": "object",
            "properties": {
                "window_id": {"type": "string", "description": "Window id from desktop_list_windows."},
                "window_xy": {
                    "type": "string",
                    "description": "Point relative to window top-left as 'x,y' (headless).",
                },
                "xy": {
                    "type": "string",
                    "description": "Absolute coordinates 'x,y' (requires --headed).",
                },
                "button": {"type": "string", "description": "left (default), right, or middle."},
                "count": {"type": "integer", "description": "Number of clicks (default 1)."},
                "modifiers": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Held modifiers: shift, meta, ctrl, alt, cmd.",
                },
            },
        },
        "MEDIUM",
        "Fallback for canvas/custom widgets or when semantic click is refused. Combine window_id + window_xy (window-relative), not absolute xy.",
    ),
    _desktop_tool(
        "desktop_focus_window",
        "Bring an app window to the front and confirm OS focus.",
        {
            "type": "object",
            "properties": {
                "app": {"type": "string", "description": "Application name."},
                "title": {"type": "string", "description": "Window title (partial match accepted)."},
                "window_id": {"type": "string", "description": "Window ID from desktop_list_windows."},
            },
        },
        "MEDIUM",
        "Try this first to raise a window; if it is refused or unsupported on Wayland, use hypr_focus_window.",
    ),
    _desktop_tool(
        "desktop_clipboard_set",
        "Write plain text to the system clipboard.",
        {
            "type": "object",
            "properties": {
                "text": {"type": "string", "description": "Text to write to the clipboard."},
            },
            "required": ["text"],
        },
        "MEDIUM",
        "Fallback only when typing is refused: copy text, focus the field, then desktop_press ctrl+v; this overwrites the user's clipboard.",
    ),
    _desktop_tool(
        "desktop_launch",
        "Launch a desktop application or command and return once its process is running.",
        {
            "type": "object",
            "properties": {
                "app": {
                    "type": "string",
                    "description": "Application name, desktop id, absolute path, or bare command.",
                },
                "args": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Arguments passed to the launched app (e.g. --force-renderer-accessibility).",
                },
                "env": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Environment entries as KEY=VALUE (e.g. GTK_MODULES=atk-bridge, QT_ACCESSIBILITY=1).",
                },
                "activate": {"type": "boolean", "description": "Bring the app forward and wait for a window."},
                "no_attach": {
                    "type": "boolean",
                    "description": "Require a fresh instance; fail if already running.",
                },
                "cwd": {"type": "string", "description": "Working directory for the launched process."},
                "timeout": {"type": "integer", "description": "Launch deadline in milliseconds (default 30000)."},
                "cdp": {
                    "type": "integer",
                    "description": "Expose DevTools protocol endpoint on this port (Chromium/Electron).",
                },
            },
            "required": ["app"],
        },
        "MEDIUM",
        "Use when the target app is not running or must be relaunched with accessibility flags (GTK_MODULES=atk-bridge, QT_ACCESSIBILITY=1, --force-renderer-accessibility).",
    ),
]

_HOST_TOOLS: List[ToolDefinition] = [
    ToolDefinition(
        name="media_read",
        category="filesystem",
        description="Read a local image/screenshot and attach it to the model for visual inspection.",
        risk="LOW",
        prompt_usage_tip="Use after desktop_screenshot(output_path=...) to actually see the screen pixels.",
        parameters={
            "type": "object",
            "properties": {
                "source": {
                    "type": "string",
                    "enum": ["auto", "file", "clipboard"],
                    "description": "auto reads path if given, else clipboard.",
                },
                "path": {"type": "string", "description": "Local media file path (supports ~ expansion)."},
            },
        },
        execution_domain="go_native",
        required_capability="fs_read",
    ),
    ToolDefinition(
        name="hypr_get_active_window",
        category="hyprland",
        description="Gets the currently active/focused Hyprland window (title, class, address, workspace, pid, bounds).",
        risk="LOW",
        prompt_usage_tip="Use on Hyprland when desktop focus or keyboard delivery is unclear.",
        parameters={"type": "object", "properties": {}},
        execution_domain="go_native",
        required_capability="hyprland",
    ),
    ToolDefinition(
        name="hypr_get_clients",
        category="hyprland",
        description="Lists open Hyprland client windows with optional workspace, class, or title filters.",
        risk="LOW",
        prompt_usage_tip="Use to map agent-desktop app names to Hyprland window classes or addresses.",
        parameters={
            "type": "object",
            "properties": {
                "workspace": {"type": "string", "description": "Optional workspace name or ID filter."},
                "class_name": {"type": "string", "description": "Optional case-insensitive window class filter."},
                "title": {"type": "string", "description": "Optional case-insensitive title substring filter."},
            },
        },
        execution_domain="go_native",
        required_capability="hyprland",
    ),
    ToolDefinition(
        name="hypr_focus_window",
        category="hyprland",
        description="Focuses a Hyprland window by title, class regex, or address.",
        risk="LOW",
        prompt_usage_tip="Fallback when desktop_focus_window refuses on Wayland: focus by class/title before scoped key presses.",
        parameters={
            "type": "object",
            "properties": {
                "window": {
                    "type": "string",
                    "description": "Window title, class regex, or address (e.g. 'firefox', 'address:0x...').",
                },
            },
            "required": ["window"],
        },
        execution_domain="go_native",
        required_capability="hyprland",
    ),
    ToolDefinition(
        name="hypr_pointer_move",
        category="hyprland",
        description="Moves the real Wayland desktop pointer to absolute global desktop coordinates (x, y) using a virtual uinput device; works on Hyprland Wayland when agent-desktop coordinate input is headed-only.",
        risk="MEDIUM",
        prompt_usage_tip="Use as the local Wayland fallback when coordinate pointer movement is refused; derive x,y from desktop_screenshot or Hyprland window bounds, then click or type.",
        parameters={
            "type": "object",
            "properties": {
                "x": {
                    "type": "integer",
                    "description": "Absolute global desktop X coordinate (pixels from screenshot/display bounds).",
                },
                "y": {
                    "type": "integer",
                    "description": "Absolute global desktop Y coordinate (pixels from screenshot/display bounds).",
                },
            },
            "required": ["x", "y"],
        },
        execution_domain="go_native",
        required_capability="hyprland",
    ),
    ToolDefinition(
        name="hypr_pointer_click",
        category="hyprland",
        description="Clicks the real mouse button at the current pointer or at absolute global desktop coordinates (x, y) via uinput; supports left/right/middle buttons and multi-click counts for Hyprland Wayland fallback.",
        risk="MEDIUM",
        prompt_usage_tip="Use for custom widgets/canvas clicks after taking a screenshot; provide x,y from the screenshot coordinates, then verify with a fresh screenshot or snapshot.",
        parameters={
            "type": "object",
            "properties": {
                "x": {
                    "type": "integer",
                    "description": "Optional absolute global X coordinate to move to before clicking (must pair with y).",
                },
                "y": {
                    "type": "integer",
                    "description": "Optional absolute global Y coordinate to move to before clicking (must pair with x).",
                },
                "button": {
                    "type": "string",
                    "enum": ["left", "right", "middle"],
                    "description": "Mouse button (default left).",
                    "default": "left",
                },
                "count": {
                    "type": "integer",
                    "description": "Click count (default 1, max 5).",
                    "default": 1,
                },
            },
        },
        execution_domain="go_native",
        required_capability="hyprland",
    ),
    ToolDefinition(
        name="hypr_pointer_scroll",
        category="hyprland",
        description="Scrolls the mouse wheel up/down/left/right at the current pointer position via uinput, for Hyprland Wayland controls that refuse synthetic scroll.",
        risk="MEDIUM",
        prompt_usage_tip="Move the pointer over the target scrollable area first, then scroll; verify content changed with a screenshot or snapshot.",
        parameters={
            "type": "object",
            "properties": {
                "direction": {
                    "type": "string",
                    "enum": ["up", "down", "left", "right"],
                    "description": "Scroll direction.",
                },
                "amount": {
                    "type": "integer",
                    "description": "Number of wheel clicks (default 3, range 1-20).",
                    "default": 3,
                },
            },
            "required": ["direction"],
        },
        execution_domain="go_native",
        required_capability="hyprland",
    ),
    ToolDefinition(
        name="hypr_keyboard_type",
        category="hyprland",
        description="Types printable US-layout ASCII text (including newline and tab) into the focused window using a virtual uinput keyboard; local fallback when agent-desktop typing is refused on Hyprland Wayland.",
        risk="MEDIUM",
        prompt_usage_tip="Focus and click the target input first, then type ASCII text; verify with desktop_get/snapshot. Do not type passwords or credentials.",
        parameters={
            "type": "object",
            "properties": {
                "text": {
                    "type": "string",
                    "description": "ASCII text to type into the currently focused element (US keyboard layout).",
                },
            },
            "required": ["text"],
        },
        execution_domain="go_native",
        required_capability="hyprland",
    ),
    ToolDefinition(
        name="hypr_keyboard_key",
        category="hyprland",
        description="Presses a named key or modifier combo through a virtual uinput keyboard, e.g. Return, Escape, Tab, BackSpace, Up, F5, ctrl+l, alt+tab, shift+Tab, ctrl+shift+t.",
        risk="MEDIUM",
        prompt_usage_tip="Use for Enter/Escape/Tab and keyboard shortcuts when desktop_press is refused on Hyprland Wayland; focus the intended window first.",
        parameters={
            "type": "object",
            "properties": {
                "combo": {
                    "type": "string",
                    "description": "Key or combo separated by '+', e.g. 'Return', 'Escape', 'ctrl+l', 'alt+tab', 'shift+Tab'.",
                },
            },
            "required": ["combo"],
        },
        execution_domain="go_native",
        required_capability="hyprland",
    ),
]

COMPUTER_USE_TOOLS: List[ToolDefinition] = _DESKTOP_TOOLS + MOBILE_TOOLS + _HOST_TOOLS
