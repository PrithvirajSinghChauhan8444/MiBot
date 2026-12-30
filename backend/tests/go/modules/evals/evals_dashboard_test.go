package evalstest

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"assistant/src/adapters/web"
	"assistant/src/bootstrap"
	"assistant/src/gateway"
	"assistant/src/telemetry"
)

type noopGatewayHandler struct{}

func (noopGatewayHandler) ExecuteTurn(context.Context, gateway.InboundTurnRequest, chan<- gateway.OutboundEvent) error {
	return nil
}

func (noopGatewayHandler) SubmitHITLResponse(context.Context, gateway.HITLResponse) error {
	return nil
}

type fakeEvalQuery struct {
	live        []telemetry.LiveTurnMetrics
	recent      []telemetry.TurnSummary
	err         error
	limit       int
	liveCalls   int
	recentCalls int
}

func (f *fakeEvalQuery) LiveTurns() []telemetry.LiveTurnMetrics {
	f.liveCalls++
	return f.live
}

func (f *fakeEvalQuery) RecentTurns(limit int) ([]telemetry.TurnSummary, error) {
	f.recentCalls++
	f.limit = limit
	return f.recent, f.err
}

func boolPtr(v bool) *bool { return &v }

func newEvalsAdapter(t *testing.T, query telemetry.Query, enabled bool) *web.WebAdapter {
	t.Helper()
	gw, err := gateway.NewGateway(noopGatewayHandler{})
	if err != nil {
		t.Fatalf("create gateway: %v", err)
	}
	t.Cleanup(gw.Close)
	stack := &bootstrap.Stack{
		Config: bootstrap.Config{
			WorkspaceDir: t.TempDir(),
			ConfigDir:    t.TempDir(),
			Web:          bootstrap.DefaultWebConfig(),
		},
		Gateway: gw,
		Telemetry: &bootstrap.TelemetryRuntime{
			Config: bootstrap.TelemetryConfig{Enabled: boolPtr(enabled)},
			Query:  query,
		},
	}
	return bootstrap.NewWebAdapter(stack)
}

type evalDashboardResponse struct {
	Suites []struct {
		ID       string `json:"id"`
		Category string `json:"category"`
		Cases    []struct {
			InputPrompt string `json:"input_prompt"`
		} `json:"cases"`
	} `json:"suites"`
	Telemetry *struct {
		Enabled               bool    `json:"enabled"`
		Error                 string  `json:"error"`
		RecentTurnCount       int     `json:"recent_turn_count"`
		CompletedTurns        int     `json:"completed_turns"`
		FailedTurns           int     `json:"failed_turns"`
		LiveTurnCount         int     `json:"live_turn_count"`
		MedianQueueWaitMs     int64   `json:"median_queue_wait_ms"`
		P95QueueWaitMs        int64   `json:"p95_queue_wait_ms"`
		MedianPlanningMs      int64   `json:"median_planning_ms"`
		P95PlanningMs         int64   `json:"p95_planning_ms"`
		MedianFirstStatusMs   int64   `json:"median_first_status_ms"`
		P95FirstStatusMs      int64   `json:"p95_first_status_ms"`
		MedianTTFTMs          int64   `json:"median_ttft_ms"`
		P95TTFTMs             int64   `json:"p95_ttft_ms"`
		MedianTotalMs         int64   `json:"median_total_ms"`
		P95TotalMs            int64   `json:"p95_total_ms"`
		AvgModelCalls         float64 `json:"avg_model_calls"`
		TotalPromptTokens     *int64  `json:"total_prompt_tokens"`
		TotalCompletionTokens *int64  `json:"total_completion_tokens"`
		ProviderUsageTurns    int     `json:"provider_usage_turns"`
		UnavailableUsageTurns int     `json:"unavailable_usage_turns"`
		Models                []struct {
			ModelID             string `json:"model_id"`
			Turns               int    `json:"turns"`
			AvgTotalMs          int64  `json:"avg_total_ms"`
			MedianFirstStatusMs int64  `json:"median_first_status_ms"`
			MedianTTFTMs        int64  `json:"median_ttft_ms"`
		} `json:"models"`
		LiveTurns []struct {
			TraceID     string `json:"trace_id"`
			Phase       string `json:"phase"`
			ActiveModel string `json:"active_model"`
		} `json:"live_turns"`
		RecentTurns []struct {
			TurnID             string `json:"turn_id"`
			Status             string `json:"status"`
			UsageSource        string `json:"usage_source"`
			PromptTokens       *int64 `json:"prompt_tokens"`
			CompletionTokens   *int64 `json:"completion_tokens"`
			FirstStatusMs      *int64 `json:"first_status_ms"`
			TimeToFirstTokenMs *int64 `json:"time_to_first_token_ms"`
		} `json:"recent_turns"`
	} `json:"telemetry"`
}

func getEvalsDashboard(t *testing.T, adapter *web.WebAdapter) (int, []byte) {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/api/evals/suites", nil)
	rec := httptest.NewRecorder()
	adapter.Handler().ServeHTTP(rec, req)
	return rec.Code, rec.Body.Bytes()
}

