package web

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"assistant/src/gateway"
)

const (
	defaultSSEHistoryLimit  = 512
	defaultSSEClientMaxBack = 2048
	defaultSSEKeepalive     = 20 * time.Second
)

type sseRecord struct {
	id uint64
	ev gateway.OutboundEvent
}

type sseClient struct {
	mu     sync.Mutex
	queue  []sseRecord
	closed bool
	notify chan struct{}
}

func newSSEClient() *sseClient {
	return &sseClient{
		notify: make(chan struct{}, 1),
	}
}

func (c *sseClient) enqueue(rec sseRecord) {
	c.mu.Lock()
	if c.closed {
		c.mu.Unlock()
		return
	}
	if len(c.queue) >= defaultSSEClientMaxBack {
		// Evict oldest buffered frame only if client stalls beyond 2048 queued events.
		c.queue = c.queue[1:]
	}
	c.queue = append(c.queue, rec)
	c.mu.Unlock()

	select {
	case c.notify <- struct{}{}:
	default:
	}
}

func (c *sseClient) drain() []sseRecord {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.queue) == 0 {
		return nil
	}
	out := c.queue
	c.queue = nil
	return out
}

func (c *sseClient) close() {
	c.mu.Lock()
	c.closed = true
	c.queue = nil
	c.mu.Unlock()
}

// GET /api/stream - Server-Sent Events (SSE) streaming endpoint with replay and keepalive.
func (a *WebAdapter) handleSSE(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "Streaming unsupported", http.StatusInternalServerError)
		return
	}

	sessionID := strings.TrimSpace(r.URL.Query().Get("session_id"))
	lastID := parseLastEventID(r)

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.WriteHeader(http.StatusOK)
	flusher.Flush()

	client, replay := a.registerSSEClientWithReplay(sessionID, lastID)
	defer a.unregisterSSEClient(sessionID, client)

	if sessionID != "" {
		if snap, err := a.gw.GetSnapshot(sessionID); err == nil {
			if data, marshalErr := json.Marshal(snap); marshalErr == nil {
				_, _ = fmt.Fprintf(w, "event: snapshot\ndata: %s\n\n", string(data))
				flusher.Flush()
			}
		}
	}

	for _, rec := range replay {
		if !writeSSERecord(w, flusher, rec) {
			return
		}
	}

	keepalive := a.sseKeepalive
	if keepalive <= 0 {
		keepalive = defaultSSEKeepalive
	}
	ticker := time.NewTicker(keepalive)
	defer ticker.Stop()

	ctxDone := r.Context().Done()
	for {
		if !flushPendingRecords(w, flusher, client) {
			return
		}
		select {
		case <-ctxDone:
			return
		case <-client.notify:
		case <-ticker.C:
			if _, err := fmt.Fprint(w, ": keepalive\n\n"); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}

func flushPendingRecords(w http.ResponseWriter, flusher http.Flusher, client *sseClient) bool {
	for _, rec := range client.drain() {
		if !writeSSERecord(w, flusher, rec) {
			return false
		}
	}
	return true
}

func writeSSERecord(w http.ResponseWriter, flusher http.Flusher, rec sseRecord) bool {
	data, err := json.Marshal(rec.ev)
	if err != nil {
		return true
	}
	if _, err := fmt.Fprintf(w, "id: %d\nevent: %s\ndata: %s\n\n", rec.id, rec.ev.Type, string(data)); err != nil {
		return false
	}
	flusher.Flush()
	return true
}

func parseLastEventID(r *http.Request) uint64 {
	raw := strings.TrimSpace(r.Header.Get("Last-Event-ID"))
	if raw == "" {
		raw = strings.TrimSpace(r.URL.Query().Get("last_event_id"))
	}
	if raw == "" {
		return 0
	}
	id, err := strconv.ParseUint(raw, 10, 64)
	if err != nil {
		return 0
	}
	return id
}

func (a *WebAdapter) registerSSEClientWithReplay(sessionID string, lastEventID uint64) (*sseClient, []sseRecord) {
	client := newSSEClient()

	a.clientsMu.Lock()
	defer a.clientsMu.Unlock()

	if sessionID != "" {
		if _, exists := a.sseClients[sessionID]; !exists {
			a.sseClients[sessionID] = make(map[*sseClient]struct{})
		}
		a.sseClients[sessionID][client] = struct{}{}
	} else {
		a.allSSE[client] = struct{}{}
	}

	if lastEventID == 0 || len(a.sseHistory) == 0 {
		return client, nil
	}

	var replay []sseRecord
	for _, rec := range a.sseHistory {
		if rec.id <= lastEventID {
			continue
		}
		if sessionID != "" && rec.ev.SessionID != sessionID {
			continue
		}
		replay = append(replay, rec)
	}
	return client, replay
}

func (a *WebAdapter) unregisterSSEClient(sessionID string, client *sseClient) {
	client.close()

	a.clientsMu.Lock()
	defer a.clientsMu.Unlock()

	if sessionID != "" {
		if set, exists := a.sseClients[sessionID]; exists {
			delete(set, client)
			if len(set) == 0 {
				delete(a.sseClients, sessionID)
			}
		}
	}
	delete(a.allSSE, client)
}

func (a *WebAdapter) broadcastSSE(ev gateway.OutboundEvent) {
	a.clientsMu.Lock()
	a.nextSSEID++
	rec := sseRecord{id: a.nextSSEID, ev: ev}
	a.sseHistory = append(a.sseHistory, rec)
	if len(a.sseHistory) > defaultSSEHistoryLimit {
		a.sseHistory = a.sseHistory[len(a.sseHistory)-defaultSSEHistoryLimit:]
	}

	var targets []*sseClient
	if ev.SessionID != "" {
		if set, exists := a.sseClients[ev.SessionID]; exists {
			for client := range set {
				targets = append(targets, client)
			}
		}
	}
	for client := range a.allSSE {
		targets = append(targets, client)
	}
	a.clientsMu.Unlock()

	for _, client := range targets {
		client.enqueue(rec)
	}
}
