package gateway

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"sync/atomic"
	"time"

	"assistant/src/telemetry"
)

// TurnPriority defines scheduling precedence for turn execution.
type TurnPriority int

const (
	// PriorityInteractive is reserved for human user turns (CLI, Web, Telegram).
	PriorityInteractive TurnPriority = 1
	// PriorityAutonomous is for background daemons (Gmail watcher, cron).
	PriorityAutonomous TurnPriority = 2
)

const (
	defaultMaxPendingInteractive = 64
	defaultMaxPendingAutonomous  = 256
	defaultInteractiveWorkers    = 4
	defaultAutonomousWorkers     = 4
)

// ErrQueueFull is returned when a lane has reached its pending capacity bound.
//
// Producer admission policy: bounded queue overflow is an explicit rejection.
// Enqueue returns ErrQueueFull to the producer, which must surface the failure
// (or decide to retry at a higher layer); accepted turns are never silently
// dropped, coalesced, or deferred by the queue itself. QueueStats exposes
// rejected/dropped/coalesced/retried/deferred counters so callers and tests can
// verify loss accounting: Accepted + Rejected = Attempted, Dropped = 0.
var ErrQueueFull = errors.New("turn queue is full")

// QueueConfig bounds pending work and worker concurrency per lane.
type QueueConfig struct {
	MaxPendingInteractive int
	MaxPendingAutonomous  int
	InteractiveWorkers    int
	AutonomousWorkers     int
}

// DefaultQueueConfig returns bounded queue and worker defaults.
func DefaultQueueConfig() QueueConfig {
	return QueueConfig{
		MaxPendingInteractive: defaultMaxPendingInteractive,
		MaxPendingAutonomous:  defaultMaxPendingAutonomous,
		InteractiveWorkers:    defaultInteractiveWorkers,
		AutonomousWorkers:     defaultAutonomousWorkers,
	}
}

// QueuedTurn represents an inbound turn request awaiting or undergoing execution.
type QueuedTurn struct {
	ID         string
	Priority   TurnPriority
	Request    InboundTurnRequest
	EventCh    chan OutboundEvent
	DoneCh     chan struct{}
	EnqueuedAt time.Time
	Ctx        context.Context
	cancel     context.CancelFunc
	runFn      func(context.Context, InboundTurnRequest, chan OutboundEvent)
	cancelled  atomic.Bool
}

// AutonomousConsumerFunc handles streaming events for autonomous turns in client adapters.
type AutonomousConsumerFunc func(req InboundTurnRequest, eventCh <-chan OutboundEvent)

// PriorityTurnQueue runs interactive turns serially on a dedicated lane and
// autonomous turns (Gmail watcher, scheduler, signals) on an independent parallel
// lane, while preserving per-session mutual exclusion and event ordering.
type PriorityTurnQueue struct {
	mu           sync.Mutex
	cond         *sync.Cond
	interactive  []*QueuedTurn
	autonomous   []*QueuedTurn
	activeTurns  map[*QueuedTurn]struct{}
	running      bool
	closed       bool
	turnExecutor func(ctx context.Context, req InboundTurnRequest, clientEventCh chan OutboundEvent)
	config       QueueConfig
	rejectedInt  atomic.Int64
	rejectedAuto atomic.Int64
	admitted     atomic.Int64
	dropped      atomic.Int64
	coalesced    atomic.Int64
	retried      atomic.Int64
	deferred     atomic.Int64

	consumerMu sync.RWMutex
	consumers  map[string]AutonomousConsumerFunc
}

// NewPriorityTurnQueue initializes a PriorityTurnQueue with default bounds.
func NewPriorityTurnQueue(executor func(ctx context.Context, req InboundTurnRequest, clientEventCh chan OutboundEvent)) *PriorityTurnQueue {
	return NewPriorityTurnQueueWithConfig(executor, DefaultQueueConfig())
}

