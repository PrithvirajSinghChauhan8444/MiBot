package hyprland

import (
	"context"
	"encoding/json"
	"fmt"

	"assistant/src/tools"
)

// newHyprInputTools returns local Wayland pointer/keyboard fallback tools sharing one uinput device.
func newHyprInputTools() []tools.Tool {
	injector := newInputInjector()
	return []tools.Tool{
		&HyprPointerMoveTool{injector: injector},
		&HyprPointerClickTool{injector: injector},
		&HyprPointerScrollTool{injector: injector},
		&HyprKeyboardTypeTool{injector: injector},
		&HyprKeyboardKeyTool{injector: injector},
	}
}

func inputToolError(format string, args ...any) *tools.ToolResult {
	return &tools.ToolResult{
		IsError:  true,
		ExitCode: 1,
		Stderr:   fmt.Sprintf(format, args...),
	}
}

// --- HyprPointerMoveTool ---

type HyprPointerMoveArgs struct {
	X *int `json:"x"`
	Y *int `json:"y"`
}

// HyprPointerMoveTool moves the real pointer to absolute global coordinates through uinput.
type HyprPointerMoveTool struct {
	injector *inputInjector
}

func (t *HyprPointerMoveTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "hypr_pointer_move",
		Category:           "hyprland",
		Description:        "Moves the real Wayland desktop pointer to absolute global desktop coordinates (x, y) using a virtual uinput device; works on Hyprland Wayland when agent-desktop coordinate input is headed-only.",
		ParameterSchema:    `{"type":"object","properties":{"x":{"type":"integer","description":"Absolute global desktop X coordinate (pixels from screenshot/display bounds)."},"y":{"type":"integer","description":"Absolute global desktop Y coordinate (pixels from screenshot/display bounds)."}},"required":["x","y"]}`,
		PromptUsageTip:     "Use as the local Wayland fallback when coordinate pointer movement is refused; derive x,y from desktop_screenshot or Hyprland window bounds, then click or type.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "hyprland:input",
	}
}

func (t *HyprPointerMoveTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args HyprPointerMoveArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return inputToolError("invalid arguments: %v", err), nil
	}
	if args.X == nil || args.Y == nil {
		return inputToolError("missing required fields: x and y"), nil
	}
	if err := t.injector.moveAbsolute(ctx, *args.X, *args.Y); err != nil {
		return inputToolError("%v", err), nil
	}
	payload, _ := json.Marshal(map[string]any{"ok": true, "action": "pointer_move", "x": *args.X, "y": *args.Y})
	return &tools.ToolResult{Stdout: string(payload)}, nil
}

// --- HyprPointerClickTool ---

type HyprPointerClickArgs struct {
	X      *int   `json:"x"`
	Y      *int   `json:"y"`
	Button string `json:"button"`
	Count  int    `json:"count"`
}

// HyprPointerClickTool performs a real mouse click (optionally moving to x,y first).
type HyprPointerClickTool struct {
	injector *inputInjector
}

func (t *HyprPointerClickTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "hypr_pointer_click",
		Category:           "hyprland",
		Description:        "Clicks the real mouse button at the current pointer or at absolute global desktop coordinates (x, y) via uinput; supports left/right/middle buttons and multi-click counts for Hyprland Wayland fallback.",
		ParameterSchema:    `{"type":"object","properties":{"x":{"type":"integer","description":"Optional absolute global X coordinate to move to before clicking (must pair with y)."},"y":{"type":"integer","description":"Optional absolute global Y coordinate to move to before clicking (must pair with x)."},"button":{"type":"string","enum":["left","right","middle"],"description":"Mouse button (default left).","default":"left"},"count":{"type":"integer","description":"Click count (default 1, max 5).","default":1}}}`,
		PromptUsageTip:     "Use for custom widgets/canvas clicks after taking a screenshot; provide x,y from the screenshot coordinates, then verify with a fresh screenshot or snapshot.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "hyprland:input",
	}
}

func (t *HyprPointerClickTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args HyprPointerClickArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return inputToolError("invalid arguments: %v", err), nil
	}
	if (args.X == nil) != (args.Y == nil) {
		return inputToolError("x and y must both be provided or both omitted"), nil
	}
	count := args.Count
	if count == 0 {
		count = 1
	}
	if count < 1 || count > 5 {
		return inputToolError("count must be between 1 and 5"), nil
	}
	button := args.Button
	if button == "" {
		button = "left"
	}
	if args.X != nil && args.Y != nil {
		if err := t.injector.moveAbsolute(ctx, *args.X, *args.Y); err != nil {
			return inputToolError("%v", err), nil
		}
	}
	if err := t.injector.click(button, count); err != nil {
		return inputToolError("%v", err), nil
	}
	payload := map[string]any{"ok": true, "action": "pointer_click", "button": button, "count": count}
	if args.X != nil && args.Y != nil {
		payload["x"] = *args.X
		payload["y"] = *args.Y
	}
	encoded, _ := json.Marshal(payload)
	return &tools.ToolResult{Stdout: string(encoded)}, nil
}

