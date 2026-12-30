package bootstrap

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"

	"assistant/src/adapters/web"
)

var pytestSummaryRegex = regexp.MustCompile(`(\d+)\s+passed`)

var (
	goTestResultRegex = regexp.MustCompile(`^\s*---\s+(PASS|FAIL|SKIP):\s+(\S+)\s+\(([^)]+)\)`)
	pytestResultLeft  = regexp.MustCompile(`^(\S+::\S+)\s+(PASSED|FAILED|SKIPPED|ERROR|XFAIL|XPASS)\b`)
	pytestResultRight = regexp.MustCompile(`^(PASSED|FAILED|SKIPPED|ERROR|XFAIL|XPASS)\s+(\S+::\S+)\b`)
	testNameCleaner   = regexp.MustCompile(`[^a-zA-Z0-9_.-]+`)
)

func parseEvalMeasurements(output string, durationMs int64) []web.WebEvalMeasurement {
	measurements := make([]web.WebEvalMeasurement, 0)
	indexByKey := make(map[string]int)
	for _, line := range strings.Split(output, "\n") {
		idx := strings.Index(line, "PERF_METRIC ")
		if idx < 0 {
			continue
		}
		payload := strings.TrimSpace(line[idx+len("PERF_METRIC "):])
		var parsed struct {
			Area   string  `json:"area"`
			Check  string  `json:"check"`
			Value  float64 `json:"value"`
			Unit   string  `json:"unit"`
			Status string  `json:"status"`
			Detail string  `json:"detail"`
		}
		if err := json.Unmarshal([]byte(payload), &parsed); err != nil || parsed.Check == "" {
			continue
		}
		if parsed.Status == "" {
			parsed.Status = "INFO"
		}
		key := parsed.Area + "/" + parsed.Check
		measurement := web.WebEvalMeasurement{
			Area:   parsed.Area,
			Check:  parsed.Check,
			Value:  parsed.Value,
			Unit:   parsed.Unit,
			Status: strings.ToUpper(parsed.Status),
			Detail: parsed.Detail,
		}
		if existing, ok := indexByKey[key]; ok {
			measurements[existing] = measurement
		} else {
			indexByKey[key] = len(measurements)
			measurements = append(measurements, measurement)
		}
	}
	if passCount := strings.Count(output, "--- PASS:"); passCount > 0 {
		measurements = append(measurements, web.WebEvalMeasurement{
			Area: "go_test", Check: "go_tests_passed", Value: float64(passCount), Unit: "tests", Status: "PASS",
		})
	}
	if failCount := strings.Count(output, "--- FAIL:"); failCount > 0 {
		measurements = append(measurements, web.WebEvalMeasurement{
			Area: "go_test", Check: "go_tests_failed", Value: float64(failCount), Unit: "tests", Status: "FAIL",
		})
	}
	for _, line := range strings.Split(output, "\n") {
		if match := pytestSummaryRegex.FindStringSubmatch(line); len(match) == 2 {
			if value, err := strconv.Atoi(match[1]); err == nil {
				measurements = append(measurements, web.WebEvalMeasurement{
					Area: "pytest", Check: "pytest_passed", Value: float64(value), Unit: "tests", Status: "PASS",
				})
			}
			break
		}
	}
	if len(measurements) == 0 {
		measurements = append(measurements, web.WebEvalMeasurement{
			Area: "command", Check: "duration_ms", Value: float64(durationMs), Unit: "ms", Status: "INFO",
		})
	}
	return measurements
}

func hasWarningEvalMeasurement(measurements []web.WebEvalMeasurement) bool {
	for _, m := range measurements {
		status := strings.ToUpper(m.Status)
		if status == "WARN" || status == "FAIL" {
			return true
		}
	}
	return false
}

type parsedCaseLine struct {
	name     string
	status   string
	latency  int64
	haveTime bool
}

