// Package turnbench runs deterministic, fixed-latency end-to-end turn benchmarks.
package turnbench

import (
	"context"
	"fmt"
	"math"
	"os"
	"sort"
	"sync"
	"sync/atomic"
	"time"

	"assistant/src/gateway"
	"assistant/src/orchestrator"
	"assistant/src/orchestrator/controller"
	"assistant/src/orchestrator/planner"
	"assistant/src/orchestrator/session"
	"assistant/src/telemetry"
)

// Config controls the fixed-latency benchmark fixture.
type Config struct {
	PlanningLatencyMs    int
	WorkerLatencyMs      int
	TurnsPerLevel        int
	ConcurrencyLevels    []int
	PerTurnTimeoutMs     int
	InteractiveWorkers   int
	AutonomousWorkers    int
	MaxPendingInteractive int
	MaxPendingAutonomous  int
}

// DefaultConfig returns a fast deterministic benchmark configuration.
func DefaultConfig() Config {
	return Config{
		PlanningLatencyMs:     8,
		WorkerLatencyMs:       17,
		TurnsPerLevel:         32,
		ConcurrencyLevels:     []int{1, 4, 16, 32},
		PerTurnTimeoutMs:      30000,
		InteractiveWorkers:    4,
		AutonomousWorkers:     4,
		MaxPendingInteractive: 512,
		MaxPendingAutonomous:  512,
	}
}

// LatencyMetrics holds measured latency percentiles in milliseconds.
type LatencyMetrics struct {
	P50 float64 `json:"p50_ms"`
	P95 float64 `json:"p95_ms"`
	P99 float64 `json:"p99_ms"`
	Max float64 `json:"max_ms"`
}

// ScenarioResult is one concurrency/session-topology measurement.
type ScenarioResult struct {
	Scenario      string         `json:"scenario"`
	Concurrency   int            `json:"concurrency"`
	Submitted     int            `json:"submitted"`
	Succeeded     int            `json:"succeeded"`
	Errors        int            `json:"errors"`
	Cancelled     int            `json:"cancelled"`
	Timeouts      int            `json:"timeouts"`
	ThroughputTPS float64        `json:"throughput_turns_per_sec"`
	WallMs        float64        `json:"wall_ms"`
	QueueRejected int64          `json:"queue_rejected"`
	Total         LatencyMetrics `json:"total_latency"`
	FirstStatus   LatencyMetrics `json:"first_status_latency"`
	TTFT          LatencyMetrics `json:"ttft_latency"`
	Planning      LatencyMetrics `json:"planning_latency"`
	Execution     LatencyMetrics `json:"execution_latency"`
	QueueWait     LatencyMetrics `json:"queue_wait_latency"`
}

// Report is the machine-readable benchmark artifact.
type Report struct {
	Provenance  string           `json:"provenance"`
	Fixture     string           `json:"fixture"`
	Description string           `json:"description"`
	GeneratedAt string           `json:"generated_at"`
	Config      Config           `json:"config"`
	Scenarios   []ScenarioResult `json:"scenarios"`
}

type fixedPlannerLLM struct {
	latency time.Duration
}

func (l *fixedPlannerLLM) Generate(ctx context.Context, _, _ string) (string, error) {
	if err := waitFixed(ctx, l.latency); err != nil {
		return "", err
	}
	return `{"primary_goal":"fixed latency benchmark","subtasks":[{"id":"task_1","description":"benchmark worker step","assigned_worker":"system"}]}`, nil
}

type fixedLatencyExecutor struct {
	latency time.Duration
}

func (e *fixedLatencyExecutor) Execute(
	ctx context.Context,
	input controller.TurnExecutionInput,
	eventCh chan<- gateway.OutboundEvent,
) error {
	start := time.Now().UTC()
	if err := waitFixed(ctx, e.latency); err != nil {
		return err
	}
	totalMs := time.Since(start).Milliseconds()
	if trace := telemetry.TurnTraceFromContext(ctx); trace != nil {
		ttft := totalMs
		trace.RecordModelCall(telemetry.ModelCallRecord{
			StartedAt:      start,
			Provider:       "mock-fixed-latency",
			RequestedModel: "mock-model",
			ActualModel:    "mock-model",
			TTFTMs:         &ttft,
			TotalMs:        totalMs,
			Agent:          input.Decision.TargetAgent,
			Status:         telemetry.SpanStatusOK,
			UsageSource:    telemetry.UsageSourceUnavailable,
		})
	}
	eventCh <- gateway.OutboundEvent{
		SessionID: input.SessionID,
		TurnID:    input.TurnID,
		TraceID:   input.TraceID,
		Type:      gateway.EventTokenChunk,
		AgentName: input.Decision.TargetAgent,
		Timestamp: time.Now().UTC(),
		TextDelta: "ok",
	}
	return nil
}

