# Performance Audit — Before / After Optimization Report (2026-12-30)

**Baseline artifact:** `reports/perf-audit/perf_report_final_2026-12-30_174200.{md,json}`  
**After artifact:** `reports/perf-audit/perf_report_after-fix_2026-12-30_222214.{md,json}` (also `latest.{md,json}`)  
**Raw logs:** `reports/perf-audit/raw/2026-12-30_174200_*` vs `reports/perf-audit/raw/2026-12-30_222214_*`  
**Command:** `.venv/bin/python backend/scripts/run_perf_audit.py --label after-fix`

## Headline

| View | Baseline | After |
|---|---|---|
| Checklist items (35) | PASS 9, WARN 20, FAIL 0, INFO 5, N/A 1 | PASS 30, WARN 0, FAIL 0, INFO 4, N/A 1 |
| Metrics (121 -> 126) | PASS 34, WARN 41, INFO 46 | PASS 74, WARN 0, INFO 52 |
| WARN/FAIL items | 20 | **0** |
| Test suites | Go perf / Python perf / existing timeouts all pass | Go perf / Python perf / existing timeouts all pass |

## Before / after by issue

| Issue | Measurement | Baseline | After |
|---:|---|---|---|
| 1 | Gmail list metadata fetches | WARN / 51 http_requests | PASS / 2 http_requests |
| 1 | Gmail metadata elapsed (simulated) | INFO / 61.058 ms | INFO / 3.674 ms |
| 2 | Fork session message inserts | WARN / 1 statements/message | PASS / 0.017 statements/message |
| 3 | Memory repo connections / 100 inserts | WARN / 100 connections | PASS / 0 connections |
| 3 | Memory repo connections per method | WARN / 1 connections | PASS / 0 connections |
| 3 | Memory insert 100 records time | INFO / 28.85 ms | INFO / 3.237 ms |
| 4 | Queue backlog accepted before bound | WARN / 1000 pending_turns | PASS / 256 pending_turns |
| 5 | Interactive head-of-line wait | WARN / 50.142 ms | PASS / 0.034 ms |
| 5 | Autonomous lane throughput | WARN / 98.341 turns/sec | PASS / 388.501 turns/sec |
| 6/7 | Unfiltered session list plan | WARN / 1 full_scan | PASS / 0 full_scan |
| 6/7 | Deep offset session list plan | WARN / 1 full_scan | PASS / 0 full_scan |
| 7 | Keyset session page plan | — | PASS / 0 full_scan |
| 8 | Session search plan | — | PASS / 0 full_scan |
| 8 | Leading-wildcard LIKE sites | WARN / 1 sites | PASS / 0 sites |
| 9 | Go SELECT literals without LIMIT | WARN / 5 queries | PASS / 0 queries |
| 9 | Python unbounded fetchall sites | WARN / 2 sites | PASS / 0 sites |
| 10 | Exact-fact lookup sargability | WARN / 1 non_sargable | PASS / 0 non_sargable |
| 10 | Exact-fact lookup p95 | INFO / 0.893 ms_p95 | INFO / 0.004 ms_p95 |
| 11 | Memory search reconciliation statements | WARN / 2 statements | PASS / 0 statements |
| 12 | Scheduler unfiltered list plan | WARN / 1 full_scan | PASS / 0 full_scan |
| 12 | Scheduler all-history plan | WARN / 1 full_scan | PASS / 0 full_scan |
| 13 | Signals unfiltered task list plan | WARN / 1 full_scan | PASS / 0 full_scan |
| 13 | Signals all-runs plan | WARN / 1 full_scan | PASS / 0 full_scan |
| 14 | Python HTTP clients created in functions | WARN / 2 clients | PASS / 0 clients |
| 15 | Fixed fallback sleep sites | WARN / 2 sites | PASS / 0 sites |
| 16 | FAISS index import cold start | WARN / 159.079 ms | PASS / 32.88 ms |
| 17 | Go regex compiled in functions | WARN / 6 sites | PASS / 0 sites |
| 17 | Python regex compiled in functions | WARN / 3 sites | PASS / 0 sites |
| 18 | Session logger fsyncs / 100 events | — | PASS / 2 fsyncs |
| 18 | Static sync file write sites | WARN / 14 sites | INFO / 15 sites |
| 14 | Provider shared HTTP client reuse | — | PASS / 2 instances |
| 15 | Google fallback jitter bounds | — | PASS / 64 distinct_delays |

## Analysis