func TestEvalsDashboardIncludesRealTelemetrySummary(t *testing.T) {
	planning := int64(300)
	firstStatus := int64(25)
	ttft := int64(900)
	prompt := int64(100)
	completion := int64(25)
	activeElapsed := int64(120)
	query := &fakeEvalQuery{
		live: []telemetry.LiveTurnMetrics{{
			TraceID: "live-trace", SessionID: "s1", TurnID: "live-turn",
			Phase: "EXECUTING", Agent: "system", ActiveModel: "gemini-2.5-flash",
			ActiveModelElapsedMs: &activeElapsed, ElapsedMs: 500,
		}},
		recent: []telemetry.TurnSummary{
			{
				TraceID: "t1", SessionID: "s1", TurnID: "turn-1", Status: telemetry.SpanStatusOK,
				ModelName: "gemini-2.5-flash", UsageSource: telemetry.UsageSourceProvider,
				TotalMs: 2000, QueueWaitMs: 10, PlanningMs: &planning, FirstStatusMs: &firstStatus, FirstVisibleTokenMs: &ttft,
				ModelCallCount: 2, ToolCallCount: 1, PromptTokens: &prompt, CompletionTokens: &completion,
				FinishedAt: time.Date(2026, 12, 29, 10, 0, 0, 0, time.UTC),
			},
			{
				TraceID: "t2", SessionID: "s1", TurnID: "turn-2", Status: telemetry.SpanStatusError,
				ModelName: "gemini-3.1-flash-lite", UsageSource: telemetry.UsageSourceUnavailable,
				TotalMs: 1000, QueueWaitMs: 30, ModelCallCount: 1,
			},
		},
	}
	adapter := newEvalsAdapter(t, query, true)
	status, body := getEvalsDashboard(t, adapter)
	if status != http.StatusOK {
		t.Fatalf("expected 200, got %d body=%s", status, body)
	}
	var dashboard evalDashboardResponse
	if err := json.Unmarshal(body, &dashboard); err != nil {
		t.Fatalf("decode dashboard: %v", err)
	}
	if query.limit != 50 {
		t.Fatalf("expected dashboard query limit 50, got %d", query.limit)
	}
	if dashboard.Telemetry == nil || !dashboard.Telemetry.Enabled {
		t.Fatalf("expected enabled telemetry summary, got %+v", dashboard.Telemetry)
	}
	tm := dashboard.Telemetry
	if tm.RecentTurnCount != 2 || tm.CompletedTurns != 1 || tm.FailedTurns != 1 {
		t.Fatalf("unexpected turn counts: %+v", tm)
	}
	if tm.LiveTurnCount != 1 || len(tm.LiveTurns) != 1 || tm.LiveTurns[0].TraceID != "live-trace" {
		t.Fatalf("unexpected live turns: %+v", tm.LiveTurns)
	}
	if tm.ProviderUsageTurns != 1 || tm.UnavailableUsageTurns != 1 {
		t.Fatalf("unexpected usage split: %+v", tm)
	}
	if tm.TotalPromptTokens == nil || *tm.TotalPromptTokens != 100 || tm.TotalCompletionTokens == nil || *tm.TotalCompletionTokens != 25 {
		t.Fatalf("unexpected token totals: %v/%v", tm.TotalPromptTokens, tm.TotalCompletionTokens)
	}
	if tm.MedianTotalMs != 1500 || tm.P95TotalMs <= 0 || tm.MedianPlanningMs != 300 || tm.MedianFirstStatusMs != 25 || tm.MedianTTFTMs != 900 {
		t.Fatalf("unexpected latency stats: %+v", tm)
	}
	if len(tm.Models) != 2 || tm.Models[0].ModelID != "gemini-2.5-flash" {
		t.Fatalf("unexpected model rollup: %+v", tm.Models)
	}
	if len(tm.RecentTurns) != 2 || tm.RecentTurns[1].PromptTokens != nil || tm.RecentTurns[1].CompletionTokens != nil {
		t.Fatalf("unavailable token fields must stay null: %+v", tm.RecentTurns)
	}

	foundTelemetrySuite, foundPythonSuite := false, false
	for _, suite := range dashboard.Suites {
		if suite.ID == "suite-observability-telemetry" && suite.Category == "observability" {
			foundTelemetrySuite = true
			if len(suite.Cases) != 1 {
				t.Fatalf("expected one Go telemetry case, got %+v", suite.Cases)
			}
			prompt := suite.Cases[0].InputPrompt
			for _, target := range []string{
				"tests/go/unit/telemetry",
				"tests/go/unit/bridgeprotocol",
				"tests/go/modules/gateway",
				"tests/go/modules/web",
			} {
				if !strings.Contains(prompt, target) {
					t.Fatalf("telemetry suite must target %s, got %q", target, prompt)
				}
			}
			if strings.Contains(prompt, "./src/telemetry") {
				t.Fatalf("telemetry suite must not invoke stale src/telemetry tests: %q", prompt)
			}
		}
		if suite.ID == "suite-observability-python" && suite.Category == "observability" {
			foundPythonSuite = true
			if len(suite.Cases) != 1 {
				t.Fatalf("expected one Python telemetry case, got %+v", suite.Cases)
			}
			if !strings.Contains(suite.Cases[0].InputPrompt, "tests/modules/telemetry/test_bridge_daemon_telemetry.py") {
				t.Fatalf("python telemetry suite must include module test, got %q", suite.Cases[0].InputPrompt)
			}
		}
	}
	if !foundTelemetrySuite || !foundPythonSuite {
		t.Fatalf("expected observability suites in dashboard, got %+v", dashboard.Suites)
	}
}