func waitFixed(ctx context.Context, d time.Duration) error {
	if d <= 0 {
		return ctx.Err()
	}
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-timer.C:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

type turnOutcome struct {
	status    string
	totalMs   float64
	queueMs   float64
	firstMs   float64
	ttftMs    float64
	planMs    float64
	execMs    float64
	timedOut  bool
}

// Run executes the full benchmark matrix against the real Go gateway/queue/host/controller path.
func Run(ctx context.Context, cfg Config) (*Report, error) {
	report := &Report{
		Provenance:  "synthetic-workload",
		Fixture:     "fixed-latency-mock-llm-provider",
		Description: "Deterministic fixed-latency mock planning+worker provider through real Gateway, bounded PriorityTurnQueue, Host, Controller, SQLite session store, planner DAG, and telemetry recorder. No live network/model calls.",
		GeneratedAt: time.Now().UTC().Format(time.RFC3339),
		Config:      cfg,
	}
	for _, scenario := range []string{"single_session", "multi_session"} {
		for _, level := range cfg.ConcurrencyLevels {
			result, err := runScenario(ctx, cfg, scenario, level)
			if err != nil {
				return nil, err
			}
			report.Scenarios = append(report.Scenarios, result)
		}
	}
	return report, nil
}

func runScenario(parent context.Context, cfg Config, scenario string, concurrency int) (ScenarioResult, error) {
	stateDir, err := os.MkdirTemp("", "turnbench-state-")
	if err != nil {
		return ScenarioResult{}, fmt.Errorf("create state temp dir: %w", err)
	}
	defer os.RemoveAll(stateDir)
	store, err := session.NewSQLiteStore(fmt.Sprintf("%s/sessions.db", stateDir))
	if err != nil {
		return ScenarioResult{}, fmt.Errorf("create sqlite store: %w", err)
	}
	defer store.Close()

	recorderDir, err := os.MkdirTemp("", "turnbench-telemetry-")
	if err != nil {
		return ScenarioResult{}, fmt.Errorf("create telemetry temp dir: %w", err)
	}
	defer os.RemoveAll(recorderDir)
	clock := telemetry.SystemClock{}
	live := telemetry.NewLiveRegistry(512, clock)
	sink := telemetry.NewJSONLSink(recorderDir, clock)
	recorder := telemetry.NewTraceRecorder(sink, clock, live)
	defer sink.Close()

	plannerLLM := &fixedPlannerLLM{latency: time.Duration(cfg.PlanningLatencyMs) * time.Millisecond}
	manager := planner.NewManagerAgent(plannerLLM, []planner.WorkerCapability{
		{ID: "system", Name: "system", Type: "system", Description: "benchmark worker"},
	}, "")
	executor := &fixedLatencyExecutor{latency: time.Duration(cfg.WorkerLatencyMs) * time.Millisecond}
	artifactsDir, err := os.MkdirTemp("", "turnbench-artifacts-")
	if err != nil {
		return ScenarioResult{}, fmt.Errorf("create artifacts temp dir: %w", err)
	}
	defer os.RemoveAll(artifactsDir)
	host, err := orchestrator.New(orchestrator.Config{
		Store:            store,
		Manager:          manager,
		Executor:         executor,
		ArtifactsDir:     artifactsDir,
		AgentsConfigPath: "missing_agents.json",
		Telemetry:        recorder,
	})
	if err != nil {
		return ScenarioResult{}, fmt.Errorf("create orchestrator host: %w", err)
	}
	defer host.Close()

	gw, err := gateway.NewGatewayWithQueueConfig(host, gateway.QueueConfig{
		MaxPendingInteractive: cfg.MaxPendingInteractive,
		MaxPendingAutonomous:  cfg.MaxPendingAutonomous,
		InteractiveWorkers:    cfg.InteractiveWorkers,
		AutonomousWorkers:     cfg.AutonomousWorkers,
	})
	if err != nil {
		return ScenarioResult{}, fmt.Errorf("create gateway: %w", err)
	}
	defer gw.Close()
	gw.SetTelemetryRecorder(recorder)

	totalTurns := cfg.TurnsPerLevel
	if totalTurns <= 0 {
		totalTurns = 32
	}
	outcomes := make([]turnOutcome, totalTurns)
	var wg sync.WaitGroup
	var submitted atomic.Int64
	slots := make(chan struct{}, concurrency)
	wallStart := time.Now()
	for i := 0; i < totalTurns; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			submitted.Add(1)
			// Throttle via semaphore emulating concurrent users; each submits then awaits its own turn.
			slots <- struct{}{}
			defer func() { <-slots }()
			sessionID := "sess-single"
			if scenario == "multi_session" {
				sessionID = fmt.Sprintf("sess-%d", idx%concurrency)
			}
			timeout := time.Duration(cfg.PerTurnTimeoutMs) * time.Millisecond
			if timeout <= 0 {
				timeout = 30 * time.Second
			}
			turnCtx, cancel := context.WithTimeout(parent, timeout)
			defer cancel()
			eventCh, _, submitErr := gw.SubmitTurn(turnCtx, gateway.InboundTurnRequest{
				SessionID: sessionID,
				Prompt:    fmt.Sprintf("benchmark turn %d", idx),
				Channel:   gateway.ClientTypeWeb,
				Trigger:   gateway.TriggerInteractive,
			})
			if submitErr != nil {
				if parent.Err() != nil {
					outcomes[idx] = turnOutcome{status: "cancelled"}
					return
				}
				outcomes[idx] = turnOutcome{status: "error"}
				return
			}
			outcome := turnOutcome{status: "error"}
			for ev := range eventCh {
				if ev.Type == gateway.EventTurnComplete {
					outcome.status = "ok"
					outcome = applyMetrics(outcome, ev.Metrics)
				} else if ev.Type == gateway.EventTurnError {
					outcome.status = "error"
					outcome = applyMetrics(outcome, ev.Metrics)
				} else if ev.Type == gateway.EventTurnCancelled {
					outcome.status = "cancelled"
					outcome = applyMetrics(outcome, ev.Metrics)
				}
			}
			if turnCtx.Err() == context.DeadlineExceeded {
				outcome.timedOut = true
				if outcome.status == "error" || outcome.status == "ok" {
					outcome.status = "timeout"
				}
			}
			outcomes[idx] = outcome
		}(i)
	}
	wg.Wait()
	wall := time.Since(wallStart)

	result := ScenarioResult{
		Scenario:    scenario,
		Concurrency: concurrency,
		Submitted:   int(submitted.Load()),
		WallMs:      float64(wall.Microseconds()) / 1000.0,
	}
	stats := gw.QueueStats()
	result.QueueRejected = stats.RejectedInteractive + stats.RejectedAutonomous
	var totals, queueVals, firstVals, ttftVals, planVals, execVals []float64
	for _, o := range outcomes {
		switch o.status {
		case "ok":
			result.Succeeded++
		case "cancelled":
			result.Cancelled++
		default:
			result.Errors++
		}
		if o.timedOut || o.status == "timeout" {
			result.Timeouts++
		}
		if o.totalMs > 0 {
			totals = append(totals, o.totalMs)
		}
		if o.queueMs >= 0 {
			queueVals = append(queueVals, o.queueMs)
		}
		if o.firstMs > 0 {
			firstVals = append(firstVals, o.firstMs)
		}
		if o.ttftMs > 0 {
			ttftVals = append(ttftVals, o.ttftMs)
		}
		if o.planMs > 0 {
			planVals = append(planVals, o.planMs)
		}
		if o.execMs > 0 {
			execVals = append(execVals, o.execMs)
		}
	}
	if wall.Seconds() > 0 {
		result.ThroughputTPS = math.Round(float64(result.Succeeded)/wall.Seconds()*100) / 100
	}
	result.Total = buildLatency(totals)
	result.QueueWait = buildLatency(queueVals)
	result.FirstStatus = buildLatency(firstVals)
	result.TTFT = buildLatency(ttftVals)
	result.Planning = buildLatency(planVals)
	result.Execution = buildLatency(execVals)
	return result, nil
}

