package signals

import (
	"context"
	"fmt"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"assistant/internal/perfutil"
)

func newCountingSignalStore(t *testing.T) (*SQLiteStore, *perfutil.Counter) {
	t.Helper()
	db, counter, err := perfutil.OpenCounting(filepath.Join(t.TempDir(), "signals.db"))
	if err != nil {
		t.Fatalf("open counting sqlite: %v", err)
	}
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	store, err := NewSQLiteStore(db)
	if err != nil {
		t.Fatalf("init signal store: %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })
	return store, counter
}

// seedSignalPerfData inserts 300 signal tasks and 3000 run records.
func seedSignalPerfData(t *testing.T, store *SQLiteStore) {
	t.Helper()
	ctx := context.Background()
	tx, err := store.db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatalf("begin seed tx: %v", err)
	}
	defer func() { _ = tx.Rollback() }()

	base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	signals := []string{"gmail.new", "calendar.reminder", "file.changed", "system.idle"}
	taskStmt, err := tx.PrepareContext(ctx, `INSERT INTO signal_tasks (id, name, description, signal, filter_json, task_prompt, target_agent, notify_mode, enabled, one_shot, run_count, created_at, updated_at) VALUES (?, ?, '', ?, '{}', 'act on it', 'manager', 'on_error', ?, 0, 0, ?, ?)`)
	if err != nil {
		t.Fatalf("prepare task seed: %v", err)
	}
	defer taskStmt.Close()
	for i := 0; i < 300; i++ {
		enabled := 1
		if i%4 == 0 {
			enabled = 0
		}
		ts := base.Add(time.Duration(i) * time.Minute)
		if _, err := taskStmt.ExecContext(ctx, fmt.Sprintf("task_%03d", i), fmt.Sprintf("Signal task %03d", i), signals[i%len(signals)], enabled, ts, ts); err != nil {
			t.Fatalf("seed task %d: %v", i, err)
		}
	}

	runStmt, err := tx.PrepareContext(ctx, `INSERT INTO signal_runs (task_id, task_name, signal, status, duration_ms, executed_at) VALUES (?, 'Signal task', ?, 'success', 15, ?)`)
	if err != nil {
		t.Fatalf("prepare run seed: %v", err)
	}
	defer runStmt.Close()
	for i := 0; i < 3000; i++ {
		if _, err := runStmt.ExecContext(ctx, fmt.Sprintf("task_%03d", i%300), signals[i%len(signals)], base.Add(time.Duration(i)*time.Second)); err != nil {
			t.Fatalf("seed run %d: %v", i, err)
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit seed: %v", err)
	}
}

func signalPlan(t *testing.T, store *SQLiteStore, check string, items []string, query string, args ...any) {
	t.Helper()
	plan, err := perfutil.QueryPlan(store.db, query, args...)
	if err != nil {
		t.Fatalf("%s: %v", check, err)
	}
	fullScan, usesIndex, tempBTree := perfutil.PlanSummary(plan)
	status := "PASS"
	value := 0.0
	if fullScan {
		status = "WARN"
		value = 1
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "signals-sqlite", Check: check, Items: items, Status: status,
		Value: value, Unit: "full_scan",
		Detail: fmt.Sprintf("uses_index=%v temp_btree=%v plan=%s", usesIndex, tempBTree, strings.Join(plan, " ; ")),
	})
}

func TestPerfSignalQueryPlans(t *testing.T) {
	store, _ := newCountingSignalStore(t)
	seedSignalPerfData(t, store)

	cols := `id, name, signal, enabled, created_at`
	signalPlan(t, store, "get_task_plan", []string{"2"},
		`SELECT `+signalTaskColumns+` FROM signal_tasks WHERE id = ?;`, "task_007")
	signalPlan(t, store, "list_tasks_by_signal_plan", []string{"2", "3"},
		`SELECT `+cols+` FROM signal_tasks WHERE signal = ? AND enabled = 1 ORDER BY created_at ASC;`, "gmail.new")
	signalPlan(t, store, "list_tasks_no_filter_plan", []string{"2", "3"},
		`SELECT `+cols+` FROM signal_tasks ORDER BY created_at ASC;`)
	signalPlan(t, store, "list_runs_by_task_plan", []string{"2"},
		`SELECT id FROM signal_runs WHERE task_id = ? ORDER BY id DESC LIMIT ?;`, "task_007", 25)
	signalPlan(t, store, "list_runs_all_plan", []string{"2", "3"},
		`SELECT id FROM signal_runs ORDER BY id DESC LIMIT ?;`, 25)
}

func TestPerfSignalQueryCountsAndLatency(t *testing.T) {
	store, counter := newCountingSignalStore(t)
	seedSignalPerfData(t, store)
	ctx := context.Background()

	measure := func(check string, fn func()) {
		counter.Reset()
		fn()
		total := counter.Snapshot()["total"]
		perfutil.Emit(perfutil.Metric{
			Suite: "go", Area: "signals-sqlite", Check: check, Items: []string{"1"}, Status: "INFO",
			Value: float64(total), Unit: "statements",
		})
		if total != 1 {
			t.Errorf("%s used %d statements, want 1", check, total)
		}
	}
	measure("list_tasks_statements", func() {
		if _, err := store.ListTasks(ctx, "gmail.new", true); err != nil {
			t.Fatalf("list tasks: %v", err)
		}
	})
	measure("list_runs_statements", func() {
		if _, err := store.ListRuns(ctx, "task_007", 25); err != nil {
			t.Fatalf("list runs: %v", err)
		}
	})

	p95 := func(check string, iterations int, fn func()) {
		samples := make([]time.Duration, 0, iterations)
		for i := 0; i < iterations; i++ {
			start := time.Now()
			fn()
			samples = append(samples, time.Since(start))
		}
		sort.Slice(samples, func(i, j int) bool { return samples[i] < samples[j] })
		perfutil.Emit(perfutil.Metric{
			Suite: "go", Area: "signals-sqlite", Check: check, Items: []string{"2"}, Status: "INFO",
			Value: float64(samples[int(float64(len(samples)-1)*0.95)].Microseconds()) / 1000.0, Unit: "ms_p95",
			Detail: fmt.Sprintf("iterations=%d rows_tasks=300 rows_runs=3000", iterations),
		})
	}
	p95("list_tasks_by_signal_ms_p95", 20, func() { _, _ = store.ListTasks(ctx, "gmail.new", true) })
	p95("list_runs_by_task_ms_p95", 30, func() { _, _ = store.ListRuns(ctx, "task_007", 25) })
}

func TestPerfSignalRecordRunStatements(t *testing.T) {
	store, counter := newCountingSignalStore(t)
	ctx := context.Background()
	counter.Reset()
	if err := store.RecordRun(ctx, SignalRunRecord{
		TaskID: "task_x", TaskName: "x", Signal: "gmail.new", Status: "success",
		DurationMs: 5, ExecutedAt: time.Now().UTC(),
	}); err != nil {
		t.Fatalf("record run: %v", err)
	}
	total := counter.Snapshot()["total"]
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "signals-sqlite", Check: "record_run_statements", Items: []string{"1", "9"},
		Status: "INFO", Value: float64(total), Unit: "statements",
	})
	if total != 1 {
		t.Errorf("RecordRun statements = %d, want 1", total)
	}
}