// NewPriorityTurnQueueWithConfig initializes a bounded PriorityTurnQueue.
func NewPriorityTurnQueueWithConfig(
	executor func(ctx context.Context, req InboundTurnRequest, clientEventCh chan OutboundEvent),
	cfg QueueConfig,
) *PriorityTurnQueue {
	if cfg.MaxPendingInteractive <= 0 {
		cfg.MaxPendingInteractive = defaultMaxPendingInteractive
	}
	if cfg.MaxPendingAutonomous <= 0 {
		cfg.MaxPendingAutonomous = defaultMaxPendingAutonomous
	}
	if cfg.InteractiveWorkers <= 0 {
		cfg.InteractiveWorkers = defaultInteractiveWorkers
	}
	if cfg.AutonomousWorkers <= 0 {
		cfg.AutonomousWorkers = defaultAutonomousWorkers
	}
	pq := &PriorityTurnQueue{
		turnExecutor: executor,
		activeTurns:  make(map[*QueuedTurn]struct{}),
		consumers:    make(map[string]AutonomousConsumerFunc),
		config:       cfg,
	}
	pq.cond = sync.NewCond(&pq.mu)
	return pq
}

// Start spawns one worker loop per execution lane.
func (pq *PriorityTurnQueue) Start(ctx context.Context) {
	pq.mu.Lock()
	if pq.running {
		pq.mu.Unlock()
		return
	}
	pq.running = true
	pq.closed = false
	pq.mu.Unlock()

	for i := 0; i < pq.config.InteractiveWorkers; i++ {
		go pq.workerLoop(ctx, PriorityInteractive)
	}
	for i := 0; i < pq.config.AutonomousWorkers; i++ {
		go pq.workerLoop(ctx, PriorityAutonomous)
	}
}

// Stop cleanly terminates the queue worker and cancels pending items with an
// explicit EventTurnCancelled so shutdown never silently loses queued work.
func (pq *PriorityTurnQueue) Stop() {
	pq.mu.Lock()
	if !pq.running || pq.closed {
		pq.mu.Unlock()
		return
	}
	pq.closed = true
	pq.running = false
	pending := make([]*QueuedTurn, 0, len(pq.interactive)+len(pq.autonomous))
	pending = append(pending, pq.interactive...)
	pending = append(pending, pq.autonomous...)
	pq.interactive = nil
	pq.autonomous = nil
	for _, turn := range pending {
		pq.cancelQueuedLocked(turn)
	}
	pq.cond.Broadcast()
	pq.mu.Unlock()
}

// Enqueue inserts a turn request into the queue according to priority.
func (pq *PriorityTurnQueue) Enqueue(ctx context.Context, req InboundTurnRequest, priority TurnPriority) (<-chan OutboundEvent, error) {
	return pq.enqueue(ctx, req, priority, nil)
}

// EnqueueWithExecutor inserts a turn whose execution pipeline uses the provided callback.
func (pq *PriorityTurnQueue) EnqueueWithExecutor(
	ctx context.Context,
	req InboundTurnRequest,
	priority TurnPriority,
	runFn func(context.Context, InboundTurnRequest, chan OutboundEvent),
) (<-chan OutboundEvent, error) {
	return pq.enqueue(ctx, req, priority, runFn)
}

func (pq *PriorityTurnQueue) enqueue(
	ctx context.Context,
	req InboundTurnRequest,
	priority TurnPriority,
	runFn func(context.Context, InboundTurnRequest, chan OutboundEvent),
) (<-chan OutboundEvent, error) {
	pq.mu.Lock()
	defer pq.mu.Unlock()

	if pq.closed {
		return nil, fmt.Errorf("turn queue is closed")
	}
	if priority == PriorityInteractive {
		if len(pq.interactive) >= pq.config.MaxPendingInteractive {
			pq.rejectedInt.Add(1)
			return nil, fmt.Errorf("%w: interactive lane limit %d reached", ErrQueueFull, pq.config.MaxPendingInteractive)
		}
	} else if len(pq.autonomous) >= pq.config.MaxPendingAutonomous {
		pq.rejectedAuto.Add(1)
		return nil, fmt.Errorf("%w: autonomous lane limit %d reached", ErrQueueFull, pq.config.MaxPendingAutonomous)
	}

	if ctx == nil {
		ctx = context.Background()
	}
	turnCtx, cancel := context.WithCancel(ctx)

	eventCh := make(chan OutboundEvent, 64)
	doneCh := make(chan struct{})

	qt := &QueuedTurn{
		ID:         req.TraceID,
		Priority:   priority,
		Request:    req,
		EventCh:    eventCh,
		DoneCh:     doneCh,
		EnqueuedAt: time.Now().UTC(),
		Ctx:        turnCtx,
		cancel:     cancel,
		runFn:      runFn,
	}

	if priority == PriorityInteractive {
		pq.interactive = append(pq.interactive, qt)
	} else {
		pq.autonomous = append(pq.autonomous, qt)
	}
	pq.admitted.Add(1)

	pq.cond.Broadcast()
	return eventCh, nil
}

