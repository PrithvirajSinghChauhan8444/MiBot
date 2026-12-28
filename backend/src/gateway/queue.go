package gateway

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"
	"time"
)

// TurnPriority defines scheduling precedence for turn execution.
type TurnPriority int

const (
	// PriorityInteractive is reserved for human user turns (CLI, Web, Telegram).
	PriorityInteractive TurnPriority = 1
	// PriorityAutonomous is for background daemons (Gmail watcher, cron).
	PriorityAutonomous TurnPriority = 2
)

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

// PriorityTurnQueue provides serialized, priority-ordered turn execution to prevent
// race conditions, message loss, and visual interleaving across concurrent turns.
type PriorityTurnQueue struct {
	mu           sync.Mutex
	cond         *sync.Cond
	interactive  []*QueuedTurn
	autonomous   []*QueuedTurn
	activeTurn   *QueuedTurn
	running      bool
	closed       bool
	turnExecutor func(ctx context.Context, req InboundTurnRequest, clientEventCh chan OutboundEvent)

	consumerMu sync.RWMutex
	consumers  map[string]AutonomousConsumerFunc
}

// NewPriorityTurnQueue initializes a PriorityTurnQueue with a downstream turn executor.
func NewPriorityTurnQueue(executor func(ctx context.Context, req InboundTurnRequest, clientEventCh chan OutboundEvent)) *PriorityTurnQueue {
	pq := &PriorityTurnQueue{
		turnExecutor: executor,
		consumers:    make(map[string]AutonomousConsumerFunc),
	}
	pq.cond = sync.NewCond(&pq.mu)
	return pq
}

// Start spawns the background queue worker.
func (pq *PriorityTurnQueue) Start(ctx context.Context) {
	pq.mu.Lock()
	if pq.running {
		pq.mu.Unlock()
		return
	}
	pq.running = true
	pq.closed = false
	pq.mu.Unlock()

	go pq.workerLoop(ctx)
}

// Stop cleanly terminates the queue worker and cancels pending items.
func (pq *PriorityTurnQueue) Stop() {
	pq.mu.Lock()
	if !pq.running || pq.closed {
		pq.mu.Unlock()
		return
	}
	pq.closed = true
	pq.running = false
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

	pq.cond.Signal()
	return eventCh, nil
}

// CancelSession cancels the active turn and removes queued turns for the session.
func (pq *PriorityTurnQueue) CancelSession(sessionID string) (active bool, queued int) {
	if sessionID == "" {
		return false, 0
	}

	pq.mu.Lock()
	var activeToCancel *QueuedTurn

	if pq.activeTurn != nil && pq.activeTurn.Request.SessionID == sessionID {
		active = true
		activeToCancel = pq.activeTurn
		activeToCancel.cancelled.Store(true)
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
	pq.mu.Unlock()

	if activeToCancel != nil && activeToCancel.cancel != nil {
		activeToCancel.cancel()
	}
	return active, queued
}

func (pq *PriorityTurnQueue) cancelQueuedLocked(turn *QueuedTurn) {
	turn.cancelled.Store(true)
	if turn.cancel != nil {
		turn.cancel()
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

// IsBusy reports whether any turn is currently in-flight.
func (pq *PriorityTurnQueue) IsBusy() bool {
	pq.mu.Lock()
	defer pq.mu.Unlock()
	return pq.activeTurn != nil
}

// IsSessionBusy reports whether the given session has an active or queued turn.
func (pq *PriorityTurnQueue) IsSessionBusy(sessionID string) bool {
	if sessionID == "" {
		return false
	}
	pq.mu.Lock()
	defer pq.mu.Unlock()

	if pq.activeTurn != nil && pq.activeTurn.Request.SessionID == sessionID {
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

func (pq *PriorityTurnQueue) workerLoop(ctx context.Context) {
	for {
		pq.mu.Lock()
		for len(pq.interactive) == 0 && len(pq.autonomous) == 0 && !pq.closed && ctx.Err() == nil {
			pq.cond.Wait()
		}

		if pq.closed || ctx.Err() != nil {
			pq.mu.Unlock()
			return
		}

		var next *QueuedTurn
		if len(pq.interactive) > 0 {
			next = pq.interactive[0]
			pq.interactive = pq.interactive[1:]
		} else if len(pq.autonomous) > 0 {
			next = pq.autonomous[0]
			pq.autonomous = pq.autonomous[1:]
		}

		pq.activeTurn = next
		pq.mu.Unlock()

		if next == nil {
			continue
		}

		pq.executeTurn(next)
		if next.cancel != nil {
			next.cancel()
		}

		pq.mu.Lock()
		pq.activeTurn = nil
		close(next.DoneCh)
		pq.mu.Unlock()
	}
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
