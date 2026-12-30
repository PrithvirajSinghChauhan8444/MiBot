package gmail

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/textproto"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"sync/atomic"
	"testing"
	"time"

	"assistant/internal/perfutil"
	googleconnector "assistant/src/connectors/google_connector"
)

type gmailPerfServer struct {
	server      *httptest.Server
	requests    atomic.Int64
	detailReqs  atomic.Int64
	listReqs    atomic.Int64
	batchReqs   atomic.Int64
	inflight    atomic.Int64
	maxInflight atomic.Int64
	lastMaxRes  atomic.Int64
	detailDelay time.Duration
}

func newGmailPerfServer(t *testing.T, detailDelay time.Duration) *gmailPerfServer {
	t.Helper()
	gs := &gmailPerfServer{detailDelay: detailDelay}
	mux := http.NewServeMux()
	mux.HandleFunc("/gmail/v1/users/me/messages", func(w http.ResponseWriter, r *http.Request) {
		gs.requests.Add(1)
		gs.listReqs.Add(1)
		maxResults, _ := strconv.Atoi(r.URL.Query().Get("maxResults"))
		gs.lastMaxRes.Store(int64(maxResults))
		if maxResults <= 0 {
			maxResults = 10
		}
		ids := make([]map[string]string, 0, maxResults)
		for i := 0; i < maxResults; i++ {
			ids = append(ids, map[string]string{"id": fmt.Sprintf("msg_%02d", i)})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"messages": ids, "resultSizeEstimate": len(ids)})
	})
	mux.HandleFunc("/batch/gmail/v1", func(w http.ResponseWriter, r *http.Request) {
		gs.requests.Add(1)
		gs.batchReqs.Add(1)
		cur := gs.inflight.Add(1)
		for {
			prev := gs.maxInflight.Load()
			if cur <= prev || gs.maxInflight.CompareAndSwap(prev, cur) {
				break
			}
		}
		defer gs.inflight.Add(-1)
		if gs.detailDelay > 0 {
			time.Sleep(gs.detailDelay)
		}
		_, params, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if err != nil || params["boundary"] == "" {
			http.Error(w, "missing multipart boundary", http.StatusBadRequest)
			return
		}
		ids := parseBatchIDs(r, params["boundary"])
		w.Header().Set("Content-Type", "multipart/mixed; boundary=batch_resp")
		writer := multipart.NewWriter(w)
		if err := writer.SetBoundary("batch_resp"); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		for i, id := range ids {
			partHeader := make(textproto.MIMEHeader)
			partHeader.Set("Content-Type", "application/http")
			partHeader.Set("Content-ID", fmt.Sprintf("<item%d>", i))
			part, err := writer.CreatePart(partHeader)
			if err != nil {
				return
			}
			detail, _ := json.Marshal(map[string]any{
				"id":       id,
				"snippet":  "snippet",
				"labelIds": []string{"INBOX"},
				"payload": map[string]any{"headers": []map[string]string{
					{"name": "Subject", "value": "Hello"},
					{"name": "From", "value": "a@example.com"},
					{"name": "Date", "value": "Mon, 1 Jan 2026 00:00:00 +0000"},
				}},
			})
			fmt.Fprintf(part, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: %d\r\n\r\n%s", len(detail), detail)
		}
		_ = writer.Close()
	})
	mux.HandleFunc("/gmail/v1/users/me/messages/", func(w http.ResponseWriter, r *http.Request) {
		gs.requests.Add(1)
		gs.detailReqs.Add(1)
		cur := gs.inflight.Add(1)
		for {
			prev := gs.maxInflight.Load()
			if cur <= prev || gs.maxInflight.CompareAndSwap(prev, cur) {
				break
			}
		}
		defer gs.inflight.Add(-1)
		if gs.detailDelay > 0 {
			time.Sleep(gs.detailDelay)
		}
		id := filepath.Base(r.URL.Path)
		_ = json.NewEncoder(w).Encode(map[string]any{
			"id":       id,
			"snippet":  "snippet",
			"labelIds": []string{"INBOX"},
			"payload": map[string]any{"headers": []map[string]string{
				{"name": "Subject", "value": "Hello"},
				{"name": "From", "value": "a@example.com"},
				{"name": "Date", "value": "Mon, 1 Jan 2026 00:00:00 +0000"},
			}},
		})
	})
	gs.server = httptest.NewServer(mux)
	t.Cleanup(gs.server.Close)
	return gs
}

func newGmailPerfService(t *testing.T, serverURL string) *Service {
	t.Helper()
	configDir := t.TempDir()
	token := map[string]any{
		"access_token": "test-access-token",
		"expiry":       "2099-01-01T00:00:00Z",
		"token_type":   "Bearer",
	}
	raw, err := json.Marshal(token)
	if err != nil {
		t.Fatalf("marshal token: %v", err)
	}
	if err := os.WriteFile(filepath.Join(configDir, "token_tester.json"), raw, 0600); err != nil {
		t.Fatalf("write token: %v", err)
	}
	client := googleconnector.NewGoogleClient(configDir)
	client.SetAPIBaseURLs(googleconnector.APIBaseURLs{Gmail: serverURL + "/gmail/v1"})
	return New(client)
}

var batchMessagePathRe = regexp.MustCompile(`/users/me/messages/([^?\s]+)`)

func parseBatchIDs(r *http.Request, boundary string) []string {
	reader := multipart.NewReader(r.Body, boundary)
	var ids []string
	for {
		part, err := reader.NextPart()
		if err != nil {
			break
		}
		raw, _ := io.ReadAll(part)
		_ = part.Close()
		match := batchMessagePathRe.FindSubmatch(raw)
		if len(match) > 1 {
			ids = append(ids, string(match[1]))
		}
	}
	return ids
}

