package telemetry

import (
	"sort"
	"strings"
	"sync"
	"time"
)

// OperationStatus classifies a measured operation outcome.
const (
	OperationStatusOK        = "ok"
	OperationStatusError     = "error"
	OperationStatusCancelled = "cancelled"
)

// DefaultOperationCategories are always exposed (with zero counts) in live metrics.
var DefaultOperationCategories = []string{
	"memory", "agent", "tool", "mcp", "read", "write", "db_update", "model",
}

const (
	operationSampleCap = 512
	pipelineHistoryCap = 100
)

// OperationEvent is one measured separate-call operation.
type OperationEvent struct {
	Categories []string
	Name       string
	Operation  string
	Status     string
	DurationMs int64
	Bytes      int64
	TraceID    string
	TurnID     string
	SessionID  string
}

// OperationStat aggregates one named operation inside a category.
type OperationStat struct {
	Name            string  `json:"name"`
	Operation       string  `json:"operation"`
	Count           int64   `json:"count"`
	Errors          int64   `json:"errors"`
	Cancelled       int64   `json:"cancelled"`
	Active          int64   `json:"active"`
	TotalDurationMs float64 `json:"total_duration_ms"`
	AvgDurationMs   float64 `json:"avg_duration_ms"`
	P95DurationMs   int64   `json:"p95_duration_ms"`
	LastDurationMs  int64   `json:"last_duration_ms"`
	LastStatus      string  `json:"last_status"`
	LastAt          string  `json:"last_at,omitempty"`
	RequestsPerMin  float64 `json:"requests_per_minute"`
	Bytes           int64   `json:"bytes"`
}

// OperationCategoryStats aggregates all separate-call operations for one category.
type OperationCategoryStats struct {
	Key             string          `json:"key"`
	Count           int64           `json:"count"`
	Errors          int64           `json:"errors"`
	Cancelled       int64           `json:"cancelled"`
	Active          int64           `json:"active"`
	TotalDurationMs float64         `json:"total_duration_ms"`
	AvgDurationMs   float64         `json:"avg_duration_ms"`
	P95DurationMs   int64           `json:"p95_duration_ms"`
	LastDurationMs  int64           `json:"last_duration_ms"`
	LastStatus      string          `json:"last_status"`
	LastAt          string          `json:"last_at,omitempty"`
	RequestsPerMin  float64         `json:"requests_per_minute"`
	Bytes           int64           `json:"bytes"`
	Operations      []OperationStat `json:"operations"`
}

// PipelineCategoryMetrics is one category's contribution to a complete turn pipeline.
type PipelineCategoryMetrics struct {
	Count      int   `json:"count"`
	Errors     int   `json:"errors"`
	DurationMs int64 `json:"duration_ms"`
}

// PipelineSnapshot is the measured operation breakdown for one complete turn.
type PipelineSnapshot struct {
	TraceID       string                             `json:"trace_id"`
	TurnID        string                             `json:"turn_id"`
	SessionID     string                             `json:"session_id"`
	Route         string                             `json:"route"`
	Status        string                             `json:"status"`
	FinishedAt    string                             `json:"finished_at"`
	TotalMs       int64                              `json:"total_ms"`
	QueueWaitMs   int64                              `json:"queue_wait_ms"`
	PlanningMs    int64                              `json:"planning_ms"`
	ExecutionMs   int64                              `json:"execution_ms"`
	FirstStatusMs int64                              `json:"first_status_ms"`
	TTFTMs        int64                              `json:"ttft_ms"`
	Categories    map[string]PipelineCategoryMetrics `json:"categories"`
}

// PipelineSummary aggregates complete turn pipeline metrics.
type PipelineSummary struct {
	Count            int                `json:"count"`
	Completed        int                `json:"completed"`
	Failed           int                `json:"failed"`
	Cancelled        int                `json:"cancelled"`
	AvgTotalMs       float64            `json:"avg_total_ms"`
	P95TotalMs       int64              `json:"p95_total_ms"`
	AvgCategoryCount map[string]float64 `json:"avg_category_counts"`
	AvgCategoryMs    map[string]float64 `json:"avg_category_ms"`
	Recent           []PipelineSnapshot `json:"recent"`
}

