package gateway

import (
	"context"
	"testing"
	"time"

	"assistant/internal/perfutil"
)

func TestPerfSessionLoggerBatchedSync(t *testing.T) {
	logger, err := NewSessionFileLogger(t.TempDir())
	if err != nil {
		t.Fatalf("NewSessionFileLogger: %v", err)
	}
	defer func() { _ = logger.Close() }()

	ctx := context.Background()
	for i := 0; i < 100; i++ {
		logger.OnEvent(ctx, OutboundEvent{
			SessionID: "sess-perf-log",
			TurnID:    "turn_1",
			Type:      EventStatusUpdate,
			StatusMsg: "working",
			Timestamp: time.Now().UTC(),
		})
	}
	logger.OnEvent(ctx, OutboundEvent{
		SessionID: "sess-perf-log",
		TurnID:    "turn_1",
		Type:      EventTurnComplete,
		Timestamp: time.Now().UTC(),
	})

	logger.mu.Lock()
	syncs := logger.syncCount
	logger.mu.Unlock()
	status := "PASS"
	if syncs > 3 {
		status = "WARN"
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gateway-logger", Check: "session_logger_syncs_per_100_events",
		Items: []string{"24", "30"}, Status: status, Value: float64(syncs), Unit: "fsyncs",
		Detail: "101 events (100 status updates + terminal turn complete) with 2s batched fsync interval",
	})
	if syncs > 3 {
		t.Errorf("sync calls = %d, want <= 3 batched syncs", syncs)
	}
}
