package hyprland

import "assistant/src/tools"

// GetAllHyprlandTools returns all canonical Hyprland window manager and Wayland input fallback tools.
func GetAllHyprlandTools() []tools.Tool {
	windowTools := []tools.Tool{
		NewHyprGetActiveWindowTool(),
		NewHyprGetWorkspacesTool(),
		NewHyprGetClientsTool(),
		NewHyprGetMonitorsTool(),
		NewHyprDispatchTool(),
		NewHyprSwitchWorkspaceTool(),
		NewHyprMoveWindowTool(),
		NewHyprFocusWindowTool(),
		NewHyprWindowActionTool(),
		NewHyprCloseWindowTool(),
		NewHyprNotifyTool(),
		NewHyprKeywordTool(),
	}
	return append(windowTools, GetHyprlandInputTools()...)
}

// GetHyprlandInputTools returns local uinput pointer/keyboard fallback tools for Wayland.
func GetHyprlandInputTools() []tools.Tool {
	return newHyprInputTools()
}
