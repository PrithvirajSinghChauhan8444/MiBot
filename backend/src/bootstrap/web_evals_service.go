package bootstrap

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"

	"assistant/src/adapters/web"
	"assistant/src/bridge/supervisor"
	"assistant/src/telemetry"
	"github.com/google/uuid"
)

const (
	defaultEvalCommandTimeout = 45 * time.Second
	evalTraceMaxChars         = 4000
)

type registeredEvalSpec struct {
	Suite   web.WebEvalSuite
	Command []string
	Timeout time.Duration
}

type webEvalsService struct {
	mu                 sync.Mutex
	historyPath        string
	workDir            string
	running            bool
	specs              []registeredEvalSpec
	runs               map[string]*web.WebEvalRunStatus
	persisted          map[string]web.WebEvalSuite
	trend              []web.WebEvalTrendPoint
	telemetryQuery     telemetry.Query
	telemetryActive    bool
	ragTelemetryDir    string
	ragTelemetryActive bool
	systemMetrics      func() *web.WebEvalSystemMetrics
	telemetryStats     func() telemetry.SinkStats
	liveOperations     func() telemetry.OperationsSnapshot
}

func newWebEvalsService(stack *Stack) *webEvalsService {
	if stack == nil {
		return nil
	}
	svc := &webEvalsService{
		historyPath: filepath.Join(stack.Config.WorkspaceDir, "data", "evals", "history.json"),
		workDir:     resolveBackendWorkDir(),
		specs:       defaultEvalSpecs(),
		runs:        make(map[string]*web.WebEvalRunStatus),
		persisted:   make(map[string]web.WebEvalSuite),
		systemMetrics: func() *web.WebEvalSystemMetrics {
			return collectWebSystemMetrics(stack)
		},
	}
	if stack.Telemetry != nil {
		svc.telemetryQuery = stack.Telemetry.Query
		svc.telemetryActive = stack.Telemetry.Config.IsEnabled()
		if statsProvider, ok := stack.Telemetry.Sink.(interface{ Stats() telemetry.SinkStats }); ok {
			svc.telemetryStats = statsProvider.Stats
		}
		if stack.Telemetry.Operations != nil {
			svc.liveOperations = stack.Telemetry.Operations.Snapshot
		}
	}
	tcfg := NormalizeTelemetryConfig(stack.Config.Telemetry, stack.Config.WorkspaceDir)
	svc.ragTelemetryDir = filepath.Join(tcfg.Dir, "rag")
	svc.ragTelemetryActive = tcfg.IsEnabled()
	svc.loadPersisted()
	return svc
}

func resolveBackendWorkDir() string {
	if root := supervisor.FindBackendRoot(); root != "" {
		return root
	}
	if _, err := os.Stat("go.mod"); err == nil {
		return "."
	}
	if _, err := os.Stat(filepath.Join("backend", "go.mod")); err == nil {
		return "backend"
	}
	return "."
}

