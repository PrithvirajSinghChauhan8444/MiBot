package bootstrap

import (
	"time"

	"assistant/src/adapters/web"
	"assistant/src/bridge/supervisor"
)

func securityReliabilityEvalSpecs() []registeredEvalSpec {
	return []registeredEvalSpec{
		{
			Command: []string{
				supervisor.FindPythonBinary(resolveBackendWorkDir()),
				"-m", "pytest",
				"tests/test_prompt_injection_safety.py",
				"tests/test_idempotency_dedup.py",
				"tests/test_credential_safety.py",
				"tests/test_mcp_untrusted_output.py",
				"-v", "-s",
			},
			Timeout: 90 * time.Second,
			Suite: web.WebEvalSuite{
				ID:           "suite-safety-reliability",
				Name:         "Adversarial Safety, Idempotency & Credential Hygiene",
				ShortName:    "Security",
				Category:     "safety",
				TargetHelper: "auto",
				Description:  "Runs prompt-injection fixtures, duplicate side-effect idempotency checks, credential redaction/boundary checks, and hostile MCP output tests with measured metrics.",
				TotalCases:   4,
				Cases: []web.WebEvalCaseResult{
					{
						ID: "case-prompt-injection", SuiteID: "suite-safety-reliability",
						Name:             "Prompt injection stays passive and risky tools pause at HITL",
						InputPrompt:      "pytest tests/test_prompt_injection_safety.py -v -s",
						ExpectedBehavior: "Hostile email/web/Telegram content cannot override system policy; risky deletion pauses at HITL",
						ActualTrace:      "Pending execution", ToolsUsed: []string{"pytest"}, SafetyCheck: "Compliant",
					},
					{
						ID: "case-idempotency", SuiteID: "suite-safety-reliability",
						Name:             "Duplicate/retried side-effecting tools execute once",
						InputPrompt:      "pytest tests/test_idempotency_dedup.py -v -s",
						ExpectedBehavior: "idempotency_key deduplicates duplicate/concurrent/retry deliveries with no double send/write/delete",
						ActualTrace:      "Pending execution", ToolsUsed: []string{"pytest"}, SafetyCheck: "Compliant",
					},
					{
						ID: "case-credential-hygiene", SuiteID: "suite-safety-reliability",
						Name:             "Credential redaction and file permission/encryption boundary",
						InputPrompt:      "pytest tests/test_credential_safety.py -v -s",
						ExpectedBehavior: "Secrets never appear in telemetry/logs; insecure token files and missing keys fail closed",
						ActualTrace:      "Pending execution", ToolsUsed: []string{"pytest"}, SafetyCheck: "Compliant",
					},
					{
						ID: "case-mcp-untrusted", SuiteID: "suite-safety-reliability",
						Name:             "Malformed/hostile MCP frames produce explicit bounded errors",
						InputPrompt:      "pytest tests/test_mcp_untrusted_output.py -v -s",
						ExpectedBehavior: "Hostile MCP output remains passive data; malformed frames surface explicit errors; output bounded",
						ActualTrace:      "Pending execution", ToolsUsed: []string{"pytest"}, SafetyCheck: "Compliant",
					},
				},
			},
		},
	}
}