// CancelSession cancels any active turn and removes queued turns for the session across both lanes.
func (pq *PriorityTurnQueue) CancelSession(sessionID string) (active bool, queued int) {
	if sessionID == "" {
		return false, 0
	}

	pq.mu.Lock()
	var activeToCancel []*QueuedTurn

	for turn := range pq.activeTurns {
		if turn.Request.SessionID == sessionID {
			active = true
			turn.cancelled.Store(true)
			activeToCancel = append(activeToCancel, turn)
		}
	}

	keptInteractive := make([]*QueuedTurn, 0, len(pq.interactive))
	for _, qt := range pq.interactive {
		if qt.Request.SessionID == sessionID {
			queued++
			pq.cancelQueuedLocked(qt)
			continue
		}
		keptInteractive = append(keptInteractive, qt)
	}
	pq.interactive = keptInteractive

	keptAutonomous := make([]*QueuedTurn, 0, len(pq.autonomous))
	for _, qt := range pq.autonomous {
		if qt.Request.SessionID == sessionID {
			queued++
			pq.cancelQueuedLocked(qt)
			continue
		}
		keptAutonomous = append(keptAutonomous, qt)
	}
	pq.autonomous = keptAutonomous
	pq.cond.Broadcast()
	pq.mu.Unlock()

	for _, turn := range activeToCancel {
		if turn.cancel != nil {
			turn.cancel()
		}
	}
	return active, queued
}

func (pq *PriorityTurnQueue) cancelQueuedLocked(turn *QueuedTurn) {
	turn.cancelled.Store(true)
	if turn.cancel != nil {
		turn.cancel()
	}
	if trace := telemetry.TurnTraceFromContext(turn.Ctx); trace != nil {
		trace.RecordSpan(telemetry.Span{
			Kind:       telemetry.SpanKindQueue,
			Component:  "gateway",
			Operation:  "queue_wait",
			StartedAt:  turn.EnqueuedAt,
			DurationMs: time.Since(turn.EnqueuedAt).Milliseconds(),
			Status:     telemetry.SpanStatusCancelled,
		})
		trace.Finish(telemetry.TurnFinish{
			FinishedAt: time.Now().UTC(),
			Status:     telemetry.SpanStatusCancelled,
			Error:      "cancelled while queued",
			Route:      turn.Request.TargetAgent,
		})
	}
	turn.EventCh <- OutboundEvent{
		SessionID: turn.Request.SessionID,
		TraceID:   turn.Request.TraceID,
		Type:      EventTurnCancelled,
		Phase:     PhaseCancelled,
		AgentName: turn.Request.TargetAgent,
		Timestamp: time.Now().UTC(),
		StatusMsg: "Turn cancelled by user.",
	}
	close(turn.EventCh)
	close(turn.DoneCh)
}

// RegisterAutonomousConsumer registers a callback to receive autonomous turns for a session.
func (pq *PriorityTurnQueue) RegisterAutonomousConsumer(sessionID string, consumer AutonomousConsumerFunc) {
	pq.consumerMu.Lock()
	defer pq.consumerMu.Unlock()
	pq.consumers[sessionID] = consumer
}

// UnregisterAutonomousConsumer removes the registered autonomous consumer for a session.
func (pq *PriorityTurnQueue) UnregisterAutonomousConsumer(sessionID string) {
	pq.consumerMu.Lock()
	defer pq.consumerMu.Unlock()
	delete(pq.consumers, sessionID)
}

// IsBusy reports whether any turn is currently in-flight on either lane.
func (pq *PriorityTurnQueue) IsBusy() bool {
	pq.mu.Lock()
	defer pq.mu.Unlock()
	return len(pq.activeTurns) > 0
}

