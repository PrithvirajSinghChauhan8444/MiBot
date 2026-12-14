package logtools

import "assistant/src/tools"

// GetAllLogTools constructs all self-diagnostic log inspection tools.
func GetAllLogTools(logsDir string, obs LogObserverService) []tools.Tool {
	return []tools.Tool{
		NewLogsListSessionsTool(logsDir, obs),
		NewLogsReadSessionTool(logsDir, obs),
		NewLogsReadTurnTool(obs),
		NewLogsDiagnoseFailuresTool(logsDir, obs),
	}
}