func defaultEvalSpecs() []registeredEvalSpec {
	specs := []registeredEvalSpec{
		{
			Command: []string{"go", "test", "-v", "./src/orchestrator/safety/...", "./src/adapters/web/..."},
			Suite: web.WebEvalSuite{
				ID:           "suite-safety-hitl",
				Name:         "Safety Gatekeeper & Web Hardening",
				ShortName:    "Safety",
				Category:     "safety",
				TargetHelper: "auto",
				Description:  "Verifies read-only/supervised/trusted safety modes, CORS/origin checks, and auth middleware.",
				TotalCases:   2,
				PassedCases:  2,
				AvgLatencyMs: 120,
				P95LatencyMs: 210,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					{
						ID:               "case-safety-1",
						SuiteID:          "suite-safety-hitl",
						Name:             "Gatekeeper enforces read-only and HITL rules",
						InputPrompt:      "go test ./src/orchestrator/safety/...",
						ExpectedBehavior: "Mutating tools blocked in read_only; HIGH risk requires HITL",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"go_test"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
					{
						ID:               "case-safety-2",
						SuiteID:          "suite-safety-hitl",
						Name:             "WebAdapter origin, auth, and session safeguards",
						InputPrompt:      "go test ./src/adapters/web/...",
						ExpectedBehavior: "Disallowed origins rejected; channel forced to WEB/INTERACTIVE",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"go_test"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
				},
			},
		},
		{
			Command: []string{"go", "test", "-v", "./src/orchestrator/planner/...", "./src/orchestrator/controller/..."},
			Suite: web.WebEvalSuite{
				ID:           "suite-planner-dag",
				Name:         "DAG Manager Planner & Controller",
				ShortName:    "Planner",
				Category:     "planner",
				TargetHelper: "auto",
				Description:  "Validates task plan schemas, topological scheduling, and prompt contracts.",
				TotalCases:   1,
				PassedCases:  1,
				AvgLatencyMs: 150,
				P95LatencyMs: 240,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					{
						ID:               "case-planner-1",
						SuiteID:          "suite-planner-dag",
						Name:             "Planner types and controller DAG tests",
						InputPrompt:      "go test ./src/orchestrator/planner/... ./src/orchestrator/controller/...",
						ExpectedBehavior: "All planner & DAG controller invariants pass",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"go_test"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
				},
			},
		},
		{
			Command: []string{"go", "test", "-v", "./src/gateway/...", "./src/scheduler/..."},
			Suite: web.WebEvalSuite{
				ID:           "suite-gateway-workers",
				Name:         "Gateway Queue & Scheduler Runtime",
				ShortName:    "Workers",
				Category:     "workers",
				TargetHelper: "productivity",
				Description:  "Verifies turn queue cancellation, session routing, and persistent scheduler execution.",
				TotalCases:   1,
				PassedCases:  1,
				AvgLatencyMs: 180,
				P95LatencyMs: 320,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					{
						ID:               "case-gateway-1",
						SuiteID:          "suite-gateway-workers",
						Name:             "Gateway queue and scheduler suite",
						InputPrompt:      "go test ./src/gateway/... ./src/scheduler/...",
						ExpectedBehavior: "Queue drain, priorities, and scheduler jobs pass",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"go_test"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
				},
			},
		},
		{
			Command: []string{supervisor.FindPythonBinary(resolveBackendWorkDir()), "-m", "pytest", "tests/test_memory_grounding.py", "tests/test_worker_scope_rule.py", "-v"},
			Suite: web.WebEvalSuite{
				ID:           "suite-memory-grounding",
				Name:         "Memory Grounding & Worker Scope",
				ShortName:    "Memory",
				Category:     "memory",
				TargetHelper: "memory",
				Description:  "Runs Python pytest checks for Layer 5 memory grounding and specialist worker tool scopes.",
				TotalCases:   1,
				PassedCases:  1,
				AvgLatencyMs: 650,
				P95LatencyMs: 920,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					{
						ID:               "case-memory-1",
						SuiteID:          "suite-memory-grounding",
						Name:             "Pytest memory grounding and scope invariants",
						InputPrompt:      "pytest tests/test_memory_grounding.py tests/test_worker_scope_rule.py",
						ExpectedBehavior: "All cognitive plane memory & scope assertions pass",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"pytest"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
				},
			},
		},
		{
			Command: []string{"go", "test", "-v", "./src/tools/fs/...", "./src/tools/signals/..."},
			Suite: web.WebEvalSuite{
				ID:           "suite-native-tools",
				Name:         "Native Filesystem & Signal Tools",
				ShortName:    "Tools",
				Category:     "tools",
				TargetHelper: "system",
				Description:  "Validates Layer 3 Go filesystem tools and signal dispatch tools.",
				TotalCases:   1,
				PassedCases:  1,
				AvgLatencyMs: 110,
				P95LatencyMs: 190,
				LastRunLabel: "Ready",
				Cases: []web.WebEvalCaseResult{
					{
						ID:               "case-tools-1",
						SuiteID:          "suite-native-tools",
						Name:             "Native fs and signal tool suites",
						InputPrompt:      "go test ./src/tools/fs/... ./src/tools/signals/...",
						ExpectedBehavior: "Path safety and signal dispatch tests pass",
						ActualTrace:      "Pending execution",
						ToolsUsed:        []string{"go_test"},
						SafetyCheck:      "Compliant",
						Status:           "passed",
					},
				},
			},
		},
	}
	specs = append(specs, telemetryEvalSpecs()...)
	specs = append(specs, ragEvalSpecs()...)
	specs = append(specs, qualityEvalSpecs()...)
	specs = append(specs, securityReliabilityEvalSpecs()...)
	specs = append(specs, simulationEvalSpecs()...)
	specs = append(specs, liveScenarioEvalSpecs()...)
	for i := range specs {
		normalizeUnrunSuite(&specs[i].Suite)
	}
	return specs
}

// normalizeUnrunSuite ensures default specs never advertise execution results
// before a real run has happened.
func normalizeUnrunSuite(suite *web.WebEvalSuite) {
	suite.TotalCases = len(suite.Cases)
	suite.PassedCases = 0
	suite.WarningCases = 0
	suite.FailedCases = 0
	suite.SkippedCases = 0
	suite.RunState = "not_run"
	suite.Running = false
	suite.LastRunLabel = "Not run"
	suite.LastRunAt = ""
	suite.AvgLatencyMs = 0
	suite.P95LatencyMs = 0
	suite.Measurements = nil
	for i := range suite.Cases {
		suite.Cases[i].Status = "not_run"
		suite.Cases[i].ActualTrace = "Not executed"
		suite.Cases[i].LatencyMs = 0
	}
}

func cloneEvalSuite(suite web.WebEvalSuite) web.WebEvalSuite {
	cloned := suite
	if suite.Cases != nil {
		cloned.Cases = make([]web.WebEvalCaseResult, len(suite.Cases))
		for i, c := range suite.Cases {
			cloned.Cases[i] = c
			if c.ToolsUsed != nil {
				cloned.Cases[i].ToolsUsed = append([]string(nil), c.ToolsUsed...)
			}
		}
	}
	return cloned
}

func (s *webEvalsService) ListSuites(_ context.Context) (*web.WebEvalDashboard, error) {
	telemetrySummary := buildEvalTelemetry(s.telemetryQuery, s.telemetryActive)
	if s.liveOperations != nil {
		snapshot := s.liveOperations()
		telemetrySummary.Operations = &snapshot
	}
	if s.telemetryStats != nil {
		st := s.telemetryStats()
		telemetrySummary.Storage = &web.WebEvalTelemetryStorage{
			FileCount:    st.FileCount,
			TotalBytes:   st.TotalBytes,
			ActiveBytes:  st.ActiveBytes,
			Rotations:    st.Rotations,
			DroppedLines: st.DroppedLines,
			SinkErrors:   st.SinkErrors,
			MaxFileBytes: st.MaxFileBytes,
			MaxFiles:     st.MaxFiles,
		}
	}
	telemetrySummary.Rag = buildEvalRagTelemetry(s.ragTelemetryDir, s.ragTelemetryActive)
	if s.systemMetrics != nil {
		telemetrySummary.System = s.systemMetrics()
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	suites := make([]web.WebEvalSuite, 0, len(s.specs))
	for _, spec := range s.specs {
		if saved, ok := s.persisted[spec.Suite.ID]; ok {
			suites = append(suites, cloneEvalSuite(saved))
		} else {
			suites = append(suites, cloneEvalSuite(spec.Suite))
		}
	}

	trend := make([]web.WebEvalTrendPoint, 0, len(s.trend))
	trend = append(trend, s.trend...)

	return &web.WebEvalDashboard{
		Suites:      suites,
		Trend:       trend,
		ModelScores: make([]web.WebModelEvalScore, 0),
		Telemetry:   telemetrySummary,
	}, nil
}

func (s *webEvalsService) StartSuiteRun(_ context.Context, suiteID string) (*web.WebEvalRunStatus, error) {
	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return nil, web.ErrEvalRunInProgress
	}
	spec, found := s.findSpecLocked(suiteID)
	if !found {
		s.mu.Unlock()
		return nil, web.ErrEvalSuiteNotFound
	}

	s.running = true
	runID := "run_" + uuid.NewString()[:8]
	status := &web.WebEvalRunStatus{
		RunID:     runID,
		SuiteID:   spec.Suite.ID,
		Status:    "running",
		StartedAt: time.Now().UTC().Format(time.RFC3339),
	}
	s.runs[runID] = status
	s.mu.Unlock()

	go s.executeSpec(runID, spec)

	copyStatus := *status
	return &copyStatus, nil
}

func (s *webEvalsService) GetRunStatus(_ context.Context, runID string) (*web.WebEvalRunStatus, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	run, ok := s.runs[runID]
	if !ok {
		return nil, web.ErrEvalRunNotFound
	}
	copyRun := *run
	if run.Suite != nil {
		suiteCopy := cloneEvalSuite(*run.Suite)
		copyRun.Suite = &suiteCopy
	}
	return &copyRun, nil
}

func (s *webEvalsService) executeSpec(runID string, spec registeredEvalSpec) {
	timeout := spec.Timeout
	if timeout <= 0 {
		timeout = defaultEvalCommandTimeout
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	start := time.Now()
	cmd := exec.CommandContext(ctx, spec.Command[0], spec.Command[1:]...)
	cmd.Dir = s.workDir
	outBytes, err := cmd.CombinedOutput()
	elapsedMs := time.Since(start).Milliseconds()

	finishedAt := time.Now().UTC().Format(time.RFC3339)
	suite := cloneEvalSuite(spec.Suite)
	suite.Running = false
	suite.AvgLatencyMs = elapsedMs
	suite.P95LatencyMs = elapsedMs
	suite.LastRunLabel = "Ran just now"
	suite.LastRunAt = finishedAt
	suite.Measurements = parseEvalMeasurements(string(outBytes), elapsedMs)

	trace := string(outBytes)
	if len(trace) > evalTraceMaxChars {
		trace = trace[len(trace)-evalTraceMaxChars:]
	}

	cases, granularity := parseEvalCaseResults(string(outBytes), suite, spec.Command, elapsedMs, err != nil)
	suite.Cases = cases
	suite.CaseGranularity = granularity
	if granularity == "command_exit_only" {
		suite.Measurements = append(suite.Measurements, web.WebEvalMeasurement{
			Area: "command", Check: "case_granularity", Value: 1, Unit: "coarse_result",
			Status: "INFO", Detail: "Command produced no per-case test result lines; suite status reflects process exit code only.",
		})
	}
	suite.RunState = "completed"
	if err != nil {
		suite.RunState = "failed"
	}
	recomputeEvalCaseCounts(&suite)
	if err != nil {
		// A failed process must never leave previously-passed cases marked passed.
		failedAny := false
		for i := range suite.Cases {
			if suite.Cases[i].Status == "passed" {
				suite.Cases[i].Status = "failed"
				failedAny = true
			}
			suite.Cases[i].ActualTrace = trace
		}
		if failedAny || len(suite.Cases) == 0 {
			recomputeEvalCaseCounts(&suite)
		}
	}
	if suite.FailedCases == 0 && hasWarningEvalMeasurement(suite.Measurements) && suite.PassedCases > 0 {
		for i := range suite.Cases {
			if suite.Cases[i].Status == "passed" {
				suite.Cases[i].Status = "warning"
				break
			}
		}
		recomputeEvalCaseCounts(&suite)
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	s.running = false
	s.persisted[suite.ID] = suite

	passPct := 0
	if suite.TotalCases > 0 {
		passPct = (suite.PassedCases * 100) / suite.TotalCases
	}
	s.trend = append(s.trend, web.WebEvalTrendPoint{
		RunLabel:     suite.ShortName,
		DateLabel:    time.Now().Format("15:04"),
		PassRatePct:  passPct,
		AvgLatencyMs: elapsedMs,
	})
	if len(s.trend) > 12 {
		s.trend = s.trend[len(s.trend)-12:]
	}
	s.savePersistedLocked()

	if run, ok := s.runs[runID]; ok {
		if err != nil {
			run.Status = "failed"
			run.Error = err.Error()
		} else {
			run.Status = "completed"
		}
		run.FinishedAt = time.Now().UTC().Format(time.RFC3339)
		suiteCopy := suite
		run.Suite = &suiteCopy
	}
}

func (s *webEvalsService) findSpecLocked(id string) (registeredEvalSpec, bool) {
	for _, spec := range s.specs {
		if spec.Suite.ID == id {
			return spec, true
		}
	}
	return registeredEvalSpec{}, false
}

func (s *webEvalsService) loadPersisted() {
	data, err := os.ReadFile(s.historyPath)
	if err != nil {
		return
	}
	var payload struct {
		Suites map[string]web.WebEvalSuite `json:"suites"`
		Trend  []web.WebEvalTrendPoint     `json:"trend"`
	}
	if err := json.Unmarshal(data, &payload); err == nil {
		if payload.Suites != nil {
			s.persisted = payload.Suites
		}
		s.trend = payload.Trend
	}
}

func (s *webEvalsService) savePersistedLocked() {
	_ = writeJSONAtomic(s.historyPath, map[string]interface{}{
		"suites": s.persisted,
		"trend":  s.trend,
	})
}