// OperationsSnapshot is the live point-in-time system metrics payload.
type OperationsSnapshot struct {
	Scope      string                            `json:"scope"`
	CapturedAt string                            `json:"captured_at"`
	Categories map[string]OperationCategoryStats `json:"categories"`
	Pipelines  PipelineSummary                   `json:"pipelines"`
}

// PipelineInfo carries turn metadata used to finalize a pipeline snapshot.
type PipelineInfo struct {
	TraceID       string
	TurnID        string
	SessionID     string
	Route         string
	Status        string
	FinishedAt    time.Time
	TotalMs       int64
	QueueWaitMs   int64
	PlanningMs    int64
	ExecutionMs   int64
	FirstStatusMs int64
	TTFTMs        int64
}

type operationAccumulator struct {
	byKey        map[string]*operationEntry
	timestamps   []float64
	durations    []float64
	total        int64
	errors       int64
	cancelled    int64
	active       int64
	totalMs      float64
	lastDuration int64
	lastStatus   string
	lastAt       time.Time
	bytes        int64
}

type operationEntry struct {
	name         string
	operation    string
	count        int64
	errors       int64
	cancelled    int64
	active       int64
	totalMs      float64
	lastDuration int64
	lastStatus   string
	lastAt       time.Time
	durations    []float64
	timestamps   []float64
	bytes        int64
}

type pipelineAccumulator struct {
	categories map[string]*PipelineCategoryMetrics
}

// OperationMetrics records separate-call operation metrics and complete pipeline breakdowns.
type OperationMetrics struct {
	mu         sync.Mutex
	clock      Clock
	categories map[string]*operationAccumulator
	pipelines  []PipelineSnapshot
	pipelineBy map[string]*pipelineAccumulator
}

// NewOperationMetrics constructs an empty live metrics registry.
func NewOperationMetrics(clock Clock) *OperationMetrics {
	if clock == nil {
		clock = SystemClock{}
	}
	return &OperationMetrics{
		clock:      clock,
		categories: make(map[string]*operationAccumulator),
		pipelines:  make([]PipelineSnapshot, 0),
		pipelineBy: make(map[string]*pipelineAccumulator),
	}
}

func (m *OperationMetrics) categoryLocked(key string) *operationAccumulator {
	cat := m.categories[key]
	if cat == nil {
		cat = &operationAccumulator{byKey: make(map[string]*operationEntry)}
		m.categories[key] = cat
	}
	return cat
}

func (m *OperationMetrics) entryLocked(cat *operationAccumulator, name, operation string) *operationEntry {
	key := name + "|" + operation
	entry := cat.byKey[key]
	if entry == nil {
		entry = &operationEntry{name: name, operation: operation}
		cat.byKey[key] = entry
	}
	return entry
}

// Begin tracks in-flight active gauges for a separate call and returns its finish callback.
func (m *OperationMetrics) Begin(categories []string, name, operation, traceID, turnID, sessionID string) func(status string, bytes int64) {
	if m == nil {
		return func(string, int64) {}
	}
	start := m.clock.Now()
	m.mu.Lock()
	for _, category := range normalizeCategories(categories) {
		cat := m.categoryLocked(category)
		cat.active++
		entry := m.entryLocked(cat, name, operation)
		entry.active++
	}
	m.mu.Unlock()
	return func(status string, bytes int64) {
		if status == "" {
			status = OperationStatusOK
		}
		m.mu.Lock()
		for _, category := range normalizeCategories(categories) {
			if cat := m.categories[category]; cat != nil {
				if cat.active > 0 {
					cat.active--
				}
				if entry := cat.byKey[name+"|"+operation]; entry != nil && entry.active > 0 {
					entry.active--
				}
			}
		}
		m.mu.Unlock()
		m.Record(OperationEvent{
			Categories: categories,
			Name:       name,
			Operation:  operation,
			Status:     status,
			DurationMs: nonNegativeMs(m.clock.Now().Sub(start)),
			Bytes:      bytes,
			TraceID:    traceID,
			TurnID:     turnID,
			SessionID:  sessionID,
		})
	}
}