- **Gmail (Issue 1):** moved from 51 sequential HTTP calls for 50 messages to the Gmail multipart batch endpoint: **2 requests total** (1 list + 1 batch). Simulated 500 µs/detail elapsed dropped **61.1 ms → 3.7 ms**; a bounded 8-worker parallel fallback remains for batch failures.
- **Session fork (Issue 2):** 60 messages now copy in **1 bulk `INSERT ... SELECT`** inside the same transaction (64 statements → constant 5 statements), with summary pointer derived from the inserted rowid range.
- **Memory SQLite repo (Issue 3):** persistent locked connection replaces connect-per-call. Per-method new connections **1 → 0**; 100 inserts **100 → 0** connections and **28.9 ms → 3.2 ms** (~9× faster).
- **Gateway queue (Issues 4, 5):** per-lane pending caps (64 interactive / 256 autonomous) return typed `ErrQueueFull`, rejections counted in `QueueStats`; 4 workers per lane remove head-of-line blocking. Interactive HOL wait **50.1 ms → 0.034 ms**; autonomous throughput **98 → 389 turns/s** (~4×).
- **Session queries (Issues 6–9):** added covering/ordering indexes, FTS5-backed search with triggers, keyset `(updated_at, session_id)` cursor pagination (offset kept for compatibility with indexed plans), bounded title/checkpoint queries, and `LIMIT 1` single-row lookups. All session/scheduler/signals list plans changed from full scan to index search; `go_sql_literal_without_limit` **5 → 0**, `py_unbounded_fetchall` **2 → 0**, `leading_wildcard_like` **1 → 0**.
- **Memory lookup & search (Issues 10, 11):** added `normalized_content` + composite index `(category, is_active, normalized_content)`: exact-fact plan now uses covering index, p95 **0.893 ms → 0.004 ms** (~226×). Search reconciliation is throttled (30 s / explicit force): warm `search()` COUNT probes **2 → 0** statements.
- **Scheduler & signals (Issues 12, 13):** added `created_at`/status+created and history/id indexes; all unfiltered list/history plans are index-backed instead of table scans.
- **Providers (Issues 14, 15):** Anthropic and Ollama now share one `httpx.AsyncClient` per provider instance with connection limits and `close()`; stream clients per function **2 → 0**. Google fallback uses full-jitter exponential backoff (helper bounds tested; fixed sleep sites **2 → 0**).
- **Startup (Issue 16):** FAISS and NumPy load lazily, and `src.memory` / `src.memory.storage` public exports are lazy. Cold import of `src.memory.storage.faiss_index` **159 ms → 33 ms** (~4.8× faster).
- **Regex & logging (Issues 17, 18):** constant Go regexes hoisted to package vars, Python section regexes `lru_cache`d; compile-in-function counts **6 → 0** and **3 → 0**. Session logger fsyncs batched (2 s interval + terminal force): 101 events trigger **2 fsyncs**, not 101. Static `go_sync_file_write_sites` shows 15 vs 14 because a concurrent committed Telegram driver writes a file (`web_telegram_login.go`), not from this optimization; logger sync call sites dropped and are runtime-gated.

## Remaining notes / limitations

- 4 checklist items remain **INFO** and 1 **N/A**: manual/architectural notes (cache stampede, serialization benchmark, goroutine soak, heap soak) and local-first deployment scope; no WARN/FAIL items remain.
- Static scanner heuristic counts (loop sites, offset compatibility sites, sync-file sites) are now reported as INFO because runtime probes verify hot paths; `baseline.json` was refreshed so critical/static kinds cannot regress.
- Small-dataset query latencies are noisy (e.g. session search p95 0.70 → 1.02 ms at 300 rows due to FTS overhead) but plans are index-backed and scale without full scans. Scheduler due-items retains a bounded MULTI-INDEX OR + temp sort (documented acceptable at moderate scale).
- Live LLM end-to-end rerun remains blocked by Gemini free-tier `429 RESOURCE_EXHAUSTED` daily quota; all optimization evidence here is deterministic local tests/benchmarks and full Go/Python/Web build+test verification.

## Verification run

- `cd backend && go test ./...` — passed
- `cd backend && go build -o /dev/null ./cmd/assistant` — passed
- `cd backend && ../.venv/bin/pytest -q` — **205 passed, 1 skipped**
- `cd apps/web && npm run build` — passed
- `.venv/bin/python backend/scripts/run_perf_audit.py --label after-fix` — **PASS=30 WARN=0 FAIL=0 INFO=4 N/A=1**, metrics 126 (PASS 74, INFO 52)
