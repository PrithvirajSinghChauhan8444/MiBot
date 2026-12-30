package store

import (
	"context"
	"fmt"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	"assistant/internal/perfutil"
	"assistant/src/scheduler/model"
)

func newCountingSchedulerStore(t *testing.T) (*SQLiteStore, *perfutil.Counter) {
	t.Helper()
	db, counter, err := perfutil.OpenCounting(filepath.Join(t.TempDir(), "scheduler.db"))
	if err != nil {
		t.Fatalf("open counting sqlite: %v", err)
	}
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	store, err := NewSQLiteStore(db)
	if err != nil {
		t.Fatalf("init scheduler store: %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })
	return store, counter
}

// seedSchedulerPerfData inserts 500 scheduled items and 5000 history records.
func seedSchedulerPerfData(t *testing.T, store *SQLiteStore) {
	t.Helper()
	ctx := context.Background()
	tx, err := store.db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatalf("begin seed tx: %v", err)
	}
	defer func() { _ = tx.Rollback() }()

	base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	itemStmt, err := tx.PrepareContext(ctx, `INSERT INTO scheduled_items (id, name, kind, trigger_type, event_name, status, next_run_at, snoozed_until, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		t.Fatalf("prepare item seed: %v", err)
	}
	defer itemStmt.Close()
	for i := 0; i < 500; i++ {
		status := string(model.StatusActive)
		switch i % 5 {
		case 3:
			status = string(model.StatusSnoozed)
		case 4:
			status = string(model.StatusPaused)
		}
		trigger := string(model.TriggerTime)
		eventName := ""
		if i%10 == 0 {
			trigger = string(model.TriggerEvent)
			eventName = "gmail_new"
		} else if i%25 == 0 {
			trigger = string(model.TriggerStartup)
			eventName = model.EventStartup
		}
		nextRun := base.Add(time.Duration(i) * time.Minute)
		var snoozed any
		if status == string(model.StatusSnoozed) {
			snoozed = base.Add(time.Duration(i) * time.Minute)
		}
		if _, err := itemStmt.ExecContext(ctx, fmt.Sprintf("item_%03d", i), fmt.Sprintf("Scheduled task %03d", i),
			string(model.KindSchedule), trigger, eventName, status, nextRun, snoozed, nextRun, nextRun); err != nil {
			t.Fatalf("seed item %d: %v", i, err)
		}
	}

	histStmt, err := tx.PrepareContext(ctx, `INSERT INTO scheduler_run_history (item_id, item_name, kind, status, notified, output_summary, duration_ms, executed_at) VALUES (?, ?, ?, ?, 1, 'ok', 25, ?)`)
	if err != nil {
		t.Fatalf("prepare history seed: %v", err)
	}
	defer histStmt.Close()
	for i := 0; i < 5000; i++ {
		itemID := fmt.Sprintf("item_%03d", i%500)
		if _, err := histStmt.ExecContext(ctx, itemID, "Scheduled task", string(model.KindSchedule), string(model.RunStatusSuccess), base.Add(time.Duration(i)*time.Second)); err != nil {
			t.Fatalf("seed history %d: %v", i, err)
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit seed: %v", err)
	}
}

func schedulerPlan(t *testing.T, store *SQLiteStore, check string, items []string, query string, args ...any) {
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
		Suite: "go", Area: "scheduler-sqlite", Check: check, Items: items, Status: status,
		Value: value, Unit: "full_scan",
		Detail: fmt.Sprintf("uses_index=%v temp_btree=%v plan=%s", usesIndex, tempBTree, strings.Join(plan, " ; ")),
	})
}

func TestPerfSchedulerQueryPlans(t *testing.T) {
	store, _ := newCountingSchedulerStore(t)
	seedSchedulerPerfData(t, store)

	itemCols := `id, name, status, kind, trigger_type, event_name, created_at, updated_at`
	schedulerPlan(t, store, "get_item_plan", []string{"2"},
		`SELECT `+scheduledItemColumns+` FROM scheduled_items WHERE id = ?;`, "item_007")
	schedulerPlan(t, store, "list_items_status_plan", []string{"2", "3"},
		`SELECT `+itemCols+` FROM scheduled_items WHERE status = ? ORDER BY created_at DESC;`, string(model.StatusActive))
	schedulerPlan(t, store, "list_items_no_filter_plan", []string{"2", "3"},
		`SELECT `+itemCols+` FROM scheduled_items ORDER BY created_at DESC;`)
	schedulerPlan(t, store, "list_event_items_plan", []string{"2"},
		`SELECT `+itemCols+` FROM scheduled_items WHERE status = ? AND ((trigger_type = ? AND event_name = ?) OR (trigger_type = ? AND ? = ?)) ORDER BY created_at ASC;`,
		string(model.StatusActive), string(model.TriggerEvent), "gmail_new", string(model.TriggerStartup), "gmail_new", model.EventStartup)
	schedulerPlan(t, store, "list_due_items_plan", []string{"2"},
		`SELECT `+itemCols+` FROM scheduled_items WHERE (status = ? AND next_run_at IS NOT NULL AND next_run_at <= ?) OR (status = ? AND snoozed_until IS NOT NULL AND snoozed_until <= ?) ORDER BY COALESCE(snoozed_until, next_run_at) ASC;`,
		string(model.StatusActive), time.Now().UTC(), string(model.StatusSnoozed), time.Now().UTC())
	schedulerPlan(t, store, "list_history_item_plan", []string{"2"},
		`SELECT id FROM scheduler_run_history WHERE item_id = ? ORDER BY id DESC LIMIT ?;`, "item_007", 25)
	schedulerPlan(t, store, "list_history_all_plan", []string{"2", "3"},
		`SELECT id FROM scheduler_run_history ORDER BY id DESC LIMIT ?;`, 25)
	schedulerPlan(t, store, "count_runs_plan", []string{"5"},
		`SELECT COUNT(*) FROM scheduler_run_history;`)
}

func TestPerfSchedulerQueryCountsAndLatency(t *testing.T) {
	store, counter := newCountingSchedulerStore(t)
	seedSchedulerPerfData(t, store)
	ctx := context.Background()

	measureStatements := func(check string, items []string, fn func()) {
		counter.Reset()
		fn()
		total := counter.Snapshot()["total"]
		perfutil.Emit(perfutil.Metric{
			Suite: "go", Area: "scheduler-sqlite", Check: check, Items: items, Status: "INFO",
			Value: float64(total), Unit: "statements",
		})
		if total != 1 {
			t.Errorf("%s used %d statements, want 1", check, total)
		}
	}
	measureStatements("list_items_statements", []string{"1"}, func() {
		if _, err := store.ListItems(ctx, model.ItemFilter{Status: model.StatusActive}); err != nil {
			t.Fatalf("list items: %v", err)
		}
	})
	measureStatements("list_due_items_statements", []string{"1"}, func() {
		if _, err := store.ListDueItems(ctx, time.Now().UTC()); err != nil {
			t.Fatalf("list due: %v", err)
		}
	})
	measureStatements("list_history_statements", []string{"1"}, func() {
		if _, err := store.ListHistory(ctx, "item_007", 25); err != nil {
			t.Fatalf("list history: %v", err)
		}
	})
	measureStatements("count_runs_statements", []string{"1", "5"}, func() {
		if _, err := store.CountRuns(ctx); err != nil {
			t.Fatalf("count runs: %v", err)
		}
	})

	p95 := func(check string, items []string, iterations int, fn func()) {
		samples := make([]time.Duration, 0, iterations)
		for i := 0; i < iterations; i++ {
			start := time.Now()
			fn()
			samples = append(samples, time.Since(start))
		}
		sort.Slice(samples, func(i, j int) bool { return samples[i] < samples[j] })
		p95dur := samples[int(float64(len(samples)-1)*0.95)]
		perfutil.Emit(perfutil.Metric{
			Suite: "go", Area: "scheduler-sqlite", Check: check, Items: items, Status: "INFO",
			Value: float64(p95dur.Microseconds()) / 1000.0, Unit: "ms_p95",
			Detail: fmt.Sprintf("iterations=%d rows_items=500 rows_history=5000", iterations),
		})
	}
	p95("list_items_status_ms_p95", []string{"2"}, 20, func() {
		_, _ = store.ListItems(ctx, model.ItemFilter{Status: model.StatusActive})
	})
	p95("list_due_items_ms_p95", []string{"2"}, 20, func() {
		_, _ = store.ListDueItems(ctx, time.Now().UTC())
	})
	p95("list_history_item_ms_p95", []string{"2"}, 30, func() {
		_, _ = store.ListHistory(ctx, "item_007", 25)
	})
	p95("count_runs_ms_p95", []string{"5"}, 20, func() {
		_, _ = store.CountRuns(ctx)
	})
}

func TestPerfSchedulerRunRecordStatements(t *testing.T) {
	store, counter := newCountingSchedulerStore(t)
	ctx := context.Background()
	counter.Reset()
	if err := store.RecordRun(ctx, model.RunRecord{
		ItemID: "item_x", ItemName: "x", Kind: model.KindSchedule,
		Status: model.RunStatusSuccess, ExecutedAt: time.Now().UTC(),
	}); err != nil {
		t.Fatalf("record run: %v", err)
	}
	total := counter.Snapshot()["total"]
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "scheduler-sqlite", Check: "record_run_statements", Items: []string{"1", "9"},
		Status: "INFO", Value: float64(total), Unit: "statements",
	})
	if total != 1 {
		t.Errorf("RecordRun statements = %d, want 1", total)
	}
}