// --- HyprPointerScrollTool ---

type HyprPointerScrollArgs struct {
	Direction string `json:"direction"`
	Amount    *int   `json:"amount"`
}

// HyprPointerScrollTool sends horizontal or vertical mouse wheel events at the current pointer.
type HyprPointerScrollTool struct {
	injector *inputInjector
}

func (t *HyprPointerScrollTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "hypr_pointer_scroll",
		Category:           "hyprland",
		Description:        "Scrolls the mouse wheel up/down/left/right at the current pointer position via uinput, for Hyprland Wayland controls that refuse synthetic scroll.",
		ParameterSchema:    `{"type":"object","properties":{"direction":{"type":"string","enum":["up","down","left","right"],"description":"Scroll direction."},"amount":{"type":"integer","description":"Number of wheel clicks (default 3, range 1-20).","default":3}},"required":["direction"]}`,
		PromptUsageTip:     "Move the pointer over the target scrollable area first, then scroll; verify content changed with a screenshot or snapshot.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "hyprland:input",
	}
}

func (t *HyprPointerScrollTool) Execute(ctx context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args HyprPointerScrollArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return inputToolError("invalid arguments: %v", err), nil
	}
	amount := 3
	if args.Amount != nil {
		amount = *args.Amount
	}
	if err := t.injector.scroll(args.Direction, amount); err != nil {
		return inputToolError("%v", err), nil
	}
	payload, _ := json.Marshal(map[string]any{"ok": true, "action": "pointer_scroll", "direction": args.Direction, "amount": amount})
	return &tools.ToolResult{Stdout: string(payload)}, nil
}

// --- HyprKeyboardTypeTool ---

type HyprKeyboardTypeArgs struct {
	Text string `json:"text"`
}

// HyprKeyboardTypeTool types printable US-layout ASCII text through a virtual keyboard.
type HyprKeyboardTypeTool struct {
	injector *inputInjector
}

func (t *HyprKeyboardTypeTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "hypr_keyboard_type",
		Category:           "hyprland",
		Description:        "Types printable US-layout ASCII text (including newline and tab) into the focused window using a virtual uinput keyboard; local fallback when agent-desktop typing is refused on Hyprland Wayland.",
		ParameterSchema:    `{"type":"object","properties":{"text":{"type":"string","description":"ASCII text to type into the currently focused element (US keyboard layout)."}},"required":["text"]}`,
		PromptUsageTip:     "Focus and click the target input first, then type ASCII text; verify with desktop_get/snapshot. Do not type passwords or credentials.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "hyprland:input",
	}
}

func (t *HyprKeyboardTypeTool) Execute(_ context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args HyprKeyboardTypeArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return inputToolError("invalid arguments: %v", err), nil
	}
	if args.Text == "" {
		return inputToolError("missing required field: text"), nil
	}
	if err := t.injector.typeText(args.Text); err != nil {
		return inputToolError("%v", err), nil
	}
	payload, _ := json.Marshal(map[string]any{"ok": true, "action": "keyboard_type", "characters": len([]rune(args.Text))})
	return &tools.ToolResult{Stdout: string(payload)}, nil
}

// --- HyprKeyboardKeyTool ---

type HyprKeyboardKeyArgs struct {
	Combo string `json:"combo"`
}

// HyprKeyboardKeyTool presses named keys or modifier combos through a virtual keyboard.
type HyprKeyboardKeyTool struct {
	injector *inputInjector
}

func (t *HyprKeyboardKeyTool) Metadata() tools.ToolMetadata {
	return tools.ToolMetadata{
		Name:               "hypr_keyboard_key",
		Category:           "hyprland",
		Description:        "Presses a named key or modifier combo through a virtual uinput keyboard, e.g. Return, Escape, Tab, BackSpace, Up, F5, ctrl+l, alt+tab, shift+Tab, ctrl+shift+t.",
		ParameterSchema:    `{"type":"object","properties":{"combo":{"type":"string","description":"Key or combo separated by '+', e.g. 'Return', 'Escape', 'ctrl+l', 'alt+tab', 'shift+Tab'."}},"required":["combo"]}`,
		PromptUsageTip:     "Use for Enter/Escape/Tab and keyboard shortcuts when desktop_press is refused on Hyprland Wayland; focus the intended window first.",
		Risk:               tools.RiskMedium,
		RequiredCapability: "hyprland:input",
	}
}

func (t *HyprKeyboardKeyTool) Execute(_ context.Context, argsJSON string) (*tools.ToolResult, error) {
	var args HyprKeyboardKeyArgs
	if err := json.Unmarshal([]byte(argsJSON), &args); err != nil {
		return inputToolError("invalid arguments: %v", err), nil
	}
	if args.Combo == "" {
		return inputToolError("missing required field: combo"), nil
	}
	if err := t.injector.keyCombo(args.Combo); err != nil {
		return inputToolError("%v", err), nil
	}
	payload, _ := json.Marshal(map[string]any{"ok": true, "action": "keyboard_key", "combo": args.Combo})
	return &tools.ToolResult{Stdout: string(payload)}, nil
}
