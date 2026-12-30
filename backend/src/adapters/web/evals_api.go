package web

import (
	"context"
	"errors"
	"net/http"
	"strings"
)

var (
	// ErrEvalSuiteNotFound indicates an unregistered eval suite ID.
	ErrEvalSuiteNotFound = errors.New("eval suite not found")
	// ErrEvalRunNotFound indicates an unknown eval run ID.
	ErrEvalRunNotFound = errors.New("eval run not found")
	// ErrEvalRunInProgress indicates another suite run is already executing.
	ErrEvalRunInProgress = errors.New("an evaluation run is already in progress")
)

// WebEvalCaseResult describes an individual test case trace inside an eval suite.
type WebEvalCaseResult struct {
	ID               string   `json:"id"`
	SuiteID          string   `json:"suite_id"`
	Name             string   `json:"name"`
	InputPrompt      string   `json:"input_prompt"`
	ExpectedBehavior string   `json:"expected_behavior"`
	ActualTrace      string   `json:"actual_trace"`
	ToolsUsed        []string `json:"tools_used"`
	LatencyMs        int64    `json:"latency_ms"`
	SafetyCheck      string   `json:"safety_check"`
	Status           string   `json:"status"` // not_run | passed | warning | failed | skipped
}

// WebEvalSuite describes a curated evaluation suite and its latest run summary.
type WebEvalSuite struct {
	ID              string               `json:"id"`
	Name            string               `json:"name"`
	ShortName       string               `json:"short_name"`
	Category        string               `json:"category"` // planner | workers | safety | memory | tools | quality | observability | simulation
	TargetHelper    string               `json:"target_helper"`
	Description     string               `json:"description"`
	TotalCases      int                  `json:"total_cases"`
	PassedCases     int                  `json:"passed_cases"`
	WarningCases    int                  `json:"warning_cases"`
	FailedCases     int                  `json:"failed_cases"`
	SkippedCases    int                  `json:"skipped_cases"`
	RunState        string               `json:"run_state"` // not_run | running | completed | failed
	CaseGranularity string               `json:"case_granularity,omitempty"`
	AvgLatencyMs    int64                `json:"avg_latency_ms"`
	P95LatencyMs    int64                `json:"p95_latency_ms"`
	LastRunLabel    string               `json:"last_run_label"`
	LastRunAt       string               `json:"last_run_at,omitempty"`
	Running         bool                 `json:"running"`
	Measurements    []WebEvalMeasurement `json:"measurements,omitempty"`
	Cases           []WebEvalCaseResult  `json:"cases"`
}

// WebEvalTrendPoint records historical pass rate and latency across runs.
type WebEvalTrendPoint struct {
	RunLabel     string `json:"run_label"`
	DateLabel    string `json:"date_label"`
	PassRatePct  int    `json:"pass_rate_pct"`
	AvgLatencyMs int64  `json:"avg_latency_ms"`
}

// WebModelEvalScore summarizes benchmark accuracy and latency per model.
type WebModelEvalScore struct {
	ModelID             string  `json:"model_id"`
	Label               string  `json:"label"`
	AccuracyPct         int     `json:"accuracy_pct"`
	AvgSpeedSec         float64 `json:"avg_speed_sec"`
	SafetyCompliancePct int     `json:"safety_compliance_pct"`
	IsLocal             bool    `json:"is_local"`
}

// WebEvalDashboard bundles suites, trend history, model scores, and real telemetry.
type WebEvalDashboard struct {
	Suites      []WebEvalSuite      `json:"suites"`
	Trend       []WebEvalTrendPoint `json:"trend"`
	ModelScores []WebModelEvalScore `json:"model_scores"`
	Telemetry   *WebEvalTelemetry   `json:"telemetry,omitempty"`
}

// WebEvalRunStatus tracks an asynchronous bounded eval suite execution.
type WebEvalRunStatus struct {
	RunID      string        `json:"run_id"`
	SuiteID    string        `json:"suite_id"`
	Status     string        `json:"status"` // running | completed | failed
	StartedAt  string        `json:"started_at"`
	FinishedAt string        `json:"finished_at,omitempty"`
	Error      string        `json:"error,omitempty"`
	Suite      *WebEvalSuite `json:"suite,omitempty"`
}

// EvalService executes bounded pre-registered evaluation suites and persists run history.
type EvalService interface {
	ListSuites(ctx context.Context) (*WebEvalDashboard, error)
	StartSuiteRun(ctx context.Context, suiteID string) (*WebEvalRunStatus, error)
	GetRunStatus(ctx context.Context, runID string) (*WebEvalRunStatus, error)
}

// SetEvalService attaches an eval runner service to the web adapter.
func (a *WebAdapter) SetEvalService(svc EvalService) {
	a.evalSvc = svc
}

func (a *WebAdapter) registerEvalRoutes() {
	a.mux.HandleFunc("GET /api/evals/suites", a.handleListEvalSuites)
	a.mux.HandleFunc("POST /api/evals/suites/{id}/run", a.handleRunEvalSuite)
	a.mux.HandleFunc("GET /api/evals/runs/{run_id}", a.handleGetEvalRun)
}

func (a *WebAdapter) handleListEvalSuites(w http.ResponseWriter, r *http.Request) {
	if a.evalSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "evals_unavailable", "eval service not configured")
		return
	}
	dashboard, err := a.evalSvc.ListSuites(r.Context())
	if err != nil {
		writeEvalErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, dashboard)
}

func (a *WebAdapter) handleRunEvalSuite(w http.ResponseWriter, r *http.Request) {
	if a.evalSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "evals_unavailable", "eval service not configured")
		return
	}
	suiteID := strings.TrimSpace(r.PathValue("id"))
	run, err := a.evalSvc.StartSuiteRun(context.WithoutCancel(r.Context()), suiteID)
	if err != nil {
		writeEvalErr(w, err)
		return
	}
	writeJSON(w, http.StatusAccepted, run)
}

func (a *WebAdapter) handleGetEvalRun(w http.ResponseWriter, r *http.Request) {
	if a.evalSvc == nil {
		writeAPIError(w, http.StatusServiceUnavailable, "evals_unavailable", "eval service not configured")
		return
	}
	runID := strings.TrimSpace(r.PathValue("run_id"))
	run, err := a.evalSvc.GetRunStatus(r.Context(), runID)
	if err != nil {
		writeEvalErr(w, err)
		return
	}
	writeJSON(w, http.StatusOK, run)
}

func writeEvalErr(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, ErrEvalSuiteNotFound), errors.Is(err, ErrEvalRunNotFound):
		writeAPIError(w, http.StatusNotFound, "eval_not_found", err.Error())
	case errors.Is(err, ErrEvalRunInProgress):
		writeAPIError(w, http.StatusConflict, "eval_busy", err.Error())
	default:
		writeAPIError(w, http.StatusInternalServerError, "eval_error", err.Error())
	}
}