func applyMetrics(outcome turnOutcome, metrics *gateway.TurnMetrics) turnOutcome {
	if metrics == nil {
		return outcome
	}
	outcome.totalMs = float64(metrics.TotalDurationMs)
	if metrics.QueueWaitMs != nil {
		outcome.queueMs = float64(*metrics.QueueWaitMs)
	} else {
		outcome.queueMs = -1
	}
	if metrics.FirstStatusMs != nil {
		outcome.firstMs = float64(*metrics.FirstStatusMs)
	}
	if metrics.FirstVisibleTokenMs != nil {
		outcome.ttftMs = float64(*metrics.FirstVisibleTokenMs)
	}
	if metrics.PlanningMs != nil {
		outcome.planMs = float64(*metrics.PlanningMs)
	}
	if metrics.ExecutionMs != nil {
		outcome.execMs = float64(*metrics.ExecutionMs)
	}
	return outcome
}

func buildLatency(values []float64) LatencyMetrics {
	if len(values) == 0 {
		return LatencyMetrics{}
	}
	sorted := append([]float64(nil), values...)
	sort.Float64s(sorted)
	return LatencyMetrics{
		P50: round2(percentile(sorted, 50)),
		P95: round2(percentile(sorted, 95)),
		P99: round2(percentile(sorted, 99)),
		Max: round2(sorted[len(sorted)-1]),
	}
}

func percentile(sorted []float64, p float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
	if len(sorted) == 1 {
		return sorted[0]
	}
	idx := (p / 100.0) * float64(len(sorted)-1)
	lower := int(idx)
	upper := lower + 1
	if upper >= len(sorted) {
		return sorted[len(sorted)-1]
	}
	frac := idx - float64(lower)
	return sorted[lower] + frac*(sorted[upper]-sorted[lower])
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}
