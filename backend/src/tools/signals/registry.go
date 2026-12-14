package signaltools

import "assistant/src/tools"

// GetAllSignalTools constructs all signal-driven task assignment tools bound to svc.
func GetAllSignalTools(svc SignalService) []tools.Tool {
	return []tools.Tool{
		NewSignalTaskCreateTool(svc),
		NewSignalTaskListTool(svc),
		NewSignalTaskUpdateTool(svc),
		NewSignalTaskDeleteTool(svc),
		NewSignalEmitTool(svc),
	}
}
