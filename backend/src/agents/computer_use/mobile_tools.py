"""Tool definitions for phone control through the mobile-mcp MCP server."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from src.agents.contracts import ToolDefinition

_DEVICE_SCHEMA: Dict[str, Any] = {
    "type": "string",
    "description": "Device identifier from mobile__mobile_list_available_devices.",
}


def _device_params(
    extra: Optional[Dict[str, Any]] = None,
    required: Optional[List[str]] = None,
) -> Dict[str, Any]:
    properties: Dict[str, Any] = {"device": dict(_DEVICE_SCHEMA)}
    if extra:
        properties.update(extra)
    return {
        "type": "object",
        "properties": properties,
        "required": required or ["device"],
    }


def _mobile_tool(
    name: str,
    description: str,
    parameters: Dict[str, Any],
    risk: str,
    usage_tip: str,
) -> ToolDefinition:
    return ToolDefinition(
        name=f"mobile__{name}",
        category="computer_use",
        description=description,
        risk=risk,
        execution_domain="mcp_bridge",
        required_capability="mcp:mobile",
        prompt_usage_tip=usage_tip,
        parameters=parameters,
    )


MOBILE_READ_TOOLS: List[ToolDefinition] = [
    _mobile_tool(
        "mobile_list_available_devices",
        "List all connected Android and iOS devices, simulators, and emulators available to control.",
        {"type": "object", "properties": {}},
        "LOW",
        "Call once first to get a device identifier; if empty, ask the user to connect a device or start an emulator/simulator.",
    ),
    _mobile_tool(
        "mobile_get_foreground_app",
        "Get the app currently in the foreground on the device, including focused activity or view controller when available.",
        _device_params(),
        "LOW",
        "Use to confirm which app/screen you are on before acting or after launching an app.",
    ),
    _mobile_tool(
        "mobile_list_apps",
        "List all installed apps on the device with their names and package IDs.",
        _device_params(),
        "LOW",
        "Use to find the exact packageName/bundle ID accepted by mobile__mobile_launch_app.",
    ),
    _mobile_tool(
        "mobile_get_screen_size",
        "Get the screen size of the mobile device in pixels.",
        _device_params(),
        "LOW",
        "Use to interpret screenshot coordinates and pick swipe/click positions.",
    ),
    _mobile_tool(
        "mobile_get_orientation",
        "Get the current screen orientation of the mobile device.",
        _device_params(),
        "LOW",
        "Use when layout or coordinates look rotated before interacting.",
    ),
    _mobile_tool(
        "mobile_list_elements_on_screen",
        "List on-screen UI elements with their refs, coordinates, and labels/accessibility text.",
        _device_params(
            {
                "format": {
                    "type": "string",
                    "enum": ["text", "json", "raw"],
                    "description": "Output format: compact text (default), JSON array, or raw platform hierarchy.",
                },
            },
        ),
        "LOW",
        "Primary observation tool. Prefer text output; act on fresh @eN refs because they expire when the screen changes.",
    ),
    _mobile_tool(
        "mobile_take_screenshot",
        "Take a screenshot of the mobile device and return it as an image attachment.",
        _device_params(
            {
                "maxSize": {
                    "type": "integer",
                    "description": "Maximum width/height in pixels while keeping aspect ratio.",
                },
                "scale": {
                    "type": "number",
                    "description": "Scale factor between 0 and 1; ignored when maxSize is set.",
                },
                "clip": {
                    "type": "object",
                    "description": "Optional screen region to capture: {x, y, width, height} in tap coordinates.",
                    "properties": {
                        "x": {"type": "number", "description": "Left edge of the region."},
                        "y": {"type": "number", "description": "Top edge of the region."},
                        "width": {"type": "number", "description": "Width of the region."},
                        "height": {"type": "number", "description": "Height of the region."},
                    },
                    "required": ["x", "y", "width", "height"],
                },
            },
        ),
        "LOW",
        "Use when accessibility elements are empty, for canvas/game UI, or to visually verify state; follow any coordinate mapping text in the result.",
    ),
    _mobile_tool(
        "mobile_save_screenshot",
        "Save a screenshot of the mobile device to a file.",
        _device_params(
            {
                "saveTo": {
                    "type": "string",
                    "description": "Path ending in .png, .jpg, or .jpeg; use a unique writable artifact or temp path.",
                },
                "maxSize": {
                    "type": "integer",
                    "description": "Maximum width/height in pixels while keeping aspect ratio.",
                },
                "scale": {
                    "type": "number",
                    "description": "Scale factor between 0 and 1; ignored when maxSize is set.",
                },
            },
            required=["device", "saveTo"],
        ),
        "LOW",
        "Use when you need a persistent screenshot file; read it with media_read if later inspection is required.",
    ),
    _mobile_tool(
        "mobile_get_device_logs",
        "Collect live device logs (logcat on Android, unified log on iOS) after the call starts.",
        _device_params(
            {
                "limit": {
                    "type": "integer",
                    "description": "Stop after this many log entries.",
                },
                "filter": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Filters like 'tag=ActivityManager' or 'level=Error', combined with AND.",
                },
                "saveTo": {
                    "type": "string",
                    "description": "Optional path ending in .log, .txt, or .jsonl to write logs to a file.",
                },
            },
        ),
        "LOW",
        "Use with a small limit or filter when debugging a crash or misbehaving app.",
    ),
    _mobile_tool(
        "mobile_list_crashes",
        "List crash reports available on the mobile device.",
        _device_params(),
        "LOW",
        "Use when the user asks about app crashes; then fetch a report with mobile__mobile_get_crash.",
    ),
    _mobile_tool(
        "mobile_get_crash",
        "Get the full content of a crash report by its ID.",
        _device_params(
            {"id": {"type": "string", "description": "Crash report ID from mobile__mobile_list_crashes."}},
            required=["device", "id"],
        ),
        "LOW",
        "Use after mobile__mobile_list_crashes to read the specific crash details.",
    ),
]

MOBILE_ACTION_TOOLS: List[ToolDefinition] = [
    _mobile_tool(
        "mobile_launch_app",
        "Launch an app on the device by package name or bundle ID.",
        _device_params(
            {
                "packageName": {
                    "type": "string",
                    "description": "Android package name or iOS bundle ID from mobile__mobile_list_apps.",
                },
                "locale": {
                    "type": "string",
                    "description": "Optional comma-separated BCP 47 locale tags, e.g. fr-FR,en-GB.",
                },
                "arguments": {
                    "type": "array",
                    "items": {"type": "string"},
                    "description": "Optional launch arguments; on Android use key=value extra strings.",
                },
                "environment": {
                    "type": "object",
                    "description": "iOS only. Environment variables for the app process as a string map.",
                },
            },
            required=["device", "packageName"],
        ),
        "MEDIUM",
        "Use to open the target app before interacting; verify with mobile__mobile_get_foreground_app.",
    ),
    _mobile_tool(
        "mobile_click_on_screen_at_coordinates",
        "Tap the screen at x,y pixel coordinates or on an element ref from mobile__mobile_list_elements_on_screen.",
        _device_params(
            {
                "x": {"type": "number", "description": "Tap x coordinate in pixels; required unless ref is given."},
                "y": {"type": "number", "description": "Tap y coordinate in pixels; required unless ref is given."},
                "ref": {
                    "type": "string",
                    "description": "Element ref from mobile__mobile_list_elements_on_screen, e.g. @e5; takes precedence over x,y.",
                },
            },
        ),
        "MEDIUM",
        "Prefer a fresh ref when available; use x,y only for custom-drawn UI or screenshot coordinates, then re-observe.",
    ),
    _mobile_tool(
        "mobile_double_tap_on_screen",
        "Double-tap the screen at x,y coordinates or on an element ref.",
        _device_params(
            {
                "x": {"type": "number", "description": "Double-tap x coordinate in pixels."},
                "y": {"type": "number", "description": "Double-tap y coordinate in pixels."},
                "ref": {
                    "type": "string",
                    "description": "Element ref from mobile__mobile_list_elements_on_screen, e.g. @e5; takes precedence over x,y.",
                },
            },
        ),
        "MEDIUM",
        "Use for zoom or double-tap actions; verify the resulting screen state afterward.",
    ),
    _mobile_tool(
        "mobile_drag_on_screen",
        "Drag one finger from one point to another using coordinates or element refs.",
        _device_params(
            {
                "x1": {"type": "number", "description": "Start x coordinate in pixels."},
                "y1": {"type": "number", "description": "Start y coordinate in pixels."},
                "x2": {"type": "number", "description": "End x coordinate in pixels."},
                "y2": {"type": "number", "description": "End y coordinate in pixels."},
                "fromRef": {"type": "string", "description": "Element ref to start from; takes precedence over x1,y1."},
                "toRef": {"type": "string", "description": "Element ref to end at; takes precedence over x2,y2."},
                "hold": {
                    "type": "number",
                    "description": "Milliseconds to hold before moving (0-10000), e.g. 500 to pick up an item.",
                },
            },
        ),
        "MEDIUM",
        "Use for sliders, reorder lists, or drag-and-drop; re-observe after the drag.",
    ),
    _mobile_tool(
        "mobile_long_press_on_screen_at_coordinates",
        "Long press the screen at x,y coordinates or on an element ref.",
        _device_params(
            {
                "x": {"type": "number", "description": "Long-press x coordinate in pixels."},
                "y": {"type": "number", "description": "Long-press y coordinate in pixels."},
                "ref": {
                    "type": "string",
                    "description": "Element ref from mobile__mobile_list_elements_on_screen, e.g. @e5; takes precedence over x,y.",
                },
                "duration": {
                    "type": "number",
                    "description": "Long-press duration in milliseconds (default 500).",
                },
            },
        ),
        "MEDIUM",
        "Use for context menus or press-and-hold controls; verify the menu or state appeared.",
    ),
    _mobile_tool(
        "mobile_swipe_on_screen",
        "Swipe the screen up, down, left, or right.",
        _device_params(
            {
                "direction": {
                    "type": "string",
                    "enum": ["up", "down", "left", "right"],
                    "description": "Swipe direction.",
                },
                "x": {"type": "number", "description": "Optional start x coordinate; pair with y."},
                "y": {"type": "number", "description": "Optional start y coordinate; pair with x."},
                "distance": {"type": "number", "description": "Optional swipe distance in pixels."},
            },
            required=["device", "direction"],
        ),
        "MEDIUM",
        "Use to scroll lists or switch pages; re-list elements after the swipe because refs expire.",
    ),
    _mobile_tool(
        "mobile_type_keys",
        "Type text into the focused element, optionally submitting it.",
        _device_params(
            {
                "text": {"type": "string", "description": "Text to type."},
                "submit": {"type": "boolean", "description": "Press Enter/submit after typing."},
            },
            required=["device", "text"],
        ),
        "MEDIUM",
        "Tap the field first so it has focus; use mobile__mobile_fill_text to replace existing text.",
    ),
    _mobile_tool(
        "mobile_fill_text",
        "Replace the focused text field's text; pass an empty string to clear it.",
        _device_params(
            {"text": {"type": "string", "description": "New text for the focused field; empty string clears it."}},
            required=["device", "text"],
        ),
        "MEDIUM",
        "Tap the field first, then fill text; verify the field content via a new element listing.",
    ),
    _mobile_tool(
        "mobile_press_button",
        "Press a hardware or navigation button such as HOME, BACK, ENTER, BACKSPACE, APP_SWITCH, POWER, VOLUME_UP, or LOCK.",
        _device_params(
            {
                "button": {
                    "type": "string",
                    "description": "Button name in upper case, e.g. HOME, BACK, ENTER, BACKSPACE, APP_SWITCH, POWER.",
                },
            },
            required=["device", "button"],
        ),
        "MEDIUM",
        "Use for navigation and system keys; verify the resulting screen before continuing.",
    ),
    _mobile_tool(
        "mobile_open_url",
        "Open an http:// or https:// URL in the device browser.",
        _device_params(
            {"url": {"type": "string", "description": "URL starting with http:// or https://."}},
            required=["device", "url"],
        ),
        "MEDIUM",
        "Use to open a known web page in the mobile browser; confirm loaded content before interacting.",
    ),
    _mobile_tool(
        "mobile_set_orientation",
        "Change the device screen orientation to portrait or landscape.",
        _device_params(
            {
                "orientation": {
                    "type": "string",
                    "enum": ["portrait", "landscape"],
                    "description": "Desired orientation.",
                },
            },
            required=["device", "orientation"],
        ),
        "MEDIUM",
        "Use when the app needs a specific orientation; re-observe coordinates afterward.",
    ),
    _mobile_tool(
        "mobile_fold_device",
        "Fold or unfold a foldable device by posture or hinge angle.",
        _device_params(
            {
                "posture": {
                    "type": "string",
                    "enum": ["folded", "half-open", "open"],
                    "description": "Desired hinge posture; provide posture or angle, not both.",
                },
                "angle": {
                    "type": "number",
                    "description": "Desired hinge angle from 0 (folded) to 180 (open); provide posture or angle, not both.",
                },
            },
        ),
        "MEDIUM",
        "Use only on foldable devices when the task explicitly needs a fold posture.",
    ),
    _mobile_tool(
        "mobile_set_location",
        "Override the GPS location reported by the device, or omit latitude/longitude to clear the override.",
        _device_params(
            {
                "latitude": {"type": "number", "description": "Latitude between -90 and 90."},
                "longitude": {"type": "number", "description": "Longitude between -180 and 180."},
            },
        ),
        "MEDIUM",
        "Use only when the user asks to simulate a location; omit both values to restore the real location.",
    ),
    _mobile_tool(
        "mobile_clipboard",
        "Read the device clipboard when text is omitted, or replace it when text is provided.",
        _device_params(
            {"text": {"type": "string", "description": "Text to place on the clipboard; omit to read it."}},
        ),
        "MEDIUM",
        "Use to copy or paste text on the device; writing overwrites the user's phone clipboard.",
    ),
]

MOBILE_WIRELESS_TOOLS: List[ToolDefinition] = [
    ToolDefinition(
        name="mobile_wireless_status",
        category="mobile",
        description=(
            "Show connected Android ADB devices and discovered wireless-debugging mDNS "
            "pairing/connect endpoints (useful before pairing a phone or tablet)."
        ),
        risk="LOW",
        execution_domain="go_native",
        required_capability="mobile:adb",
        prompt_usage_tip=(
            "Call when a phone/tablet is missing from mobile__mobile_list_available_devices to see "
            "whether Wireless debugging is discoverable before asking the user for a 6-digit pairing code."
        ),
        parameters={"type": "object", "properties": {}},
    ),
    ToolDefinition(
        name="mobile_connect_wireless",
        category="mobile",
        description=(
            "Discover and connect to an already-paired Android wireless-debugging device via mDNS "
            "(or an explicit host:port), then verify it is online for mobile-mcp."
        ),
        risk="MEDIUM",
        execution_domain="go_native",
        required_capability="mobile:adb",
        prompt_usage_tip=(
            "Try this first for an already-paired device; if it reports PAIRING_REQUIRED, ask only for "
            "the 6-digit code from Wireless debugging > Pair device with pairing code and call mobile_pair_wireless."
        ),
        parameters={
            "type": "object",
            "properties": {
                "address": {
                    "type": "string",
                    "description": "Optional ADB connect endpoint host:port. Omit to auto-discover the device's _adb-tls-connect._tcp mDNS service.",
                },
            },
        },
    ),
    ToolDefinition(
        name="mobile_pair_wireless",
        category="mobile",
        description=(
            "Pair with an Android device using its 6-digit Wireless debugging code. Auto-discovers "
            "the mDNS pairing and connect endpoints, runs adb pair, connects the device, and verifies "
            "it is online for mobile-mcp."
        ),
        risk="MEDIUM",
        execution_domain="go_native",
        required_capability="mobile:adb",
        prompt_usage_tip=(
            "Ask the user only for the 6-digit code from Wireless debugging > Pair device with pairing "
            "code, then call this tool directly; do not ask for IP/port unless mDNS discovery fails. "
            "After success use mobile__mobile_* tools."
        ),
        parameters={
            "type": "object",
            "properties": {
                "code": {
                    "type": "string",
                    "description": "6-digit pairing code shown on the Android device under Wireless debugging > Pair device with pairing code.",
                },
                "address": {
                    "type": "string",
                    "description": "Optional pairing endpoint host:port if mDNS auto-discovery cannot find it.",
                },
                "connect_address": {
                    "type": "string",
                    "description": "Optional connect endpoint host:port if mDNS auto-discovery cannot find it after pairing.",
                },
            },
            "required": ["code"],
        },
    ),
]

MOBILE_TOOLS: List[ToolDefinition] = MOBILE_READ_TOOLS + MOBILE_ACTION_TOOLS + MOBILE_WIRELESS_TOOLS
