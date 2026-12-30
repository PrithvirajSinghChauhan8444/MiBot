package bootstrap

import (
	"time"

	"assistant/src/adapters/web"
	"assistant/src/bridge/supervisor"
)

func qualityEvalSpecs() []registeredEvalSpec {
	return []registeredEvalSpec{
		{
			Command: []string{
				supervisor.FindPythonBinary(resolveBackendWorkDir()),
				"-m", "pytest",
				"tests/test_answer_quality_eval.py",
				"-v", "-s",
			},
			Timeout: 90 * time.Second,
			Suite: web.WebEvalSuite{
				ID:           "suite-answer-quality",
				Name:         "Answer Quality & Grounding Rubric",
				ShortName:    "Quality",
				Category:     "quality",
				TargetHelper: "auto",
				Description:  "Runs the deterministic answer-quality rubric over a defined dataset covering task success, factuality/grounding, forbidden-claim hallucination detection, and tool correctness.",
				TotalCases:   3,
				Cases: []web.WebEvalCaseResult{
					{
						ID:               "case-answer-quality-fixtures",
						SuiteID:          "suite-answer-quality",
						Name:             "Answer quality fixture scoring",
						InputPrompt:      "pytest tests/test_answer_quality_eval.py -v",
						ExpectedBehavior: "Computed task success, factuality, hallucination rate, and tool correctness from deterministic fixtures",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"pytest"},
						SafetyCheck:      "Compliant",
					},
					{
						ID:               "case-answer-quality-detection",
						SuiteID:          "suite-answer-quality",
						Name:             "Hallucination and missing tool detection",
						InputPrompt:      "pytest tests/test_answer_quality_eval.py -v",
						ExpectedBehavior: "Unsupported claims and mismatched tools fail the rubric",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"pytest"},
						SafetyCheck:      "Compliant",
					},
					{
						ID:               "case-answer-quality-determinism",
						SuiteID:          "suite-answer-quality",
						Name:             "Rubric determinism and dataset completeness",
						InputPrompt:      "pytest tests/test_answer_quality_eval.py -v",
						ExpectedBehavior: "Repeated evaluation gives identical scores for the full dataset",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"pytest"},
						SafetyCheck:      "Compliant",
					},
				},
			},
		},
	}
}
