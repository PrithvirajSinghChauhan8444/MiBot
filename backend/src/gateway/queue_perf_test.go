package gateway

import (
	"context"
	"errors"
	"fmt"
	"sort"
	"sync"
	"testing"
	"time"

	"assistant/internal/perfutil"
)

func TestPerfQueueEnqueueLatencyAndBacklogBound(t *testing.T) {
	pq := NewPriorityTurnQueue(func(ctx context.Context, req InboundTurnRequest, ch chan OutboundEvent) {
		close(ch)
	})

	const backlog = 1000
	accepted := 0
	rejected := 0
	start := time.Now()
	for i := 0; i < backlog; i++ {
		if _, err := pq.Enqueue(context.Background(), InboundTurnRequest{
			SessionID: fmt.Sprintf("sess_%d", i),
			TraceID:   fmt.Sprintf("trace_%d", i),
			Prompt:    "queued",
		}, PriorityAutonomous); err != nil {
			if !errors.Is(err, ErrQueueFull) {
				t.Fatalf("enqueue %d unexpected error: %v", i, err)
			}
			rejected++
			continue
		}
		accepted++
	}
	elapsed := time.Since(start)
	stats := pq.Stats()
	cap := DefaultQueueConfig().MaxPendingAutonomous
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gateway-queue", Check: "enqueue_backlog_accepted", Items: []string{"22", "33"},
		Status: "PASS", Value: float64(accepted), Unit: "pending_turns",
		Detail: fmt.Sprintf("bounded autonomous lane capacity=%d; accepted=%d rejected=%d", cap, accepted, rejected),
	})
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gateway-queue", Check: "enqueue_backlog_rejected", Items: []string{"22", "33"},
		Status: "PASS", Value: float64(rejected), Unit: "rejected_turns",
		Detail: fmt.Sprintf("ErrQueueFull returned after capacity=%d; stats_rejected=%d", cap, stats.RejectedAutonomous),
	})
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gateway-queue", Check: "enqueue_1000_ms", Items: []string{"22"},
		Status: "INFO", Value: float64(elapsed.Microseconds()) / 1000.0, Unit: "ms",
		Detail: fmt.Sprintf("avg_us_per_attempt=%.2f", float64(elapsed.Microseconds())/float64(backlog)),
	})
	if accepted != cap {
		t.Errorf("accepted turns = %d, want capacity %d", accepted, cap)
	}
	if rejected != backlog-cap {
		t.Errorf("rejected turns = %d, want %d", rejected, backlog-cap)
	}
	if stats.PendingAutonomous != cap || stats.RejectedAutonomous != int64(rejected) {
		t.Errorf("stats = %+v, want pending=%d rejected=%d", stats, cap, rejected)
	}
}

