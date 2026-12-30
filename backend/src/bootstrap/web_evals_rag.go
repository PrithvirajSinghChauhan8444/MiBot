package bootstrap

import (
	"time"

	"assistant/src/adapters/web"
	"assistant/src/bridge/supervisor"
)

func ragEvalSpecs() []registeredEvalSpec {
	return []registeredEvalSpec{
		{
			Command: []string{
				supervisor.FindPythonBinary(resolveBackendWorkDir()),
				"-m", "pytest",
				"tests/test_memory_rag_eval.py",
				"tests/test_memory_rag_telemetry.py",
				"-v", "-s",
			},
			Timeout: 90 * time.Second,
			Suite: web.WebEvalSuite{
				ID:           "suite-memory-rag",
				Name:         "Memory RAG Retrieval Quality & Telemetry",
				ShortName:    "RAG",
				Category:     "memory",
				TargetHelper: "memory",
				Description:  "Evaluates 12 facts / 16 golden queries (50% direct, 50% complicated: paraphrase, contrast, category filter, negative) with Recall@K, MRR, NDCG@K, and per-type breakdown, plus retrieval/index telemetry.",
				TotalCases:   2,
				PassedCases:  2,
				AvgLatencyMs: 0,
				P95LatencyMs: 0,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					{
						ID:               "case-rag-1",
						SuiteID:          "suite-memory-rag",
						Name:             "Balanced golden dataset (8 direct / 8 complicated)",
						InputPrompt:      "pytest tests/test_memory_rag_eval.py",
						ExpectedBehavior: "Recall@1/3/5, MRR, NDCG@5, latency, direct-vs-complicated breakdown, and category-filtered retrieval stay above thresholds",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"pytest"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
					{
						ID:               "case-rag-2",
						SuiteID:          "suite-memory-rag",
						Name:             "Retrieval and index telemetry pipeline",
						InputPrompt:      "pytest tests/test_memory_rag_telemetry.py",
						ExpectedBehavior: "Every search and index mutation writes truthful JSONL telemetry and respects disabled config",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"pytest"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
				},
			},
		},
	}
}
