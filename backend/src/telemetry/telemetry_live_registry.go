package telemetry

import (
	"sync"
	"time"
)

// DefaultLiveCapacity bounds active and recent in-memory telemetry entries.
const DefaultLiveCapacity = 200

type liveEntry struct {
	metrics            LiveTurnMetrics
	activeModelStarted *time.Time
}

// LiveRegistry keeps a bounded, concurrently safe view of in-flight turns and recent summaries.
type LiveRegistry struct {
	mu          sync.RWMutex
	capacity    int
	clock       Clock
	active      map[string]*liveEntry
	activeOrder []string
	recent      []TurnSummary
}

// NewLiveRegistry creates a registry capped at capacity active/recent entries.
func NewLiveRegistry(capacity int, clock Clock) *LiveRegistry {
	if capacity <= 0 {
		capacity = DefaultLiveCapacity
	}
	if clock == nil {
		clock = SystemClock{}
	}
	return &LiveRegistry{
		capacity:    capacity,
		clock:       clock,
		active:      make(map[string]*liveEntry),
		activeOrder: make([]string, 0),
		recent:      make([]TurnSummary, 0),
	}
}

// StartTurn registers a new in-flight turn for realtime queries.
func (r *LiveRegistry) StartTurn(start TurnStart) {
	if r == nil {
		return
	}
	now := r.clock.Now()
	if !start.StartedAt.IsZero() {
		now = start.StartedAt
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	key := traceKey(start.TraceID, start.SessionID, start.TurnID)
	if _, exists := r.active[key]; !exists {
		if len(r.active) >= r.capacity {
			r.evictOldestLocked()
		}
		r.activeOrder = append(r.activeOrder, key)
	}
	r.active[key] = &liveEntry{
		metrics: LiveTurnMetrics{
			SchemaVersion: SchemaVersion,
			TraceID:       start.TraceID,
			SessionID:     start.SessionID,
			TurnID:        start.TurnID,
			Channel:       start.Channel,
			Route:         start.Route,
			PromptPreview: start.PromptPreview,
			StartedAt:     now,
			LastEventAt:   now,
		},
	}
}

// UpdateTurnID fills in the turn identifier once Layer 2 assigns it.
func (r *LiveRegistry) UpdateTurnID(traceID, turnID string) {
	if r == nil || traceID == "" {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if entry := r.findActiveLocked(traceID); entry != nil {
		entry.metrics.TurnID = turnID
	}
}

// UpdateLive applies an event-derived in-flight state snapshot.
func (r *LiveRegistry) UpdateLive(traceID string, update LiveUpdate) {
	if r == nil || traceID == "" {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	entry := r.findActiveLocked(traceID)
	if entry == nil {
		return
	}
	if !update.At.IsZero() {
		entry.metrics.LastEventAt = update.At
	} else {
		entry.metrics.LastEventAt = r.clock.Now()
	}
	if update.Phase != "" {
		entry.metrics.Phase = update.Phase
	}
	if update.Agent != "" {
		entry.metrics.Agent = update.Agent
	}
	if update.Operation != "" {
		entry.metrics.Operation = update.Operation
	}
	if update.ClearActiveTool {
		entry.metrics.ActiveTool = ""
	} else if update.ActiveTool != "" {
		entry.metrics.ActiveTool = update.ActiveTool
	}
	if update.ClearActiveSubtask {
		entry.metrics.ActiveSubtask = ""
	} else if update.ActiveSubtask != "" {
		entry.metrics.ActiveSubtask = update.ActiveSubtask
	}
	if update.StatusMsg != "" {
		entry.metrics.StatusMsg = update.StatusMsg
	}
}

// UpdateModelCallStart stores the currently active provider call for live elapsed timing.
func (r *LiveRegistry) UpdateModelCallStart(traceID string, start ModelCallStart) {
	if r == nil || traceID == "" {
		return
	}
	now := r.clock.Now()
	if !start.At.IsZero() {
		now = start.At
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	entry := r.findActiveLocked(traceID)
	if entry == nil {
		return
	}
	entry.activeModelStarted = &now
	if start.ActualModel != "" {
		entry.metrics.ActiveModel = start.ActualModel
	} else {
		entry.metrics.ActiveModel = start.RequestedModel
	}
	entry.metrics.ActiveModelProvider = start.Provider
	if start.Agent != "" {
		entry.metrics.Agent = start.Agent
	}
	entry.metrics.LastEventAt = now
}

// UpdateSpan updates in-flight counters and active-operation state from a completed span.
func (r *LiveRegistry) UpdateSpan(span Span) {
	if r == nil || span.TraceID == "" {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	entry := r.findActiveLocked(span.TraceID)
	if entry == nil {
		return
	}
	end := span.StartedAt.Add(time.Duration(span.DurationMs) * time.Millisecond)
	if !end.IsZero() {
		entry.metrics.LastEventAt = end
	}
	switch span.Kind {
	case SpanKindModelCall:
		entry.metrics.ModelCallCount++
		entry.activeModelStarted = nil
		entry.metrics.ActiveModel = ""
		entry.metrics.ActiveModelProvider = ""
		if span.Agent != "" {
			entry.metrics.Agent = span.Agent
		}
	case SpanKindTool:
		entry.metrics.ToolCallCount++
		if entry.metrics.ActiveTool == span.Operation || entry.metrics.ActiveTool == span.Agent {
			entry.metrics.ActiveTool = ""
		}
	case SpanKindSubtask:
		if entry.metrics.ActiveSubtask == span.SubtaskID {
			entry.metrics.ActiveSubtask = ""
		}
	}
}

// CompleteTurn removes an active turn and prepends its summary to recent history.
func (r *LiveRegistry) CompleteTurn(summary TurnSummary) {
	if r == nil {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	key := traceKey(summary.TraceID, summary.SessionID, summary.TurnID)
	if _, ok := r.active[key]; ok {
		delete(r.active, key)
		r.activeOrder = removeKey(r.activeOrder, key)
	} else {
		for k, entry := range r.active {
			if (summary.TraceID != "" && entry.metrics.TraceID == summary.TraceID) ||
				(summary.SessionID != "" && entry.metrics.SessionID == summary.SessionID && summary.TurnID != "" && entry.metrics.TurnID == summary.TurnID) {
				delete(r.active, k)
				r.activeOrder = removeKey(r.activeOrder, k)
				break
			}
		}
	}
	r.recent = append([]TurnSummary{summary}, r.recent...)
	if len(r.recent) > r.capacity {
		r.recent = r.recent[:r.capacity]
	}
}

// Snapshot returns a clone of the active turn for a session, if any.
func (r *LiveRegistry) Snapshot(sessionID string) *LiveTurnMetrics {
	if r == nil {
		return nil
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	for i := len(r.activeOrder) - 1; i >= 0; i-- {
		entry := r.active[r.activeOrder[i]]
		if entry != nil && entry.metrics.SessionID == sessionID {
			return r.cloneLiveLocked(entry)
		}
	}
	return nil
}

// SnapshotByTrace returns a clone of the active turn for a trace ID, if any.
func (r *LiveRegistry) SnapshotByTrace(traceID string) *LiveTurnMetrics {
	if r == nil {
		return nil
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	if entry := r.findActiveLocked(traceID); entry != nil {
		return r.cloneLiveLocked(entry)
	}
	return nil
}

// ActiveTurns returns clones of all in-flight turns ordered by age.
func (r *LiveRegistry) ActiveTurns() []LiveTurnMetrics {
	if r == nil {
		return []LiveTurnMetrics{}
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]LiveTurnMetrics, 0, len(r.activeOrder))
	for _, key := range r.activeOrder {
		if entry := r.active[key]; entry != nil {
			out = append(out, *r.cloneLiveLocked(entry))
		}
	}
	return out
}

// RecentTurns returns recent completed summaries, newest first.
func (r *LiveRegistry) RecentTurns(limit int) []TurnSummary {
	if r == nil {
		return []TurnSummary{}
	}
	r.mu.RLock()
	defer r.mu.RUnlock()
	if limit <= 0 || limit > len(r.recent) {
		limit = len(r.recent)
	}
	out := make([]TurnSummary, limit)
	copy(out, r.recent[:limit])
	return out
}

func (r *LiveRegistry) cloneLiveLocked(entry *liveEntry) *LiveTurnMetrics {
	now := r.clock.Now()
	m := entry.metrics
	m.ElapsedMs = nonNegativeMs(now.Sub(m.StartedAt))
	if !m.LastEventAt.IsZero() {
		m.LastEventAgeMs = nonNegativeMs(now.Sub(m.LastEventAt))
	}
	if entry.activeModelStarted != nil {
		elapsed := nonNegativeMs(now.Sub(*entry.activeModelStarted))
		m.ActiveModelElapsedMs = &elapsed
	}
	return &m
}

func (r *LiveRegistry) findActiveLocked(traceID string) *liveEntry {
	if entry, ok := r.active[traceID]; ok {
		return entry
	}
	for _, entry := range r.active {
		if entry.metrics.TraceID == traceID {
			return entry
		}
	}
	return nil
}

func (r *LiveRegistry) evictOldestLocked() {
	if len(r.activeOrder) == 0 {
		return
	}
	oldest := r.activeOrder[0]
	delete(r.active, oldest)
	r.activeOrder = r.activeOrder[1:]
}

func traceKey(traceID, sessionID, turnID string) string {
	if traceID != "" {
		return traceID
	}
	return sessionID + ":" + turnID
}

func removeKey(keys []string, target string) []string {
	out := keys[:0]
	for _, key := range keys {
		if key != target {
			out = append(out, key)
		}
	}
	return out
}
