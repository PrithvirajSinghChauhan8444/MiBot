package web

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"assistant/src/telemetry"
)

const (
	defaultMetricsTurnsLimit = 50
	maxMetricsTurnsLimit     = 500
)

// MetricsQuery is the narrow query contract consumed by the web metrics API.
type MetricsQuery interface {
	LiveTurns() []telemetry.LiveTurnMetrics
	RecentTurns(limit int) ([]telemetry.TurnSummary, error)
}

// SetMetricsService injects the telemetry query service at the composition root.
func (a *WebAdapter) SetMetricsService(service MetricsQuery) {
	a.metricsSvc = service
}

// OperationsQuery optionally exposes live operation metrics from a metrics service.
type OperationsQuery interface {
	Operations() telemetry.OperationsSnapshot
}

func (a *WebAdapter) registerMetricsRoutes() {
	a.mux.HandleFunc("/api/metrics/live", a.handleMetricsLive)
	a.mux.HandleFunc("/api/metrics/turns", a.handleMetricsTurns)
	a.mux.HandleFunc("/api/metrics/operations", a.handleMetricsOperations)
}

func (a *WebAdapter) handleMetricsLive(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	turns := []telemetry.LiveTurnMetrics{}
	if a.metricsSvc != nil {
		if live := a.metricsSvc.LiveTurns(); live != nil {
			turns = live
		}
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"turns": turns,
		"count": len(turns),
	})
}

func (a *WebAdapter) handleMetricsTurns(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	limit, err := parseMetricsLimit(r.URL.Query().Get("limit"))
	if err != nil {
		writeAPIError(w, http.StatusBadRequest, "invalid_limit", err.Error())
		return
	}
	turns := []telemetry.TurnSummary{}
	if a.metricsSvc != nil {
		recent, queryErr := a.metricsSvc.RecentTurns(limit)
		if queryErr != nil {
			writeAPIError(w, http.StatusInternalServerError, "metrics_query_failed", queryErr.Error())
			return
		}
		if recent != nil {
			turns = recent
		}
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"turns": turns,
		"limit": limit,
	})
}

func (a *WebAdapter) handleMetricsOperations(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var snapshot telemetry.OperationsSnapshot
	if provider, ok := a.metricsSvc.(OperationsQuery); ok {
		snapshot = provider.Operations()
	} else {
		empty := telemetry.NewOperationMetrics(telemetry.SystemClock{})
		snapshot = empty.Snapshot()
	}
	if snapshot.Categories == nil {
		snapshot.Categories = map[string]telemetry.OperationCategoryStats{}
	}
	if snapshot.CapturedAt == "" {
		snapshot.CapturedAt = time.Now().UTC().Format(time.RFC3339)
	}
	if snapshot.Scope == "" {
		snapshot.Scope = "live_process_snapshot"
	}
	writeJSON(w, http.StatusOK, snapshot)
}

func parseMetricsLimit(raw string) (int, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return defaultMetricsTurnsLimit, nil
	}
	limit, err := strconv.Atoi(trimmed)
	if err != nil {
		return 0, fmt.Errorf("limit must be an integer between 1 and %d", maxMetricsTurnsLimit)
	}
	if limit < 1 || limit > maxMetricsTurnsLimit {
		return 0, fmt.Errorf("limit must be between 1 and %d", maxMetricsTurnsLimit)
	}
	return limit, nil
}
