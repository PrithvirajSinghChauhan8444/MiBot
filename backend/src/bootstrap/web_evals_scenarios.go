package bootstrap

import (
	"time"

	"assistant/src/adapters/web"
)

func liveScenarioEvalSpecs() []registeredEvalSpec {
	return []registeredEvalSpec{
		{
			Command: []string{
				"go", "test",
				"-tags=live",
				"-count=1",
				"-timeout", "15m",
				"-run", "TestLiveSimpleChatRequestsUseZeroToolCalls|TestLiveLongHorizonReportTaskRepeatable|TestLiveExcalidrawReactLoopDiagram|TestLiveBrowserPlaywrightMultiStep",
				"-v",
				"./tests/scenarios/...",
			},
			Timeout: 10 * time.Minute,
			Suite: web.WebEvalSuite{
				ID:           "suite-live-user-scenarios",
				Name:         "Live User Request Scenarios",
				ShortName:    "Live Requests",
				Category:     "simulation",
				TargetHelper: "system",
				Description:  "Runs real assistant turns: simple chats with zero tools, a repeatable inbox report task, an Excalidraw React-loop diagram task, and a multi-step Playwright browser challenge.",
				TotalCases:   4,
				PassedCases:  4,
				AvgLatencyMs: 0,
				P95LatencyMs: 0,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					{
						ID:               "case-live-simple-chat",
						SuiteID:          "suite-live-user-scenarios",
						Name:             "Simple chats use zero tool calls",
						InputPrompt:      "wanna hear a joke / i mean you wana hear a joke",
						ExpectedBehavior: "Both turns complete successfully, return a non-empty reply, and record tool_call_count=0",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"live_assistant"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
					{
						ID:               "case-live-long-horizon",
						SuiteID:          "suite-live-user-scenarios",
						Name:             "Repeatable long-horizon inbox report task",
						InputPrompt:      "Inspect every file in inbox/ and create report.md summarizing each file's actual contents; run twice with an overwrite check",
						ExpectedBehavior: "Uses multiple tool and model calls, preserves inbox files, writes an accurate report covering every file, and overwrites cleanly on repeat run",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"live_assistant"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
					{
						ID:               "case-live-excalidraw-diagram",
						SuiteID:          "suite-live-user-scenarios",
						Name:             "Excalidraw React-loop diagram generation",
						InputPrompt:      "Create an Excalidraw architecture diagram named eval_react_loop_* with 5 labeled nodes and 5 connections, then verify the file exists",
						ExpectedBehavior: "Productivity worker calls excalidraw MCP tools over multiple iterations and writes a valid .excalidraw file containing the title, all labels, shapes, and arrows",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"live_assistant", "excalidraw_mcp"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
					{
						ID:               "case-live-browser-multistep",
						SuiteID:          "suite-live-user-scenarios",
						Name:             "Playwright multi-step local browser challenge",
						InputPrompt:      "Open the local challenge page, click Start, enter codeword nebula, unlock, reveal and report the final code",
						ExpectedBehavior: "Browser worker uses Playwright MCP tools across multiple iterations and returns FINAL-CODE-7391",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"live_assistant", "playwright_mcp"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
				},
			},
		},
	}
}
