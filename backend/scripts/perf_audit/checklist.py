"""The 35-item backend performance checklist rendered into each audit report.

Items carry stable IDs; Go/Python perf tests tag their PERF_METRIC records with
these IDs so results map back onto the checklist automatically.
"""

from __future__ import annotations

from typing import Dict, List

CHECKLIST: List[Dict[str, object]] = [
    {"id": "1", "group": "Database", "title": "N+1 queries (DB)", "how": "Count statements per store call; scan loops containing DB calls."},
    {"id": "2", "group": "Database", "title": "Missing or unused indexes", "how": "EXPLAIN QUERY PLAN on hot queries; index inventory."},
    {"id": "3", "group": "Database", "title": "Unbounded queries", "how": "SELECT literals without LIMIT; default caps; fetchall sites."},
    {"id": "4", "group": "Database", "title": "OFFSET deep pagination", "how": "Query plans and scanner for OFFSET pagination."},
    {"id": "5", "group": "Database", "title": "Full COUNT(*) on list metadata", "how": "COUNT(*) plans and per-search reconciliation counts."},
    {"id": "6", "group": "Database", "title": "Non-sargable predicates", "how": "Leading-wildcard LIKE and function-wrapped column predicates."},
    {"id": "7", "group": "Database", "title": "Connection handling (WAL, busy_timeout, pooling)", "how": "PRAGMA checks, concurrent writes, connections opened per call."},
    {"id": "8", "group": "Database", "title": "Lock contention on concurrent writes", "how": "Concurrent AppendMessage stress with error count and latency."},
    {"id": "9", "group": "Database", "title": "Bulk writes one-by-one", "how": "Fork copy inserts per message; loop insert cost."},
    {
        "id": "10", "group": "Database", "title": "ORM / repository hook overhead", "how": "Repository statement counts; manual review.",
        "manual": {
            "status": "PASS",
            "note": "No ORM is used; SQL is explicit in the Go stores and Python repository. Measured repository methods issue exactly 1 SQL statement each (see item 1 metrics). Per-call connection/commit overhead is tracked under items 7 and 9.",
        },
    },
    {"id": "11", "group": "Remote calls", "title": "N+1 remote calls", "how": "Mocked Gmail server request count per list operation; scanner for loops around remote calls."},
    {"id": "12", "group": "Remote calls", "title": "Serial dependent calls / fan-out", "how": "Max in-flight detail requests; autonomous lane throughput."},
    {"id": "13", "group": "Remote calls", "title": "Chatty pagination", "how": "List page request count and maxResults clamp."},
    {"id": "14", "group": "Remote calls", "title": "Missing timeouts / cancellation", "how": "Scanner for HTTP clients without Timeout; existing provider timeout tests."},
    {"id": "15", "group": "Remote calls", "title": "Retries without backoff / jitter", "how": "Scanner for fixed sleeps in fallback paths."},
    {"id": "16", "group": "Remote calls", "title": "No connection reuse", "how": "Scanner for HTTP clients built per function call; SQLite connections per repo call."},
    {"id": "17", "group": "Remote calls", "title": "Auth / token refresh on hot path", "how": "Delete token file after first call; second call must succeed from in-memory cache."},
    {
        "id": "18", "group": "Caching", "title": "Cache stampede / penetration", "how": "Manual review of cache layers.",
        "manual": {
            "status": "INFO",
            "note": "No shared TTL cache sits on the HTTP request path; only the in-process Google token cache (validated by item 17) and static catalogs. No stampede exposure found in this pass. If a TTL cache is added, add jittered expiry + singleflight tests.",
        },
    },
    {
        "id": "19", "group": "Payload", "title": "Serialization overhead", "how": "Manual note.",
        "manual": {
            "status": "INFO",
            "note": "No JSON serialization micro-benchmark exists in this pass. Session histories are capped (default 200 rows) and tool outputs spill to artifacts, but encode time for the largest session/history payloads is not yet measured.",
        },
    },
    {"id": "20", "group": "Payload", "title": "Oversized payloads / overfetching", "how": "SELECT * scan and review of API field selection."},
    {"id": "21", "group": "Concurrency", "title": "Head-of-line blocking", "how": "Interactive lane wait while slow turn active; autonomous throughput under 10ms sleeps."},
    {"id": "22", "group": "Concurrency", "title": "Unbounded queue / buffers", "how": "Enqueue 1000 turns with no worker started; pending count."},
    {"id": "23", "group": "Concurrency", "title": "Blocking calls in async event loop", "how": "AST scan for time.sleep/sync HTTP inside async functions."},
    {"id": "24", "group": "Concurrency", "title": "Middleware / monitoring pile-up", "how": "Scanner for synchronous file writes; review of audit/log paths."},
    {"id": "25", "group": "CPU", "title": "Catastrophic regex / heavy parsing on request path", "how": "Scanner for regex compiled inside functions."},
    {"id": "26", "group": "CPU", "title": "CPU-heavy work inline (embeddings, TTS, audio)", "how": "AST scan for heavy libraries inside async functions."},
    {"id": "27", "group": "Startup", "title": "Cold-start cost", "how": "Subprocess import timing for top-level heavy imports."},
    {
        "id": "28", "group": "Resources", "title": "Thread / goroutine leaks", "how": "Goroutine spawn inventory; manual review.",
        "manual": {
            "status": "INFO",
            "note": "81 goroutine spawn sites detected (cancellation-aware in gateway tests). No soak/leak test exists yet; add a goroutine-count soak test around long-lived adapters/watchers if leak suspected.",
        },
    },
    {
        "id": "29", "group": "Resources", "title": "Memory leak / identity-map bloat", "how": "Manual note.",
        "manual": {
            "status": "INFO",
            "note": "No heap soak test in this pass. The queue backlog test shows 1000 pending turns are retained until drained, which is a bounded-workload concern when combined with the unbounded queue (item 22).",
        },
    },
    {"id": "30", "group": "Observability", "title": "Logging / metric overhead & cardinality", "how": "Scanner for synchronous file writes (includes session logger Sync)."},
    {"id": "31", "group": "CPU", "title": "Redundant recomputation", "how": "Statement count per memory search (reconciliation COUNT probes)."},
    {
        "id": "32", "group": "CPU", "title": "Algorithmic blowups (O(n^2))", "how": "Manual review of ranking/merge paths.",
        "manual": {
            "status": "PASS",
            "note": "Review of temporal_ranker/context packing shows sorting over bounded candidate sets (probe_k capped, top_k small); no quadratic merge over unbounded rows found in this pass.",
        },
    },
    {"id": "33", "group": "Concurrency", "title": "No backpressure / rate limiting", "how": "Queue backlog acceptance with no capacity bound."},
    {"id": "34", "group": "Networking", "title": "DNS / TLS handshake per call", "how": "Scanner for per-call HTTP clients (new connection pool/handshake each request)."},
    {
        "id": "35", "group": "Deployment", "title": "Cross-region, read replicas, proxies, compression", "how": "Architecture applicability check.",
        "manual": {
            "status": "N/A",
            "note": "Backend is local-first (single-process Go gateway + Python plane, local SQLite, local FAISS). Cross-region/read-replica/proxy-hop/compression items do not apply unless a hosted deployment is introduced.",
        },
    },
]

ITEM_IDS = [str(item["id"]) for item in CHECKLIST]


def item_by_id() -> Dict[str, Dict[str, object]]:
    return {str(item["id"]): item for item in CHECKLIST}