// Record adds one completed operation event to separate-call and pipeline metrics.
func (m *OperationMetrics) Record(event OperationEvent) {
	if m == nil {
		return
	}
	if event.Status == "" {
		event.Status = OperationStatusOK
	}
	if event.Name == "" {
		event.Name = "unknown"
	}
	if event.Operation == "" {
		event.Operation = "call"
	}
	now := m.clock.Now()
	duration := float64(event.DurationMs)
	if duration < 0 {
		duration = 0
	}
	nowSec := float64(now.UnixNano()) / 1e9
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, category := range normalizeCategories(event.Categories) {
		cat := m.categoryLocked(category)
		cat.total++
		cat.totalMs += duration
		cat.lastDuration = event.DurationMs
		cat.lastStatus = event.Status
		cat.lastAt = now
		cat.bytes += event.Bytes
		if event.Status == OperationStatusError {
			cat.errors++
		} else if event.Status == OperationStatusCancelled {
			cat.cancelled++
		}
		cat.timestamps = appendCappedFloat(cat.timestamps, nowSec)
		cat.durations = appendCappedFloat(cat.durations, duration)

		entry := m.entryLocked(cat, event.Name, event.Operation)
		entry.count++
		entry.totalMs += duration
		entry.lastDuration = event.DurationMs
		entry.lastStatus = event.Status
		entry.lastAt = now
		entry.bytes += event.Bytes
		if event.Status == OperationStatusError {
			entry.errors++
		} else if event.Status == OperationStatusCancelled {
			entry.cancelled++
		}
		entry.timestamps = appendCappedFloat(entry.timestamps, nowSec)
		entry.durations = appendCappedFloat(entry.durations, duration)
	}
	if event.TraceID != "" {
		pipeline := m.pipelineBy[event.TraceID]
		if pipeline == nil {
			pipeline = &pipelineAccumulator{categories: make(map[string]*PipelineCategoryMetrics)}
			m.pipelineBy[event.TraceID] = pipeline
		}
		for _, category := range normalizeCategories(event.Categories) {
			metric := pipeline.categories[category]
			if metric == nil {
				metric = &PipelineCategoryMetrics{}
				pipeline.categories[category] = metric
			}
			metric.Count++
			metric.DurationMs += event.DurationMs
			if event.Status == OperationStatusError {
				metric.Errors++
			}
		}
	}
}

// RecordSpan records a completed span into live operation metrics.
func (m *OperationMetrics) RecordSpan(span Span) {
	if m == nil {
		return
	}
	if span.Kind == SpanKindTool && span.Component == "tool" {
		// Go native/MCP tool execution is already recorded by ToolRegistry to avoid double counting.
		return
	}
	status := OperationStatusOK
	switch span.Status {
	case SpanStatusError:
		status = OperationStatusError
	case SpanStatusCancelled:
		status = OperationStatusCancelled
	}
	switch span.Kind {
	case SpanKindSubtask:
		name := span.Agent
		if name == "" {
			name = "agent"
		}
		m.Record(OperationEvent{
			Categories: []string{"agent"},
			Name:       name,
			Operation:  "subtask",
			Status:     status,
			DurationMs: span.DurationMs,
			TraceID:    span.TraceID,
			TurnID:     span.TurnID,
			SessionID:  span.SessionID,
		})
	case SpanKindModelCall:
		name := span.Agent
		if name == "" {
			name = "model"
		}
		m.Record(OperationEvent{
			Categories: []string{"agent", "model"},
			Name:       name,
			Operation:  "model_call",
			Status:     status,
			DurationMs: span.DurationMs,
			TraceID:    span.TraceID,
			TurnID:     span.TurnID,
			SessionID:  span.SessionID,
		})
	case SpanKindTool:
		operation := span.Operation
		if operation == "" {
			operation = "tool_call"
		}
		categories := ClassifyToolCategories(span.Operation)
		if span.Component == "mcp" {
			categories = append([]string{"mcp"}, categories...)
		}
		m.Record(OperationEvent{
			Categories: categories,
			Name:       span.Operation,
			Operation:  "tool_call",
			Status:     status,
			DurationMs: span.DurationMs,
			TraceID:    span.TraceID,
			TurnID:     span.TurnID,
			SessionID:  span.SessionID,
		})
	case SpanKindBridge:
		m.Record(OperationEvent{
			Categories: []string{"agent"},
			Name:       fallbackOperationName(span.Component, "bridge"),
			Operation:  "bridge_turn",
			Status:     status,
			DurationMs: span.DurationMs,
			TraceID:    span.TraceID,
			TurnID:     span.TurnID,
			SessionID:  span.SessionID,
		})
	case SpanKindSynthesis:
		m.Record(OperationEvent{
			Categories: []string{"agent"},
			Name:       fallbackOperationName(span.Agent, "synthesizer"),
			Operation:  "synthesis",
			Status:     status,
			DurationMs: span.DurationMs,
			TraceID:    span.TraceID,
			TurnID:     span.TurnID,
			SessionID:  span.SessionID,
		})
	}
}