// IsSessionBusy reports whether the given session has an active or queued turn.
func (pq *PriorityTurnQueue) IsSessionBusy(sessionID string) bool {
	if sessionID == "" {
		return false
	}
	pq.mu.Lock()
	defer pq.mu.Unlock()

	if pq.sessionActiveLocked(sessionID) {
		return true
	}
	for _, qt := range pq.interactive {
		if qt.Request.SessionID == sessionID {
			return true
		}
	}
	for _, qt := range pq.autonomous {
		if qt.Request.SessionID == sessionID {
			return true
		}
	}
	return false
}

// PendingCount returns the number of waiting interactive and autonomous turns.
func (pq *PriorityTurnQueue) PendingCount() (interactive int, autonomous int) {
	pq.mu.Lock()
	defer pq.mu.Unlock()
	return len(pq.interactive), len(pq.autonomous)
}

// QueueStats summarizes bounded queue pressure and producer admission outcomes.
type QueueStats struct {
	PendingInteractive  int
	PendingAutonomous   int
	Active              int
	Admitted            int64
	RejectedInteractive int64
	RejectedAutonomous  int64
	Dropped             int64
	Coalesced           int64
	Retried             int64
	Deferred            int64
}

// Stats returns current queue depth, active turns, and admission outcome counters.
func (pq *PriorityTurnQueue) Stats() QueueStats {
	pq.mu.Lock()
	defer pq.mu.Unlock()
	return QueueStats{
		PendingInteractive:  len(pq.interactive),
		PendingAutonomous:   len(pq.autonomous),
		Active:              len(pq.activeTurns),
		Admitted:            pq.admitted.Load(),
		RejectedInteractive: pq.rejectedInt.Load(),
		RejectedAutonomous:  pq.rejectedAuto.Load(),
		Dropped:             pq.dropped.Load(),
		Coalesced:           pq.coalesced.Load(),
		Retried:             pq.retried.Load(),
		Deferred:            pq.deferred.Load(),
	}
}

func (pq *PriorityTurnQueue) workerLoop(ctx context.Context, priority TurnPriority) {
	for {
		pq.mu.Lock()
		var next *QueuedTurn
		for {
			if pq.closed || ctx.Err() != nil {
				pq.mu.Unlock()
				return
			}
			if candidate := pq.popNextRunnableLocked(priority); candidate != nil {
				next = candidate
				pq.activeTurns[next] = struct{}{}
				break
			}
			pq.cond.Wait()
		}
		pq.mu.Unlock()

		pq.executeTurn(next)
		if next.cancel != nil {
			next.cancel()
		}

		pq.mu.Lock()
		delete(pq.activeTurns, next)
		close(next.DoneCh)
		pq.cond.Broadcast()
		pq.mu.Unlock()
	}
}

func (pq *PriorityTurnQueue) laneQueueLocked(priority TurnPriority) *[]*QueuedTurn {
	if priority == PriorityInteractive {
		return &pq.interactive
	}
	return &pq.autonomous
}

func (pq *PriorityTurnQueue) popNextRunnableLocked(priority TurnPriority) *QueuedTurn {
	queue := pq.laneQueueLocked(priority)
	for idx, candidate := range *queue {
		if pq.sessionActiveLocked(candidate.Request.SessionID) {
			continue
		}
		next := candidate
		*queue = append((*queue)[:idx], (*queue)[idx+1:]...)
		return next
	}
	return nil
}

func (pq *PriorityTurnQueue) sessionActiveLocked(sessionID string) bool {
	if sessionID == "" {
		return false
	}
	for turn := range pq.activeTurns {
		if turn.Request.SessionID == sessionID {
			return true
		}
	}
	return false
}

const turnCancelDrainGrace = 5 * time.Second

func (pq *PriorityTurnQueue) startAutonomousConsumer(turn *QueuedTurn) chan OutboundEvent {
	if turn.Priority != PriorityAutonomous {
		return nil
	}
	pq.consumerMu.RLock()
	var consumer AutonomousConsumerFunc
	if c, ok := pq.consumers[turn.Request.SessionID]; ok {
		consumer = c
	} else if c, ok := pq.consumers["*"]; ok {
		consumer = c
	} else {
		// Single-session default
		for _, c := range pq.consumers {
			consumer = c
			break
		}
	}
	pq.consumerMu.RUnlock()

	if consumer == nil {
		return nil
	}
	consumerChan := make(chan OutboundEvent, 64)
	go consumer(turn.Request, consumerChan)
	return consumerChan
}