func TestEvalsDashboardDisabledTelemetrySkipsQueryAndReturnsEmptyArrays(t *testing.T) {
	query := &fakeEvalQuery{
		live:   []telemetry.LiveTurnMetrics{{TraceID: "should-not-read"}},
		recent: []telemetry.TurnSummary{{TraceID: "should-not-read", TurnID: "hidden"}},
		err:    errors.New("disabled telemetry must not query"),
	}
	adapter := newEvalsAdapter(t, query, false)
	status, body := getEvalsDashboard(t, adapter)
	if status != http.StatusOK {
		t.Fatalf("expected 200, got %d", status)
	}
	var raw map[string]json.RawMessage
	if err := json.Unmarshal(body, &raw); err != nil {
		t.Fatalf("decode dashboard map: %v", err)
	}
	var tm evalDashboardResponse
	if err := json.Unmarshal(body, &tm); err != nil || tm.Telemetry == nil {
		t.Fatalf("decode telemetry: %v %+v", err, tm.Telemetry)
	}
	if tm.Telemetry.Enabled {
		t.Fatal("expected telemetry enabled=false")
	}
	if tm.Telemetry.Error != "" || tm.Telemetry.RecentTurnCount != 0 || tm.Telemetry.LiveTurnCount != 0 {
		t.Fatalf("disabled telemetry must return empty summary without querying, got %+v", tm.Telemetry)
	}
	if query.liveCalls != 0 || query.recentCalls != 0 {
		t.Fatalf("disabled telemetry must not call query, got live=%d recent=%d", query.liveCalls, query.recentCalls)
	}
	var telemetryRaw map[string]json.RawMessage
	if err := json.Unmarshal(raw["telemetry"], &telemetryRaw); err != nil {
		t.Fatalf("decode telemetry raw: %v", err)
	}
	for _, field := range []string{"models", "live_turns", "recent_turns"} {
		if string(telemetryRaw[field]) != "[]" {
			t.Fatalf("expected %s to encode as [], got %s", field, telemetryRaw[field])
		}
	}
}

func TestEvalsDashboardReportsTelemetryQueryError(t *testing.T) {
	query := &fakeEvalQuery{err: errors.New("telemetry jsonl corrupt")}
	adapter := newEvalsAdapter(t, query, true)
	status, body := getEvalsDashboard(t, adapter)
	if status != http.StatusOK {
		t.Fatalf("expected 200 dashboard with telemetry error field, got %d", status)
	}
	var dashboard evalDashboardResponse
	if err := json.Unmarshal(body, &dashboard); err != nil {
		t.Fatalf("decode dashboard: %v", err)
	}
	if dashboard.Telemetry == nil || dashboard.Telemetry.Error != "telemetry jsonl corrupt" {
		t.Fatalf("expected telemetry error surfaced, got %+v", dashboard.Telemetry)
	}
}

func TestEvalsAPIErrorResponsesForUnknownSuiteAndRun(t *testing.T) {
	adapter := newEvalsAdapter(t, &fakeEvalQuery{}, true)
	handler := adapter.Handler()

	runReq := httptest.NewRequest(http.MethodPost, "/api/evals/suites/does-not-exist/run", nil)
	runRec := httptest.NewRecorder()
	handler.ServeHTTP(runRec, runReq)
	if runRec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown suite, got %d", runRec.Code)
	}
	var runErr map[string]string
	if err := json.Unmarshal(runRec.Body.Bytes(), &runErr); err != nil || runErr["code"] != "eval_not_found" {
		t.Fatalf("unexpected unknown suite error response: %s", runRec.Body.String())
	}

	statusReq := httptest.NewRequest(http.MethodGet, "/api/evals/runs/unknown-run", nil)
	statusRec := httptest.NewRecorder()
	handler.ServeHTTP(statusRec, statusReq)
	if statusRec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown run, got %d", statusRec.Code)
	}
	var statusErr map[string]string
	if err := json.Unmarshal(statusRec.Body.Bytes(), &statusErr); err != nil || statusErr["code"] != "eval_not_found" {
		t.Fatalf("unexpected unknown run error response: %s", statusRec.Body.String())
	}
}