// FinalizePipeline closes and stores the complete-turn operation breakdown for a trace.
func (m *OperationMetrics) FinalizePipeline(info PipelineInfo) {
	if m == nil || info.TraceID == "" {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	acc := m.pipelineBy[info.TraceID]
	delete(m.pipelineBy, info.TraceID)
	categories := make(map[string]PipelineCategoryMetrics)
	if acc != nil {
		for key, value := range acc.categories {
			categories[key] = *value
		}
	}
	finished := info.FinishedAt
	if finished.IsZero() {
		finished = m.clock.Now()
	}
	snapshot := PipelineSnapshot{
		TraceID:       info.TraceID,
		TurnID:        info.TurnID,
		SessionID:     info.SessionID,
		Route:         info.Route,
		Status:        info.Status,
		FinishedAt:    finished.UTC().Format(time.RFC3339),
		TotalMs:       info.TotalMs,
		QueueWaitMs:   info.QueueWaitMs,
		PlanningMs:    info.PlanningMs,
		ExecutionMs:   info.ExecutionMs,
		FirstStatusMs: info.FirstStatusMs,
		TTFTMs:        info.TTFTMs,
		Categories:    categories,
	}
	m.pipelines = append([]PipelineSnapshot{snapshot}, m.pipelines...)
	if len(m.pipelines) > pipelineHistoryCap {
		m.pipelines = m.pipelines[:pipelineHistoryCap]
	}
}

// Snapshot returns a serializable point-in-time snapshot of all live operation metrics.
func (m *OperationMetrics) Snapshot() OperationsSnapshot {
	now := m.clock.Now()
	nowSec := float64(now.UnixNano()) / 1e9
	snapshot := OperationsSnapshot{
		Scope:      "live_process_snapshot",
		CapturedAt: now.UTC().Format(time.RFC3339),
		Categories: make(map[string]OperationCategoryStats),
	}
	if m == nil {
		return snapshot
	}
	m.mu.Lock()
	categories := make([]string, 0, len(m.categories)+len(DefaultOperationCategories))
	seen := make(map[string]bool)
	for _, key := range DefaultOperationCategories {
		categories = append(categories, key)
		seen[key] = true
	}
	for key := range m.categories {
		if !seen[key] {
			categories = append(categories, key)
		}
	}
	sort.Strings(categories)
	for _, key := range categories {
		cat := m.categories[key]
		stats := OperationCategoryStats{Key: key}
		if cat != nil {
			stats.Count = cat.total
			stats.Errors = cat.errors
			stats.Cancelled = cat.cancelled
			stats.Active = cat.active
			stats.TotalDurationMs = roundMs(cat.totalMs)
			if cat.total > 0 {
				stats.AvgDurationMs = roundMs(cat.totalMs / float64(cat.total))
			}
			stats.P95DurationMs = percentileMs(cat.durations)
			stats.LastDurationMs = cat.lastDuration
			stats.LastStatus = cat.lastStatus
			if !cat.lastAt.IsZero() {
				stats.LastAt = cat.lastAt.UTC().Format(time.RFC3339)
			}
			stats.RequestsPerMin = float64(countWithinWindow(cat.timestamps, nowSec, 60))
			stats.Bytes = cat.bytes
			ops := make([]OperationStat, 0, len(cat.byKey))
			for _, entry := range cat.byKey {
				stat := OperationStat{
					Name:            entry.name,
					Operation:       entry.operation,
					Count:           entry.count,
					Errors:          entry.errors,
					Cancelled:       entry.cancelled,
					Active:          entry.active,
					TotalDurationMs: roundMs(entry.totalMs),
					P95DurationMs:   percentileMs(entry.durations),
					LastDurationMs:  entry.lastDuration,
					LastStatus:      entry.lastStatus,
					RequestsPerMin:  float64(countWithinWindow(entry.timestamps, nowSec, 60)),
					Bytes:           entry.bytes,
				}
				if entry.count > 0 {
					stat.AvgDurationMs = roundMs(entry.totalMs / float64(entry.count))
				}
				if !entry.lastAt.IsZero() {
					stat.LastAt = entry.lastAt.UTC().Format(time.RFC3339)
				}
				ops = append(ops, stat)
			}
			sort.Slice(ops, func(i, j int) bool {
				if ops[i].Count != ops[j].Count {
					return ops[i].Count > ops[j].Count
				}
				if ops[i].Name != ops[j].Name {
					return ops[i].Name < ops[j].Name
				}
				return ops[i].Operation < ops[j].Operation
			})
			stats.Operations = ops
		}
		snapshot.Categories[key] = stats
	}
	pipelines := append([]PipelineSnapshot(nil), m.pipelines...)
	snapshot.Pipelines = buildPipelineSummary(pipelines)
	m.mu.Unlock()
	return snapshot
}

func buildPipelineSummary(pipelines []PipelineSnapshot) PipelineSummary {
	summary := PipelineSummary{
		Count:            len(pipelines),
		AvgCategoryCount: make(map[string]float64),
		AvgCategoryMs:    make(map[string]float64),
		Recent:           pipelines,
	}
	if len(pipelines) == 0 {
		return summary
	}
	durations := make([]float64, 0, len(pipelines))
	categoryCount := make(map[string]float64)
	categoryMs := make(map[string]float64)
	var totalMs float64
	for _, pipeline := range pipelines {
		switch pipeline.Status {
		case OperationStatusError:
			summary.Failed++
		case OperationStatusCancelled:
			summary.Cancelled++
		default:
			summary.Completed++
		}
		totalMs += float64(pipeline.TotalMs)
		durations = append(durations, float64(pipeline.TotalMs))
		for key, metric := range pipeline.Categories {
			categoryCount[key] += float64(metric.Count)
			categoryMs[key] += float64(metric.DurationMs)
		}
	}
	summary.AvgTotalMs = roundMs(totalMs / float64(len(pipelines)))
	summary.P95TotalMs = percentileMs(durations)
	for key, value := range categoryCount {
		summary.AvgCategoryCount[key] = roundMs(value / float64(len(pipelines)))
	}
	for key, value := range categoryMs {
		summary.AvgCategoryMs[key] = roundMs(value / float64(len(pipelines)))
	}
	return summary
}

// ClassifyToolCategories derives live metric facets for a tool name.
func ClassifyToolCategories(name string) []string {
	lower := strings.ToLower(strings.TrimSpace(name))
	categories := map[string]bool{"tool": true}
	if lower == "" {
		return []string{"tool"}
	}
	if strings.HasPrefix(lower, "memory_") || lower == "consult_memory" {
		categories["memory"] = true
	}
	if strings.Contains(lower, "__") || strings.HasPrefix(lower, "mcp_") {
		categories["mcp"] = true
	}
	tokens := tokenSet(lower)
	if hasAnyToken(tokens, readTokens) {
		categories["read"] = true
	}
	if hasAnyToken(tokens, writeTokens) {
		categories["write"] = true
	}
	if (lower == "memory_store_fact" || lower == "memory_delete") ||
		(hasAnyToken(tokens, dbMutationTokens) && !strings.HasPrefix(lower, "memory_")) {
		categories["db_update"] = true
	}
	if lower == "memory_store_fact" || lower == "memory_delete" {
		categories["write"] = true
	}
	return orderedCategories(categories)
}

var readTokens = map[string]bool{
	"read": true, "list": true, "search": true, "get": true, "fetch": true, "query": true,
	"status": true, "diff": true, "ripgrep": true, "show": true, "inspect": true, "describe": true,
	"consult": true, "find": true, "lookup": true, "history": true, "open": true, "scan": true,
	"check": true, "stat": true, "logs": true, "tail": true, "view": true,
	"info": true, "profile": true, "profiles": true, "accounts": true, "courses": true,
	"posts": true, "assignments": true, "announcements": true, "labels": true,
	"tags": true, "facts": true, "memories": true, "catalog": true, "models": true,
}

var writeTokens = map[string]bool{
	"write": true, "delete": true, "remove": true, "create": true, "add": true, "update": true,
	"send": true, "draft": true, "commit": true, "push": true, "set": true, "edit": true,
	"rename": true, "move": true, "copy": true, "upload": true, "save": true, "post": true,
	"reply": true, "click": true, "type": true, "fill": true, "press": true, "scroll": true,
	"navigate": true, "exec": true, "run": true, "kill": true, "start": true, "stop": true,
	"store": true, "remember": true, "forget": true, "assign": true, "submit": true,
	"transfer": true, "sync": true, "append": true, "patch": true, "clear": true,
	"notify": true, "speak": true, "ring": true, "snooze": true, "dismiss": true,
	"cancel": true, "approve": true, "reject": true, "pause": true, "resume": true,
	"enable": true, "disable": true, "toggle": true, "login": true, "logout": true,
	"deploy": true, "install": true, "uninstall": true, "clone": true,
}

var dbMutationTokens = map[string]bool{
	"insert": true, "update": true, "upsert": true, "delete": true, "write": true, "store": true,
}

func tokenSet(text string) map[string]bool {
	out := make(map[string]bool)
	for _, token := range strings.FieldsFunc(text, func(r rune) bool {
		return !(r >= 'a' && r <= 'z') && !(r >= '0' && r <= '9')
	}) {
		if token != "" {
			out[token] = true
		}
	}
	return out
}

func hasAnyToken(tokens map[string]bool, targets map[string]bool) bool {
	for token := range tokens {
		if targets[token] {
			return true
		}
	}
	return false
}

func orderedCategories(set map[string]bool) []string {
	out := make([]string, 0, len(set))
	for _, key := range []string{"memory", "agent", "tool", "mcp", "read", "write", "db_update", "model"} {
		if set[key] {
			out = append(out, key)
		}
	}
	for key := range set {
		found := false
		for _, existing := range out {
			if existing == key {
				found = true
				break
			}
		}
		if !found {
			out = append(out, key)
		}
	}
	return out
}

func normalizeCategories(categories []string) []string {
	seen := make(map[string]bool)
	out := make([]string, 0, len(categories))
	for _, category := range categories {
		clean := strings.ToLower(strings.TrimSpace(category))
		if clean == "" || seen[clean] {
			continue
		}
		seen[clean] = true
		out = append(out, clean)
	}
	return out
}

func fallbackOperationName(value, fallback string) string {
	if strings.TrimSpace(value) != "" {
		return value
	}
	return fallback
}

func appendCappedFloat(values []float64, value float64) []float64 {
	values = append(values, value)
	if len(values) > operationSampleCap {
		values = values[len(values)-operationSampleCap:]
	}
	return values
}

func countWithinWindow(timestamps []float64, now, seconds float64) int {
	cutoff := now - seconds
	count := 0
	for _, stamp := range timestamps {
		if stamp >= cutoff {
			count++
		}
	}
	return count
}

func percentileMs(values []float64) int64 {
	if len(values) == 0 {
		return 0
	}
	sorted := append([]float64(nil), values...)
	sort.Float64s(sorted)
	if len(sorted) == 1 {
		return int64(sorted[0])
	}
	index := 0.95 * float64(len(sorted)-1)
	lower := int(index)
	upper := lower + 1
	if upper >= len(sorted) {
		return int64(sorted[len(sorted)-1])
	}
	value := sorted[lower] + (index-float64(lower))*(sorted[upper]-sorted[lower])
	return int64(value + 0.5)
}

func roundMs(value float64) float64 {
	return float64(int64(value*100+0.5)) / 100
}