func TestPerfGmailListRemoteCallCount(t *testing.T) {
	const requested = 50
	gs := newGmailPerfServer(t, 500*time.Microsecond)
	svc := newGmailPerfService(t, gs.server.URL)

	start := time.Now()
	result, err := svc.ListGmailMessages(context.Background(), GmailListArgs{Account: "tester", Limit: requested})
	elapsed := time.Since(start)
	if err != nil {
		t.Fatalf("list gmail messages: %v", err)
	}
	items, ok := result.([]GmailMessageItem)
	if !ok {
		t.Fatalf("unexpected result type %T", result)
	}
	if len(items) != requested {
		t.Fatalf("items = %d, want %d", len(items), requested)
	}

	totalRequests := gs.requests.Load()
	batchUsed := gs.batchReqs.Load() > 0
	status := "PASS"
	if totalRequests > 2 {
		status = "WARN"
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gmail-connector", Check: "list_messages_remote_requests", Items: []string{"11"},
		Status: status, Value: float64(totalRequests), Unit: "http_requests",
		Detail: fmt.Sprintf("items=%d list_requests=%d batch_requests=%d fallback_detail_requests=%d", len(items), gs.listReqs.Load(), gs.batchReqs.Load(), gs.detailReqs.Load()),
	})
	inflightStatus := "PASS"
	if !batchUsed && gs.maxInflight.Load() <= 1 {
		inflightStatus = "WARN"
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gmail-connector", Check: "list_messages_max_inflight", Items: []string{"12"},
		Status: inflightStatus, Value: float64(gs.maxInflight.Load()), Unit: "concurrent_http_requests",
		Detail: fmt.Sprintf("batch_used=%v fallback_parallel_pool=%d", batchUsed, maxGmailMetadataConcurrency),
	})
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gmail-connector", Check: "list_messages_elapsed", Items: []string{"11", "12"},
		Status: "INFO", Value: float64(elapsed.Microseconds()) / 1000.0, Unit: "ms",
		Detail: "500us simulated latency; Gmail batch endpoint collapses N+1 metadata fetches into one request",
	})
	if !batchUsed && gs.maxInflight.Load() <= 1 {
		t.Errorf("metadata detail fetches were sequential (max inflight=%d)", gs.maxInflight.Load())
	}
	if totalRequests > 2 {
		t.Errorf("remote requests = %d, want <= 2 with batch endpoint", totalRequests)
	}
}

func TestPerfGmailListLimitClampedAndSinglePage(t *testing.T) {
	gs := newGmailPerfServer(t, 0)
	svc := newGmailPerfService(t, gs.server.URL)

	if _, err := svc.ListGmailMessages(context.Background(), GmailListArgs{Account: "tester", Limit: 1000}); err != nil {
		t.Fatalf("list gmail messages: %v", err)
	}
	maxResults := gs.lastMaxRes.Load()
	status := "PASS"
	if maxResults > maxGmailListLimit {
		status = "WARN"
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gmail-connector", Check: "list_limit_clamped", Items: []string{"13", "3"},
		Status: status, Value: float64(maxResults), Unit: "maxResults",
		Detail: fmt.Sprintf("requested=1000 cap=%d list_requests=%d", maxGmailListLimit, gs.listReqs.Load()),
	})
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gmail-connector", Check: "list_page_requests", Items: []string{"13"},
		Status: "PASS", Value: float64(gs.listReqs.Load()), Unit: "list_requests",
		Detail: "single list page fetched (no unbounded nextPageToken loop)",
	})
	if maxResults != maxGmailListLimit {
		t.Errorf("maxResults = %d, want clamp to %d", maxResults, maxGmailListLimit)
	}
	if gs.listReqs.Load() != 1 {
		t.Errorf("list requests = %d, want 1", gs.listReqs.Load())
	}
}

func TestPerfGmailTokenCacheReused(t *testing.T) {
	gs := newGmailPerfServer(t, 0)
	configDir := t.TempDir()
	tokenPath := filepath.Join(configDir, "token_tester.json")
	raw, err := json.Marshal(map[string]any{
		"access_token": "test-access-token",
		"expiry":       "2099-01-01T00:00:00Z",
		"token_type":   "Bearer",
	})
	if err != nil {
		t.Fatalf("marshal token: %v", err)
	}
	if err := os.WriteFile(tokenPath, raw, 0600); err != nil {
		t.Fatalf("write token: %v", err)
	}
	client := googleconnector.NewGoogleClient(configDir)
	client.SetAPIBaseURLs(googleconnector.APIBaseURLs{Gmail: gs.server.URL + "/gmail/v1"})
	svc := New(client)

	if _, err := svc.ListGmailMessages(context.Background(), GmailListArgs{Account: "tester", Limit: 2}); err != nil {
		t.Fatalf("first list: %v", err)
	}
	if err := os.Remove(tokenPath); err != nil {
		t.Fatalf("remove token file: %v", err)
	}
	if _, err := svc.ListGmailMessages(context.Background(), GmailListArgs{Account: "tester", Limit: 2}); err != nil {
		t.Fatalf("second list after token file removal should hit in-memory cache: %v", err)
	}
	perfutil.Emit(perfutil.Metric{
		Suite: "go", Area: "gmail-connector", Check: "token_cache_reused", Items: []string{"17"},
		Status: "PASS", Value: 2, Unit: "calls_served_from_cache",
		Detail: "second call succeeded after token file deletion, proving in-memory token cache is used",
	})
}