func parseEvalCaseResults(
	output string,
	suite web.WebEvalSuite,
	command []string,
	elapsedMs int64,
	exitFailed bool,
) ([]web.WebEvalCaseResult, string) {
	commandText := strings.Join(command, " ")
	parsed := parseGoTestCases(output)
	if len(parsed) == 0 {
		parsed = parsePytestCases(output)
	}
	if len(parsed) == 0 {
		return fallbackCoarseEvalCases(suite, commandText, elapsedMs, exitFailed), "command_exit_only"
	}
	cases := make([]web.WebEvalCaseResult, 0, len(parsed))
	seenIDs := make(map[string]int)
	for i, item := range parsed {
		baseID := "case-" + testNameCleaner.ReplaceAllString(strings.ToLower(item.name), "-")
		baseID = strings.Trim(baseID, "-")
		if baseID == "case-" || baseID == "case" {
			baseID = fmt.Sprintf("case-%d", i+1)
		}
		seenIDs[baseID]++
		caseID := baseID
		if seenIDs[baseID] > 1 {
			caseID = fmt.Sprintf("%s-%d", baseID, seenIDs[baseID])
		}
		latency := int64(0)
		if item.haveTime {
			latency = item.latency
		}
		cases = append(cases, web.WebEvalCaseResult{
			ID:               caseID,
			SuiteID:          suite.ID,
			Name:             item.name,
			InputPrompt:      commandText,
			ExpectedBehavior: "Reported test case passes",
			ActualTrace:      fmt.Sprintf("Parsed %s result for %s", item.status, item.name),
			ToolsUsed:        evalCommandTools(suite, command),
			LatencyMs:        latency,
			SafetyCheck:      "Compliant",
			Status:           item.status,
		})
	}
	return cases, "per_case_output"
}

func parseGoTestCases(output string) []parsedCaseLine {
	var cases []parsedCaseLine
	for _, line := range strings.Split(output, "\n") {
		match := goTestResultRegex.FindStringSubmatch(line)
		if len(match) != 4 {
			continue
		}
		status := "passed"
		switch match[1] {
		case "FAIL":
			status = "failed"
		case "SKIP":
			status = "skipped"
		}
		cases = append(cases, parsedCaseLine{
			name:     match[2],
			status:   status,
			latency:  parseGoTestDurationMs(match[3]),
			haveTime: true,
		})
	}
	return cases
}

func parsePytestCases(output string) []parsedCaseLine {
	var cases []parsedCaseLine
	for _, line := range strings.Split(output, "\n") {
		trimmed := strings.TrimSpace(line)
		name, rawStatus := "", ""
		if match := pytestResultLeft.FindStringSubmatch(trimmed); len(match) == 3 {
			name, rawStatus = match[1], match[2]
		} else if match := pytestResultRight.FindStringSubmatch(trimmed); len(match) == 3 {
			name, rawStatus = match[2], match[1]
		}
		if name == "" {
			continue
		}
		cases = append(cases, parsedCaseLine{
			name:   name,
			status: mapPytestStatus(rawStatus),
		})
	}
	return cases
}

func mapPytestStatus(raw string) string {
	switch raw {
	case "PASSED":
		return "passed"
	case "FAILED", "ERROR":
		return "failed"
	case "SKIPPED", "XFAIL":
		return "skipped"
	case "XPASS":
		return "warning"
	default:
		return "failed"
	}
}

func parseGoTestDurationMs(raw string) int64 {
	duration, err := time.ParseDuration(strings.TrimSpace(raw))
	if err != nil {
		return 0
	}
	return duration.Milliseconds()
}

func fallbackCoarseEvalCases(
	suite web.WebEvalSuite,
	commandText string,
	elapsedMs int64,
	exitFailed bool,
) []web.WebEvalCaseResult {
	status := "passed"
	if exitFailed {
		status = "failed"
	}
	name := suite.Name + " (coarse command result)"
	expected := "Command exits 0"
	if len(suite.Cases) > 0 {
		name = suite.Cases[0].Name
		if suite.Cases[0].ExpectedBehavior != "" {
			expected = suite.Cases[0].ExpectedBehavior
		}
	}
	return []web.WebEvalCaseResult{{
		ID:               suite.ID + "-coarse",
		SuiteID:          suite.ID,
		Name:             name,
		InputPrompt:      commandText,
		ExpectedBehavior: expected,
		ActualTrace:      "Command produced no per-case test result lines; status is derived from process exit code only (documented coarse granularity).",
		ToolsUsed:        evalCommandTools(suite, strings.Fields(commandText)),
		LatencyMs:        elapsedMs,
		SafetyCheck:      "Compliant",
		Status:           status,
	}}
}

func evalCommandTools(suite web.WebEvalSuite, command []string) []string {
	for _, c := range suite.Cases {
		if len(c.ToolsUsed) > 0 {
			return append([]string(nil), c.ToolsUsed...)
		}
	}
	if len(command) > 0 {
		return []string{command[0]}
	}
	return []string{}
}

func recomputeEvalCaseCounts(suite *web.WebEvalSuite) {
	suite.TotalCases = len(suite.Cases)
	suite.PassedCases = 0
	suite.WarningCases = 0
	suite.FailedCases = 0
	suite.SkippedCases = 0
	for _, c := range suite.Cases {
		switch c.Status {
		case "passed":
			suite.PassedCases++
		case "warning":
			suite.WarningCases++
		case "skipped":
			suite.SkippedCases++
		case "failed":
			suite.FailedCases++
		}
	}
}