func (pq *PriorityTurnQueue) forwardEvent(turn *QueuedTurn, consumerChan chan OutboundEvent, ev OutboundEvent) {
	turn.EventCh <- ev
	if consumerChan != nil {
		consumerChan <- ev
	}
}

func (pq *PriorityTurnQueue) executeTurn(turn *QueuedTurn) {
	if trace := telemetry.TurnTraceFromContext(turn.Ctx); trace != nil {
		trace.RecordSpan(telemetry.Span{
			Kind:       telemetry.SpanKindQueue,
			Component:  "gateway",
			Operation:  "queue_wait",
			StartedAt:  turn.EnqueuedAt,
			DurationMs: time.Since(turn.EnqueuedAt).Milliseconds(),
			Status:     telemetry.SpanStatusOK,
		})
	}
	consumerChan := pq.startAutonomousConsumer(turn)
	defer func() {
		close(turn.EventCh)
		if consumerChan != nil {
			close(consumerChan)
		}
	}()

	if turn.Ctx != nil && turn.Ctx.Err() != nil {
		if turn.cancelled.Load() {
			pq.forwardEvent(turn, consumerChan, OutboundEvent{
				SessionID: turn.Request.SessionID,
				TraceID:   turn.Request.TraceID,
				Type:      EventTurnCancelled,
				Phase:     PhaseCancelled,
				AgentName: turn.Request.TargetAgent,
				Timestamp: time.Now().UTC(),
				StatusMsg: "Turn cancelled by user.",
			})
		} else {
			pq.forwardEvent(turn, consumerChan, OutboundEvent{
				SessionID: turn.Request.SessionID,
				TraceID:   turn.Request.TraceID,
				Type:      EventTurnError,
				Phase:     PhaseFailed,
				AgentName: turn.Request.TargetAgent,
				Timestamp: time.Now().UTC(),
				Error:     turn.Ctx.Err().Error(),
			})
		}
		return
	}

	execFn := pq.turnExecutor
	if turn.runFn != nil {
		execFn = turn.runFn
	}

	execCh := make(chan OutboundEvent, 64)
	go execFn(turn.Ctx, turn.Request, execCh)

	var ctxDone <-chan struct{}
	if turn.Ctx != nil {
		ctxDone = turn.Ctx.Done()
	}

	sawTerminal := false
	consume := func(ev OutboundEvent) {
		if ev.Type == EventTurnComplete || ev.Type == EventTurnError || ev.Type == EventTurnCancelled {
			sawTerminal = true
		}
		pq.forwardEvent(turn, consumerChan, ev)
	}
	emitCancellationFallback := func() {
		if turn.cancelled.Load() {
			pq.forwardEvent(turn, consumerChan, OutboundEvent{
				SessionID: turn.Request.SessionID,
				TraceID:   turn.Request.TraceID,
				Type:      EventTurnCancelled,
				Phase:     PhaseCancelled,
				AgentName: turn.Request.TargetAgent,
				Timestamp: time.Now().UTC(),
				StatusMsg: "Turn cancelled by user.",
			})
			return
		}
		errText := fmt.Sprintf("turn aborted after context cancellation: %v", turn.Ctx.Err())
		pq.forwardEvent(turn, consumerChan, OutboundEvent{
			SessionID: turn.Request.SessionID,
			TraceID:   turn.Request.TraceID,
			Type:      EventTurnError,
			Phase:     PhaseFailed,
			AgentName: turn.Request.TargetAgent,
			Timestamp: time.Now().UTC(),
			Error:     errText,
		})
	}

	for {
		select {
		case ev, ok := <-execCh:
			if !ok {
				if !sawTerminal && turn.Ctx != nil && turn.Ctx.Err() != nil {
					emitCancellationFallback()
				}
				return
			}
			consume(ev)
		case <-ctxDone:
			// Drain briefly so normal cancellation events from turnExecutor arrive;
			// if the executor hangs ignoring ctx, unblock the serial queue.
			grace := time.NewTimer(turnCancelDrainGrace)
			for {
				select {
				case ev, ok := <-execCh:
					if !ok {
						grace.Stop()
						if !sawTerminal {
							emitCancellationFallback()
						}
						return
					}
					consume(ev)
				case <-grace.C:
					if !sawTerminal {
						emitCancellationFallback()
					}
					return
				}
			}
		}
	}
}
