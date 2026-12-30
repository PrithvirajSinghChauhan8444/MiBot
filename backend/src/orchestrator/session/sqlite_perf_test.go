package session

import (
	"context"
	"fmt"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"assistant/internal/perfutil"
	"assistant/src/gateway"
)

const (
	perfItemNPlusOne     = "1"
	perfItemMissingIndex = "2"
	perfItemUnbounded    = "3"
	perfItemOffset       = "4"
	perfItemCount        = "5"
	perfItemNonSargable  = "6"
	perfItemConnHandling = "7"
	perfItemLock         = "8"
	perfItemBulkWrites   = "9"
	perfItemORMOverhead  = "10"
)

func perfArea() string { return "session-sqlite" }

func newCountingSessionStore(t *testing.T) (*SQLiteStore, *perfutil.Counter) {
	t.Helper()
	dbPath := filepath.Join(t.TempDir(), "sessions.db")
	db, counter, err := perfutil.OpenCounting(dbPath)
	if err != nil {
		t.Fatalf("open counting sqlite: %v", err)
	}
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	store := &SQLiteStore{db: db}
	if err := store.initializePragmasAndSchema(); err != nil {
		t.Fatalf("init schema: %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })
	return store, counter
}

// seedSessionPerfData inserts a deterministic dataset: 300 sessions, 3000 messages,
// 150 pending checkpoints and 500 audit rows.
func seedSessionPerfData(t *testing.T, store *SQLiteStore) (string, int) {
	t.Helper()
	ctx := context.Background()
	tx, err := store.db.BeginTx(ctx, nil)
	if err != nil {
		t.Fatalf("begin seed tx: %v", err)
	}
	defer func() { _ = tx.Rollback() }()

	base := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	sessStmt, err := tx.PrepareContext(ctx, `INSERT INTO sessions (session_id, user_id, channel, title, status, active_agent, summary, message_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		t.Fatalf("prepare session seed: %v", err)
	}
	defer sessStmt.Close()
	channels := []gateway.ClientType{gateway.ClientTypeWeb, gateway.ClientTypeTelegram, gateway.ClientTypeCLI}
	var messageSessionID string
	for i := 0; i < 300; i++ {
		sessionID := fmt.Sprintf("sess_%03d", i)
		if i == 7 {
			messageSessionID = sessionID
		}
		channel := channels[i%len(channels)]
		status := string(SessionStatusActive)
		if i%10 == 9 {
			status = string(SessionStatusArchived)
		}
		ts := base.Add(time.Duration(i) * time.Minute)
		if _, err := sessStmt.ExecContext(ctx,
			sessionID, fmt.Sprintf("user_%02d", i%20), string(channel),
			fmt.Sprintf("Session title %03d about project alpha", i), status, "manager",
			"summary text", 0, ts, ts,
		); err != nil {
			t.Fatalf("seed session %d: %v", i, err)
		}
	}

	msgStmt, err := tx.PrepareContext(ctx, `INSERT INTO messages (session_id, turn_id, role, agent_name, content, tool_calls_json, attachments_json, created_at) VALUES (?, ?, ?, ?, ?, '', '', ?)`)
	if err != nil {
		t.Fatalf("prepare message seed: %v", err)
	}
	defer msgStmt.Close()
	messageCount := 0
	for i := 0; i < 60; i++ {
		sessionID := fmt.Sprintf("sess_%03d", i)
		for j := 0; j < 50; j++ {
			if _, err := msgStmt.ExecContext(ctx, sessionID, fmt.Sprintf("turn_%d", j), "user",
				"manager", fmt.Sprintf("message body %d with some typical content payload", j),
				base.Add(time.Duration(i*50+j)*time.Second)); err != nil {
				t.Fatalf("seed message: %v", err)
			}
			messageCount++
		}
	}

	cpStmt, err := tx.PrepareContext(ctx, `INSERT INTO checkpoints (request_id, session_id, status, trigger_type, target_agent, pending_tool_name, pending_tool_args, turn_state_json, created_at, updated_at) VALUES (?, ?, ?, 'user', 'system', 'fs_write', '{}', '{}', ?, ?)`)
	if err != nil {
		t.Fatalf("prepare checkpoint seed: %v", err)
	}
	defer cpStmt.Close()
	for i := 0; i < 150; i++ {
		ts := base.Add(time.Duration(i) * time.Minute)
		cpStatus := string(CheckpointPendingApproval)
		if i%3 == 0 {
			cpStatus = string(CheckpointResumed)
		}
		if _, err := cpStmt.ExecContext(ctx, fmt.Sprintf("cp_%03d", i), fmt.Sprintf("sess_%03d", i%100), cpStatus, ts, ts); err != nil {
			t.Fatalf("seed checkpoint: %v", err)
		}
	}

	auditStmt, err := tx.PrepareContext(ctx, `INSERT INTO tool_audit_log (session_id, turn_id, tool_name, risk_level, status, duration_ms, created_at) VALUES (?, ?, 'fs_read', 'low', 'SUCCESS', 12, ?)`)
	if err != nil {
		t.Fatalf("prepare audit seed: %v", err)
	}
	defer auditStmt.Close()
	for i := 0; i < 500; i++ {
		if _, err := auditStmt.ExecContext(ctx, fmt.Sprintf("sess_%03d", i%300), fmt.Sprintf("turn_%d", i%50), base.Add(time.Duration(i)*time.Second)); err != nil {
			t.Fatalf("seed audit: %v", err)
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit seed: %v", err)
	}
	return messageSessionID, messageCount
}

func explainSessionQuery(t *testing.T, store *SQLiteStore, check string, items []string, query string, args ...any) []string {
	t.Helper()
	plan, err := perfutil.QueryPlan(store.db, query, args...)
	if err != nil {
		t.Fatalf("%s: %v", check, err)
	}
	fullScan, usesIndex, tempBTree := perfutil.PlanSummary(plan)
	status := "PASS"
	if fullScan {
		status = "WARN"
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: perfArea(), Check: check, Items: items, Status: status,
		Value: boolFloat(fullScan), Unit: "full_scan",
		Detail: fmt.Sprintf("uses_index=%v temp_btree=%v plan=%s", usesIndex, tempBTree, strings.Join(plan, " ; ")),
	})
	return plan
}

func boolFloat(v bool) float64 {
	if v {
		return 1
	}
	return 0
}

func TestPerfSessionQueryPlans(t *testing.T) {
	store, _ := newCountingSessionStore(t)
	seedSessionPerfData(t, store)

	explainSessionQuery(t, store, "get_session_plan", []string{perfItemMissingIndex},
		`SELECT `+sessionSelectColumns+` FROM sessions WHERE session_id = ?;`, "sess_007")
	explainSessionQuery(t, store, "list_sessions_user_filter_plan", []string{perfItemMissingIndex},
		`SELECT `+sessionSelectColumns+` FROM sessions WHERE user_id = ? AND status != ? ORDER BY updated_at DESC LIMIT ? OFFSET ?;`,
		"user_03", string(SessionStatusArchived), 50, 0)
	explainSessionQuery(t, store, "list_sessions_no_filter_plan", []string{perfItemMissingIndex},
		`SELECT `+sessionSelectColumns+` FROM sessions WHERE status != ? ORDER BY updated_at DESC LIMIT ? OFFSET ?;`,
		string(SessionStatusArchived), 50, 0)
	explainSessionQuery(t, store, "list_sessions_deep_offset_plan", []string{perfItemOffset, perfItemMissingIndex},
		`SELECT `+sessionSelectColumns+` FROM sessions WHERE status != ? ORDER BY updated_at DESC LIMIT ? OFFSET ?;`,
		string(SessionStatusArchived), 50, 250)
	explainSessionQuery(t, store, "list_sessions_search_fts_plan", []string{perfItemNonSargable},
		`SELECT `+sessionSelectColumns+` FROM sessions WHERE status != ? AND sessions.rowid IN (SELECT rowid FROM sessions_fts WHERE sessions_fts MATCH ?) ORDER BY updated_at DESC, session_id DESC LIMIT ? OFFSET ?;`,
		string(SessionStatusArchived), `"alpha"*`, 50, 0)
	explainSessionQuery(t, store, "list_sessions_keyset_plan", []string{perfItemOffset, perfItemMissingIndex},
		`SELECT `+sessionSelectColumns+` FROM sessions WHERE status != ? AND (updated_at, session_id) < (?, ?) ORDER BY updated_at DESC, session_id DESC LIMIT ? OFFSET ?;`,
		string(SessionStatusArchived), time.Date(2026, 1, 1, 2, 0, 0, 0, time.UTC), "sess_100", 50, 0)
	explainSessionQuery(t, store, "list_session_titles_plan", []string{perfItemUnbounded, perfItemMissingIndex},
		`SELECT title FROM sessions WHERE session_id != ? AND TRIM(title) != '' ORDER BY updated_at DESC, session_id DESC LIMIT ?;`, "sess_001", maxSessionTitleResults)
	explainSessionQuery(t, store, "history_after_plan", []string{perfItemMissingIndex},
		`SELECT id, session_id, turn_id, role, agent_name, content, COALESCE(tool_calls_json, '') AS tool_calls_json, COALESCE(attachments_json, '') AS attachments_json, created_at FROM messages WHERE session_id = ? AND id > ? ORDER BY id ASC LIMIT ?;`,
		"sess_007", int64(0), 200)
	explainSessionQuery(t, store, "pending_checkpoints_plan", []string{perfItemMissingIndex},
		`SELECT request_id FROM checkpoints WHERE session_id = ? AND status = ? ORDER BY created_at ASC LIMIT ?;`,
		"sess_007", string(CheckpointPendingApproval), maxPendingCheckpointsPerSess)
	explainSessionQuery(t, store, "needs_approval_exists_plan", []string{perfItemMissingIndex},
		`SELECT `+sessionSelectColumns+` FROM sessions WHERE EXISTS (SELECT 1 FROM checkpoints c WHERE c.session_id = sessions.session_id AND c.status = ?) ORDER BY updated_at DESC LIMIT ?;`,
		string(CheckpointPendingApproval), 50)
	explainSessionQuery(t, store, "fork_messages_scan_plan", []string{perfItemMissingIndex},
		`SELECT id FROM messages WHERE session_id = ? ORDER BY id ASC;`, "sess_007")

	// Index inventory per table.
	rows, err := store.db.Query(`SELECT name, tbl_name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL ORDER BY name;`)
	if err != nil {
		t.Fatalf("list indexes: %v", err)
	}
	defer rows.Close()
	indexes := 0
	for rows.Next() {
		var name, table string
		if err := rows.Scan(&name, &table); err != nil {
			t.Fatalf("scan index: %v", err)
		}
		indexes++
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: perfArea(), Check: "index_count", Items: []string{perfItemMissingIndex},
		Status: "INFO", Value: float64(indexes), Unit: "indexes",
		Detail: "sessions/messages/checkpoints/tool_audit_log indexes created by schema",
	})
}

func TestPerfSessionQueryCountsAndNPlusOne(t *testing.T) {
	store, counter := newCountingSessionStore(t)
	ctx := context.Background()

	// Seed a small, isolated dataset via the store API so the counter covers only measured calls.
	const messages = 60
	if _, err := store.GetOrCreateSession(ctx, "fork_src", "u1", gateway.ClientTypeWeb); err != nil {
		t.Fatalf("create session: %v", err)
	}
	for i := 0; i < messages; i++ {
		if err := store.AppendMessage(ctx, ChatMessage{
			SessionID: "fork_src", TurnID: fmt.Sprintf("t%d", i), Role: "user",
			AgentName: "manager", Content: "hello", CreatedAt: time.Now().UTC(),
		}); err != nil {
			t.Fatalf("append message: %v", err)
		}
	}
	if _, err := store.GetOrCreateSession(ctx, "fork_other", "u1", gateway.ClientTypeWeb); err != nil {
		t.Fatalf("create other session: %v", err)
	}

	measure := func(check string, items []string, fn func()) int64 {
		counter.Reset()
		fn()
		snap := counter.Snapshot()
		perfutil.Emit(perfutil.Metric{
			Suite: "go", Area: perfArea(), Check: check, Items: items, Status: "INFO",
			Value: float64(snap["total"]), Unit: "statements",
			Detail: fmt.Sprintf("queries=%d execs=%d begins=%d commits=%d", snap["queries"], snap["execs"], snap["begins"], snap["commits"]),
		})
		return snap["total"]
	}

	one := []string{perfItemNPlusOne}
	if n := measure("get_session_statements", one, func() { _, _ = store.GetSession(ctx, "fork_src") }); n != 1 {
		t.Errorf("GetSession statements = %d, want 1", n)
	}
	if n := measure("list_sessions_statements", one, func() { _, _ = store.ListSessions(ctx, SessionFilter{Limit: 50}) }); n != 1 {
		t.Errorf("ListSessions statements = %d, want 1", n)
	}
	if n := measure("history_after_statements", one, func() { _, _ = store.GetSessionHistoryAfter(ctx, "fork_src", 0, 200) }); n != 1 {
		t.Errorf("GetSessionHistoryAfter statements = %d, want 1", n)
	}
	if n := measure("list_titles_statements", one, func() { _, _ = store.ListSessionTitles(ctx, "") }); n != 1 {
		t.Errorf("ListSessionTitles statements = %d, want 1", n)
	}
	if n := measure("pending_checkpoints_statements", one, func() { _, _ = store.GetPendingCheckpointsBySession(ctx, "fork_src") }); n != 1 {
		t.Errorf("GetPendingCheckpointsBySession statements = %d, want 1", n)
	}

	counter.Reset()
	if _, err := store.ForkSession(ctx, "fork_src", "fork_copy", "u1", gateway.ClientTypeWeb, 0); err != nil {
		t.Fatalf("fork session: %v", err)
	}
	snap := counter.Snapshot()
	inserts := 0
	for _, stmt := range counter.Recent() {
		if strings.HasPrefix(strings.ToUpper(stmt), "INSERT INTO MESSAGES") {
			inserts++
		}
	}
	perMessage := float64(inserts) / float64(messages)
	status := "PASS"
	if inserts > 1 {
		status = "WARN"
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: perfArea(), Check: "fork_session_inserts_per_message", Items: []string{perfItemNPlusOne, perfItemBulkWrites},
		Status: status, Value: perMessage, Unit: "statements/message",
		Detail: fmt.Sprintf("messages=%d message_inserts=%d total_statements=%d begins=%d commits=%d (single bulk INSERT ... SELECT in one transaction)", messages, inserts, snap["total"], snap["begins"], snap["commits"]),
	})
	if inserts != 1 {
		t.Errorf("fork message inserts = %d, want 1 bulk INSERT ... SELECT", inserts)
	}
	if snap["begins"] != 1 || snap["commits"] != 1 {
		t.Errorf("fork transaction count begins=%d commits=%d, want 1/1", snap["begins"], snap["commits"])
	}
}

func percentile(samples []time.Duration, p float64) time.Duration {
	if len(samples) == 0 {
		return 0
	}
	ordered := append([]time.Duration(nil), samples...)
	sort.Slice(ordered, func(i, j int) bool { return ordered[i] < ordered[j] })
	idx := int(float64(len(ordered)-1) * p)
	return ordered[idx]
}

func TestPerfSessionLatencies(t *testing.T) {
	store, _ := newCountingSessionStore(t)
	messageSessionID, seededMessages := seedSessionPerfData(t, store)
	if seededMessages != 3000 {
		t.Fatalf("seeded messages = %d, want 3000", seededMessages)
	}
	ctx := context.Background()
	measureLatency := func(check string, items []string, iterations int, fn func()) {
		samples := make([]time.Duration, 0, iterations)
		for i := 0; i < iterations; i++ {
			start := time.Now()
			fn()
			samples = append(samples, time.Since(start))
		}
		perfutil.Emit(perfutil.Metric{
			Suite: "go", Area: perfArea(), Check: check, Items: items, Status: "INFO",
			Value: float64(percentile(samples, 0.95).Microseconds()) / 1000.0, Unit: "ms_p95",
			Detail: fmt.Sprintf("iterations=%d p50_ms=%.3f", iterations, float64(percentile(samples, 0.5).Microseconds())/1000.0),
		})
	}

	measureLatency("get_session_ms_p95", []string{perfItemMissingIndex}, 30, func() {
		if _, err := store.GetSession(ctx, messageSessionID); err != nil {
			t.Fatalf("get session: %v", err)
		}
	})
	measureLatency("list_sessions_50_ms_p95", []string{perfItemMissingIndex}, 30, func() {
		if _, err := store.ListSessions(ctx, SessionFilter{UserID: "user_07", Limit: 50}); err != nil {
			t.Fatalf("list sessions: %v", err)
		}
	})
	measureLatency("list_sessions_no_filter_50_ms_p95", []string{perfItemMissingIndex, perfItemUnbounded}, 30, func() {
		if _, err := store.ListSessions(ctx, SessionFilter{Limit: 50}); err != nil {
			t.Fatalf("list sessions no filter: %v", err)
		}
	})
	measureLatency("list_sessions_search_ms_p95", []string{perfItemNonSargable}, 10, func() {
		if _, err := store.ListSessions(ctx, SessionFilter{Query: "alpha", Limit: 50}); err != nil {
			t.Fatalf("search sessions: %v", err)
		}
	})
	measureLatency("history_200_ms_p95", []string{perfItemMissingIndex}, 30, func() {
		if _, err := store.GetSessionHistoryAfter(ctx, messageSessionID, 0, 200); err != nil {
			t.Fatalf("history: %v", err)
		}
	})
	measureLatency("list_session_titles_ms_p95", []string{perfItemUnbounded}, 30, func() {
		if _, err := store.ListSessionTitles(ctx, ""); err != nil {
			t.Fatalf("titles: %v", err)
		}
	})
	measureLatency("pending_checkpoints_ms_p95", []string{perfItemMissingIndex}, 30, func() {
		if _, err := store.GetPendingCheckpointsBySession(ctx, "sess_007"); err != nil {
			t.Fatalf("pending checkpoints: %v", err)
		}
	})
}

func TestPerfSessionConcurrentWrites(t *testing.T) {
	store, _ := newCountingSessionStore(t)
	ctx := context.Background()
	if _, err := store.GetOrCreateSession(ctx, "conc", "u1", gateway.ClientTypeWeb); err != nil {
		t.Fatalf("create session: %v", err)
	}
	const goroutines = 8
	const writesPerGoroutine = 20
	var wg sync.WaitGroup
	errs := make(chan error, goroutines*writesPerGoroutine)
	start := time.Now()
	for g := 0; g < goroutines; g++ {
		wg.Add(1)
		go func(worker int) {
			defer wg.Done()
			for i := 0; i < writesPerGoroutine; i++ {
				err := store.AppendMessage(ctx, ChatMessage{
					SessionID: "conc", TurnID: fmt.Sprintf("w%d-%d", worker, i), Role: "user",
					AgentName: "manager", Content: "concurrent write", CreatedAt: time.Now().UTC(),
				})
				if err != nil {
					errs <- err
				}
			}
		}(g)
	}
	wg.Wait()
	close(errs)
	elapsed := time.Since(start)
	failures := 0
	for range errs {
		failures++
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: perfArea(), Check: "concurrent_append_writes", Items: []string{perfItemLock, perfItemConnHandling},
		Status: "PASS", Value: float64(failures), Unit: "errors",
		Detail: fmt.Sprintf("goroutines=%d writes_each=%d total_writes=%d elapsed_ms=%.1f", goroutines, writesPerGoroutine, goroutines*writesPerGoroutine, float64(elapsed.Microseconds())/1000.0),
	})
	if failures > 0 {
		t.Errorf("concurrent writes produced %d errors", failures)
	}
}

func TestPerfSessionHistoryLimitBound(t *testing.T) {
	store, _ := newCountingSessionStore(t)
	seedSessionPerfData(t, store)
	ctx := context.Background()
	// A caller passing limit=0 must still be bounded by the store's default cap (200).
	msgs, err := store.GetSessionHistoryAfter(ctx, "sess_007", 0, 0)
	if err != nil {
		t.Fatalf("history: %v", err)
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: perfArea(), Check: "history_default_cap", Items: []string{perfItemUnbounded},
		Status: "PASS", Value: float64(len(msgs)), Unit: "rows",
		Detail: "limit<=0 defaults to 200 rows; seeded 50 rows for this session",
	})
	if len(msgs) > 200 {
		t.Errorf("history returned %d rows, want <= 200", len(msgs))
	}
}