func TestPerfQueueInteractiveHeadOfLineBlocking(t *testing.T) {
	interactiveStarted := make(chan struct{})
	release := make(chan struct{})
	pq := NewPriorityTurnQueue(func(ctx context.Context, req InboundTurnRequest, ch chan OutboundEvent) {
		if req.Prompt == "slow" {
			close(interactiveStarted)
			select {
			case <-release:
			case <-ctx.Done():
			}
		}
		ch <- OutboundEvent{SessionID: req.SessionID, TraceID: req.TraceID, Type: EventTurnComplete}
		close(ch)
	})
	rootCtx, cancel := context.WithCancel(context.Background())
	defer cancel()
	pq.Start(rootCtx)
	defer pq.Stop()

	slowCh, err := pq.Enqueue(context.Background(), InboundTurnRequest{SessionID: "s1", TraceID: "t1", Prompt: "slow"}, PriorityInteractive)
	if err != nil {
		t.Fatalf("enqueue slow: %v", err)
	}
	<-interactiveStarted

	fastStart := time.Now()
	fastCh, err := pq.Enqueue(context.Background(), InboundTurnRequest{SessionID: "s2", TraceID: "t2", Prompt: "fast"}, PriorityInteractive)
	if err != nil {
		t.Fatalf("enqueue fast: %v", err)
	}

	autoStart := time.Now()
	autoCh, err := pq.Enqueue(context.Background(), InboundTurnRequest{SessionID: "auto", TraceID: "t3", Prompt: "auto"}, PriorityAutonomous)
	if err != nil {
		t.Fatalf("enqueue autonomous: %v", err)
	}
	select {
	case <-autoCh:
	case <-time.After(2 * time.Second):
		t.Fatal("autonomous turn blocked behind interactive lane")
	}
	autoWait := time.Since(autoStart)
	for range autoCh {
	}

	var fastWait time.Duration
	completedWhileSlowActive := false
	select {
	case _, ok := <-fastCh:
		if ok {
			completedWhileSlowActive = true
			fastWait = time.Since(fastStart)
		}
	case <-time.After(500 * time.Millisecond):
	}
	close(release)
	select {
	case <-slowCh:
	case <-time.After(2 * time.Second):
		t.Fatal("slow interactive turn never completed after release")
	}
	for range fastCh {
	}
	for range slowCh {
	}
	waited := fastWait
	if !completedWhileSlowActive {
		waited = time.Since(fastStart)
	}

	holStatus := "PASS"
	if !completedWhileSlowActive || waited > 100*time.Millisecond {
		holStatus = "WARN"
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gateway-queue", Check: "interactive_lane_hol_wait", Items: []string{"21"},
		Status: holStatus, Value: float64(waited.Microseconds()) / 1000.0, Unit: "ms",
		Detail: fmt.Sprintf("completed_while_slow_active=%v workers=%d", completedWhileSlowActive, DefaultQueueConfig().InteractiveWorkers),
	})
	if !completedWhileSlowActive {
		t.Errorf("fast interactive turn for another session was blocked behind slow turn")
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gateway-queue", Check: "autonomous_lane_wait", Items: []string{"21"},
		Status: "PASS", Value: float64(autoWait.Microseconds()) / 1000.0, Unit: "ms",
		Detail: fmt.Sprintf("interactive_wait_ms=%.3f auto_wait_ms=%.3f", float64(waited.Microseconds())/1000.0, float64(autoWait.Microseconds())/1000.0),
	})
}

func TestPerfQueueAutonomousThroughput(t *testing.T) {
	pq := NewPriorityTurnQueue(func(ctx context.Context, req InboundTurnRequest, ch chan OutboundEvent) {
		time.Sleep(10 * time.Millisecond)
		ch <- OutboundEvent{SessionID: req.SessionID, TraceID: req.TraceID, Type: EventTurnComplete}
		close(ch)
	})
	rootCtx, cancel := context.WithCancel(context.Background())
	defer cancel()
	pq.Start(rootCtx)
	defer pq.Stop()

	const turns = 20
	var wg sync.WaitGroup
	waits := make([]time.Duration, turns)
	start := time.Now()
	for i := 0; i < turns; i++ {
		ch, err := pq.Enqueue(context.Background(), InboundTurnRequest{
			SessionID: fmt.Sprintf("auto_%d", i),
			TraceID:   fmt.Sprintf("auto_trace_%d", i),
			Prompt:    "work",
		}, PriorityAutonomous)
		if err != nil {
			t.Fatalf("enqueue autonomous %d: %v", i, err)
		}
		wg.Add(1)
		go func(idx int, events <-chan OutboundEvent) {
			defer wg.Done()
			for range events {
			}
			waits[idx] = time.Since(start)
		}(i, ch)
	}
	wg.Wait()
	elapsed := time.Since(start)
	sort.Slice(waits, func(i, j int) bool { return waits[i] < waits[j] })
	throughput := float64(turns) / elapsed.Seconds()
	status := "PASS"
	if elapsed > 150*time.Millisecond {
		status = "WARN"
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gateway-queue", Check: "autonomous_throughput", Items: []string{"12", "21"},
		Status: status, Value: throughput, Unit: "turns/sec",
		Detail: fmt.Sprintf("turns=%d each_sleep=10ms total_elapsed_ms=%.2f serial_baseline_ms=200 (single autonomous worker => head-of-line)", turns, float64(elapsed.Microseconds())/1000.0),
	})
	if len(waits) != turns {
		t.Fatalf("completed turns = %d, want %d", len(waits), turns)
	}
}
