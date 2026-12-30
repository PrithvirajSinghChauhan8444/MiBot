# Backend Performance Audit Report — 2026-12-30T22:22:14+05:30

**Label:** `after-fix`  
**Git commit:** `01ad234`  
**Go:** `go version go1.27.4-X:nodwarf5 linux/amd64`  

## Headline numbers

| Checklist items | Count |
|---|---:|
| PASS | 30 |
| WARN | 0 |
| FAIL | 0 |
| INFO | 4 |
| N/A | 1 |
| **Total** | **35** |

**Metrics captured:** 126 (PASS 74, WARN 0, FAIL 0, INFO 52)
**Static scan coverage:** 362 Go files + 186 Python files

### Test suites

| Suite | Status | Tests | Duration | Raw output |
|---|---|---|---:|---|
| static-scan | PASS | 117 findings across 8 kinds | 756 ms | `` |
| go-perf | PASS | 18 passed, 0 failed | 831 ms | `reports/perf-audit/raw/2026-12-30_222214_go_perf_tests.txt` |
| python-perf | PASS | 11 passed, 3 warnings in 1.75s | 2508 ms | `reports/perf-audit/raw/2026-12-30_222214_python_perf_tests.txt` |
| existing-timeout-tests | PASS | 7 passed, 1 warning in 1.44s | 2528 ms | `reports/perf-audit/raw/2026-12-30_222214_existing_timeout_tests.txt` |

## Key findings (WARN / FAIL items)

No WARN or FAIL items.

## Full checklist (35 items)

| # | Group | Check | Status | Key numbers / evidence |
|---|---|---|---|---|
| 1 | Database | N+1 queries (DB) | PASS | `get_session_statements`=1 statements [INFO]; `list_sessions_statements`=1 statements [INFO]; `history_after_statements`=1 statements [INFO]; `list_titles_statements`=1 statements [INFO]; +21 more metrics |
| 2 | Database | Missing or unused indexes | PASS | `get_session_plan`=0 full_scan [PASS]; `list_sessions_user_filter_plan`=0 full_scan [PASS]; `list_sessions_no_filter_plan`=0 full_scan [PASS]; `list_sessions_deep_offset_plan`=0 full_scan [PASS]; +35 more metrics |
| 3 | Database | Unbounded queries | PASS | `list_session_titles_plan`=0 full_scan [PASS]; `list_sessions_no_filter_50_ms_p95`=0.349 ms_p95 [INFO]; `list_session_titles_ms_p95`=0.446 ms_p95 [INFO]; `history_default_cap`=50 rows [PASS]; +10 more metrics |
| 4 | Database | OFFSET deep pagination | PASS | `list_sessions_deep_offset_plan`=0 full_scan [PASS]; `list_sessions_keyset_plan`=0 full_scan [PASS]; `offset_pagination`=2 sites [INFO] |
| 5 | Database | Full COUNT(*) on list metadata | PASS | `count_runs_plan`=0 full_scan [PASS]; `count_runs_statements`=1 statements [INFO]; `count_runs_ms_p95`=0.024 ms_p95 [INFO]; `count_star`=5 sites [INFO]; +5 more metrics |
| 6 | Database | Non-sargable predicates | PASS | `list_sessions_search_fts_plan`=0 full_scan [PASS]; `list_sessions_search_ms_p95`=1.02 ms_p95 [INFO]; `leading_wildcard_like`=0 sites [PASS]; `find_exact_active_fact_plan`=0 full_scan [PASS]; +2 more metrics |
| 7 | Database | Connection handling (WAL, busy_timeout, pooling) | PASS | `concurrent_append_writes`=0 errors [PASS]; `py_sqlite_connect_sites`=1 sites [PASS]; `sqlite_pragmas`=1 configured [PASS]; `get_by_id_connections_opened`=0 connections [PASS]; +8 more metrics |
| 8 | Database | Lock contention on concurrent writes | PASS | `concurrent_append_writes`=0 errors [PASS] |
| 9 | Database | Bulk writes one-by-one | PASS | `fork_session_inserts_per_message`=0.0167 statements/message [PASS]; `record_run_statements`=1 statements [INFO]; `record_run_statements`=1 statements [INFO]; `go_loop_db_calls`=7 sites [INFO]; +3 more metrics |
| 10 | Database | ORM / repository hook overhead | PASS | No ORM is used; SQL is explicit in the Go stores and Python repository. Measured repository methods issue exactly 1 SQL statement each (see item 1 metrics). Per-call connection/commit overhead is tracked under items 7 and 9. |
| 11 | Remote calls | N+1 remote calls | PASS | `list_messages_remote_requests`=2 http_requests [PASS]; `list_messages_elapsed`=3.67 ms [INFO]; `go_loop_remote_calls`=3 sites [INFO]; `py_loop_http_calls`=0 sites [INFO] |
| 12 | Remote calls | Serial dependent calls / fan-out | PASS | `list_messages_max_inflight`=1 concurrent_http_requests [PASS]; `list_messages_elapsed`=3.67 ms [INFO]; `autonomous_throughput`=388.5 turns/sec [PASS]; `go_loop_remote_calls`=3 sites [INFO]; +1 more metrics |
| 13 | Remote calls | Chatty pagination | PASS | `list_limit_clamped`=50 maxResults [PASS]; `list_page_requests`=1 list_requests [PASS] |
| 14 | Remote calls | Missing timeouts / cancellation | PASS | `go_http_client_without_timeout`=0 clients [PASS]; `py_http_client_without_timeout`=0 clients [PASS] |
| 15 | Remote calls | Retries without backoff / jitter | PASS | `fixed_retry_sleep_sites`=0 sites [PASS]; `google_fallback_backoff_jitter`=64 distinct_delays [PASS] |
| 16 | Remote calls | No connection reuse | PASS | `py_http_client_in_function`=0 clients [PASS]; `py_sqlite_connect_sites`=1 sites [PASS]; `get_by_id_connections_opened`=0 connections [PASS]; `find_exact_connections_opened`=0 connections [PASS]; +6 more metrics |
| 17 | Remote calls | Auth / token refresh on hot path | PASS | `token_cache_reused`=2 calls_served_from_cache [PASS] |
| 18 | Caching | Cache stampede / penetration | INFO | No shared TTL cache sits on the HTTP request path; only the in-process Google token cache (validated by item 17) and static catalogs. No stampede exposure found in this pass. If a TTL cache is added, add jittered expiry + singleflight tests. |
| 19 | Payload | Serialization overhead | INFO | No JSON serialization micro-benchmark exists in this pass. Session histories are capped (default 200 rows) and tool outputs spill to artifacts, but encode time for the largest session/history payloads is not yet measured. |
| 20 | Payload | Oversized payloads / overfetching | PASS | `select_star_sites`=0 sites [PASS] |
| 21 | Concurrency | Head-of-line blocking | PASS | `interactive_lane_hol_wait`=0.034 ms [PASS]; `autonomous_lane_wait`=0.03 ms [PASS]; `autonomous_throughput`=388.5 turns/sec [PASS] |
| 22 | Concurrency | Unbounded queue / buffers | PASS | `enqueue_backlog_accepted`=256 pending_turns [PASS]; `enqueue_backlog_rejected`=744 rejected_turns [PASS]; `enqueue_1000_ms`=2.02 ms [INFO] |
| 23 | Concurrency | Blocking calls in async event loop | PASS | `py_blocking_sleep_in_async`=0 sites [PASS]; `py_blocking_http_in_async`=0 sites [PASS] |
| 24 | Concurrency | Middleware / monitoring pile-up | PASS | `session_logger_syncs_per_100_events`=2 fsyncs [PASS]; `go_sync_file_write_sites`=15 sites [INFO] |
| 25 | CPU | Catastrophic regex / heavy parsing on request path | PASS | `go_regex_compile_in_function`=0 sites [PASS]; `py_regex_compile_in_function`=0 sites [PASS]; `py_heavy_cpu_in_async`=0 sites [PASS] |
| 26 | CPU | CPU-heavy work inline (embeddings, TTS, audio) | PASS | `py_heavy_cpu_in_async`=0 sites [PASS] |
| 27 | Startup | Cold-start cost | PASS | `py_heavy_top_level_imports`=0 imports [PASS]; `faiss_index_import_ms`=32.88 ms [PASS] |
| 28 | Resources | Thread / goroutine leaks | INFO | `go_goroutine_spawn_sites`=83 sites [INFO] — 81 goroutine spawn sites detected (cancellation-aware in gateway tests). No soak/leak test exists yet; add a goroutine-count soak test around long-lived adapters/watchers if leak suspected. |
| 29 | Resources | Memory leak / identity-map bloat | INFO | No heap soak test in this pass. The queue backlog test shows 1000 pending turns are retained until drained, which is a bounded-workload concern when combined with the unbounded queue (item 22). |
| 30 | Observability | Logging / metric overhead & cardinality | PASS | `session_logger_syncs_per_100_events`=2 fsyncs [PASS]; `go_sync_file_write_sites`=15 sites [INFO] |
| 31 | CPU | Redundant recomputation | PASS | `search_empty_store_statements`=0 statements [PASS] |
| 32 | CPU | Algorithmic blowups (O(n^2)) | PASS | Review of temporal_ranker/context packing shows sorting over bounded candidate sets (probe_k capped, top_k small); no quadratic merge over unbounded rows found in this pass. |
| 33 | Concurrency | No backpressure / rate limiting | PASS | `enqueue_backlog_accepted`=256 pending_turns [PASS]; `enqueue_backlog_rejected`=744 rejected_turns [PASS] |
| 34 | Networking | DNS / TLS handshake per call | PASS | `provider_shared_http_clients`=2 instances [PASS] |
| 35 | Deployment | Cross-region, read replicas, proxies, compression | N/A | Backend is local-first (single-process Go gateway + Python plane, local SQLite, local FAISS). Cross-region/read-replica/proxy-hop/compression items do not apply unless a hosted deployment is introduced. |

## Static scan findings

| Kind | Count | Locations |
|---|---:|---|
| count_star | 5 | `src/orchestrator/session/sqlite_session_queries.go:464`; `src/orchestrator/session/sqlite_store.go:239`; `src/scheduler/store/store_history.go:82`; `src/memory/storage/sqlite_repository.py:324`; `src/memory/storage/sqlite_repository.py:333` |
| go_goroutine_spawn | 83 | `src/adapters/cli/repl.go:588`; `src/adapters/cli/repl.go:618`; `src/adapters/telegram/adapter.go:140`; `src/adapters/telegram/service.go:167`; `src/adapters/telegram/service.go:174`; `src/adapters/telegram/service.go:417`; `src/adapters/telegram/service.go:588`; `src/adapters/telegram/service.go:812` (+75 more) |
| go_loop_db_calls | 7 | `src/orchestrator/session/sqlite_session_queries.go:262`; `src/orchestrator/session/sqlite_store.go:71`; `src/orchestrator/session/sqlite_store.go:154`; `src/orchestrator/session/sqlite_store.go:227`; `src/scheduler/store/store.go:58`; `src/scheduler/store/store.go:182`; `src/signals/store.go:55` |
| go_loop_remote_calls | 3 | `src/connectors/google_connector/calendar/calendar_colors.go:148`; `src/connectors/google_connector/classroom/classroom_courses.go:285`; `src/connectors/google_connector/classroom/classroom_posts.go:280` |
| go_sync_file_write | 15 | `src/adapters/telegram/restarter.go:366`; `src/adapters/telegram/turn_runner.go:521`; `src/bootstrap/web_attachments_service.go:55`; `src/bootstrap/web_config_service.go:588`; `src/bootstrap/web_memory_service.go:291`; `src/bootstrap/web_telegram_login.go:212`; `src/bootstrap/web_telegram_setup_service.go:421`; `src/context/context_spillover.go:71` (+7 more) |
| offset_pagination | 2 | `src/orchestrator/session/sqlite_session_queries.go:93`; `src/orchestrator/session/sqlite_session_queries.go:94` |
| py_loop_db_calls | 1 | `src/memory/storage/sqlite_repository.py:96` |
| py_sqlite_connect | 1 | `src/memory/storage/sqlite_repository.py:25` |

## All measurements

| Suite | Area | Check | Items | Status | Value | Unit | Detail |
|---|---|---|---|---|---:|---|---|
| go | session-sqlite | `get_session_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH sessions USING INDEX sqlite_autoindex_sessions_1 (session_id=?) |
| go | session-sqlite | `list_sessions_user_filter_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH sessions USING INDEX idx_sessions_user_updated_id (user_id=?) |
| go | session-sqlite | `list_sessions_no_filter_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SCAN sessions USING INDEX idx_sessions_updated |
| go | session-sqlite | `list_sessions_deep_offset_plan` | 4,2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SCAN sessions USING INDEX idx_sessions_updated |
| go | session-sqlite | `list_sessions_search_fts_plan` | 6 | PASS | 0 | full_scan | uses_index=true temp_btree=true plan=SEARCH sessions USING INTEGER PRIMARY KEY (rowid=?) ; LIST SUBQUERY 1 ; SCAN sessions_fts VIRTUAL TABLE INDEX 0:M3 ; USE TEMP B-TREE FOR ORDER BY |
| go | session-sqlite | `list_sessions_keyset_plan` | 4,2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH sessions USING INDEX idx_sessions_updated ((updated_at,session_id)<(?,?)) |
| go | session-sqlite | `list_session_titles_plan` | 3,2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SCAN sessions USING INDEX idx_sessions_updated |
| go | session-sqlite | `history_after_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH messages USING INDEX idx_messages_session (session_id=? AND id>?) |
| go | session-sqlite | `pending_checkpoints_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH checkpoints USING INDEX idx_checkpoints_session_status_created (session_id=? AND status=?) |
| go | session-sqlite | `needs_approval_exists_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SCAN sessions USING INDEX idx_sessions_updated ; SEARCH c EXISTS USING COVERING INDEX idx_checkpoints_session_status_created (session_id=? AND status=?) |
| go | session-sqlite | `fork_messages_scan_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH messages USING COVERING INDEX idx_messages_session (session_id=?) |
| go | session-sqlite | `index_count` | 2 | INFO | 9 | indexes | sessions/messages/checkpoints/tool_audit_log indexes created by schema |
| go | session-sqlite | `get_session_statements` | 1 | INFO | 1 | statements | queries=1 execs=0 begins=0 commits=0 |
| go | session-sqlite | `list_sessions_statements` | 1 | INFO | 1 | statements | queries=1 execs=0 begins=0 commits=0 |
| go | session-sqlite | `history_after_statements` | 1 | INFO | 1 | statements | queries=1 execs=0 begins=0 commits=0 |
| go | session-sqlite | `list_titles_statements` | 1 | INFO | 1 | statements | queries=1 execs=0 begins=0 commits=0 |
| go | session-sqlite | `pending_checkpoints_statements` | 1 | INFO | 1 | statements | queries=1 execs=0 begins=0 commits=0 |
| go | session-sqlite | `fork_session_inserts_per_message` | 1,9 | PASS | 0.0167 | statements/message | messages=60 message_inserts=1 total_statements=5 begins=1 commits=1 (single bulk INSERT ... SELECT in one transaction) |
| go | session-sqlite | `get_session_ms_p95` | 2 | INFO | 0.027 | ms_p95 | iterations=30 p50_ms=0.020 |
| go | session-sqlite | `list_sessions_50_ms_p95` | 2 | INFO | 0.124 | ms_p95 | iterations=30 p50_ms=0.095 |
| go | session-sqlite | `list_sessions_no_filter_50_ms_p95` | 2,3 | INFO | 0.349 | ms_p95 | iterations=30 p50_ms=0.237 |
| go | session-sqlite | `list_sessions_search_ms_p95` | 6 | INFO | 1.02 | ms_p95 | iterations=10 p50_ms=0.785 |
| go | session-sqlite | `history_200_ms_p95` | 2 | INFO | 0.295 | ms_p95 | iterations=30 p50_ms=0.237 |
| go | session-sqlite | `list_session_titles_ms_p95` | 3 | INFO | 0.446 | ms_p95 | iterations=30 p50_ms=0.286 |
| go | session-sqlite | `pending_checkpoints_ms_p95` | 2 | INFO | 0.065 | ms_p95 | iterations=30 p50_ms=0.051 |
| go | session-sqlite | `concurrent_append_writes` | 8,7 | PASS | 0 | errors | goroutines=8 writes_each=20 total_writes=160 elapsed_ms=13.0 |
| go | session-sqlite | `history_default_cap` | 3 | PASS | 50 | rows | limit<=0 defaults to 200 rows; seeded 50 rows for this session |
| go | scheduler-sqlite | `get_item_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH scheduled_items USING INDEX sqlite_autoindex_scheduled_items_1 (id=?) |
| go | scheduler-sqlite | `list_items_status_plan` | 2,3 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH scheduled_items USING INDEX idx_sched_status_created (status=?) |
| go | scheduler-sqlite | `list_items_no_filter_plan` | 2,3 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SCAN scheduled_items USING INDEX idx_sched_created |
| go | scheduler-sqlite | `list_event_items_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH scheduled_items USING INDEX idx_sched_status_created (status=?) |
| go | scheduler-sqlite | `list_due_items_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=true plan=MULTI-INDEX OR ; INDEX 1 ; SEARCH scheduled_items USING INDEX idx_sched_status_next (status=? AND next_run_at>? AND next_run_at<?) ; INDEX 2 ; SEARCH scheduled_items USING INDEX idx_sched_status_created (status=?) ; USE TEMP B-TREE FOR ORDER BY |
| go | scheduler-sqlite | `list_history_item_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH scheduler_run_history USING COVERING INDEX idx_sched_history_item (item_id=?) |
| go | scheduler-sqlite | `list_history_all_plan` | 2,3 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SCAN scheduler_run_history USING COVERING INDEX idx_sched_history_id |
| go | scheduler-sqlite | `count_runs_plan` | 5 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SCAN scheduler_run_history USING COVERING INDEX idx_sched_history_id |
| go | scheduler-sqlite | `list_items_statements` | 1 | INFO | 1 | statements |  |
| go | scheduler-sqlite | `list_due_items_statements` | 1 | INFO | 1 | statements |  |
| go | scheduler-sqlite | `list_history_statements` | 1 | INFO | 1 | statements |  |
| go | scheduler-sqlite | `count_runs_statements` | 1,5 | INFO | 1 | statements |  |
| go | scheduler-sqlite | `list_items_status_ms_p95` | 2 | INFO | 2.52 | ms_p95 | iterations=20 rows_items=500 rows_history=5000 |
| go | scheduler-sqlite | `list_due_items_ms_p95` | 2 | INFO | 4.6 | ms_p95 | iterations=20 rows_items=500 rows_history=5000 |
| go | scheduler-sqlite | `list_history_item_ms_p95` | 2 | INFO | 0.087 | ms_p95 | iterations=30 rows_items=500 rows_history=5000 |
| go | scheduler-sqlite | `count_runs_ms_p95` | 5 | INFO | 0.024 | ms_p95 | iterations=20 rows_items=500 rows_history=5000 |
| go | scheduler-sqlite | `record_run_statements` | 1,9 | INFO | 1 | statements |  |
| go | signals-sqlite | `get_task_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH signal_tasks USING INDEX sqlite_autoindex_signal_tasks_1 (id=?) |
| go | signals-sqlite | `list_tasks_by_signal_plan` | 2,3 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH signal_tasks USING INDEX idx_signal_tasks_signal_created (signal=? AND enabled=?) |
| go | signals-sqlite | `list_tasks_no_filter_plan` | 2,3 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SCAN signal_tasks USING INDEX idx_signal_tasks_created |
| go | signals-sqlite | `list_runs_by_task_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH signal_runs USING COVERING INDEX idx_signal_runs_task (task_id=?) |
| go | signals-sqlite | `list_runs_all_plan` | 2,3 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SCAN signal_runs USING COVERING INDEX idx_signal_runs_id |
| go | signals-sqlite | `list_tasks_statements` | 1 | INFO | 1 | statements |  |
| go | signals-sqlite | `list_runs_statements` | 1 | INFO | 1 | statements |  |
| go | signals-sqlite | `list_tasks_by_signal_ms_p95` | 2 | INFO | 0.108 | ms_p95 | iterations=20 rows_tasks=300 rows_runs=3000 |
| go | signals-sqlite | `list_runs_by_task_ms_p95` | 2 | INFO | 0.1 | ms_p95 | iterations=30 rows_tasks=300 rows_runs=3000 |
| go | signals-sqlite | `record_run_statements` | 1,9 | INFO | 1 | statements |  |
| go | gmail-connector | `list_messages_remote_requests` | 11 | PASS | 2 | http_requests | items=50 list_requests=1 batch_requests=1 fallback_detail_requests=0 |
| go | gmail-connector | `list_messages_max_inflight` | 12 | PASS | 1 | concurrent_http_requests | batch_used=true fallback_parallel_pool=8 |
| go | gmail-connector | `list_messages_elapsed` | 11,12 | INFO | 3.67 | ms | 500us simulated latency; Gmail batch endpoint collapses N+1 metadata fetches into one request |
| go | gmail-connector | `list_limit_clamped` | 13,3 | PASS | 50 | maxResults | requested=1000 cap=50 list_requests=1 |
| go | gmail-connector | `list_page_requests` | 13 | PASS | 1 | list_requests | single list page fetched (no unbounded nextPageToken loop) |
| go | gmail-connector | `token_cache_reused` | 17 | PASS | 2 | calls_served_from_cache | second call succeeded after token file deletion, proving in-memory token cache is used |
| go | gateway-queue | `enqueue_backlog_accepted` | 22,33 | PASS | 256 | pending_turns | bounded autonomous lane capacity=256; accepted=256 rejected=744 |
| go | gateway-queue | `enqueue_backlog_rejected` | 22,33 | PASS | 744 | rejected_turns | ErrQueueFull returned after capacity=256; stats_rejected=744 |
| go | gateway-queue | `enqueue_1000_ms` | 22 | INFO | 2.02 | ms | avg_us_per_attempt=2.02 |
| go | gateway-queue | `interactive_lane_hol_wait` | 21 | PASS | 0.034 | ms | completed_while_slow_active=true workers=4 |
| go | gateway-queue | `autonomous_lane_wait` | 21 | PASS | 0.03 | ms | interactive_wait_ms=0.034 auto_wait_ms=0.030 |
| go | gateway-queue | `autonomous_throughput` | 12,21 | PASS | 388.5 | turns/sec | turns=20 each_sleep=10ms total_elapsed_ms=51.48 serial_baseline_ms=200 (single autonomous worker => head-of-line) |
| go | gateway-logger | `session_logger_syncs_per_100_events` | 24,30 | PASS | 2 | fsyncs | 101 events (100 status updates + terminal turn complete) with 2s batched fsync interval |
| static | scanner | `go_loop_remote_calls` | 11,12 | INFO | 3 | sites | loops containing remote calls (Go); runtime tests gate actual N+1 paths \| locations: src/connectors/google_connector/calendar/calendar_colors.go:148, src/connectors/google_connector/classroom/classroom_courses.go:285, src/connectors/google_connector/classroom/classroom_posts.go:280 |
| static | scanner | `go_loop_db_calls` | 1,9 | INFO | 7 | sites | loops containing DB calls (Go); runtime statement counts gate hot paths \| locations: src/orchestrator/session/sqlite_session_queries.go:262, src/orchestrator/session/sqlite_store.go:71, src/orchestrator/session/sqlite_store.go:154, src/orchestrator/session/sqlite_store.go:227, src/scheduler/store/store.go:58, src/scheduler/store/store.go:182, src/signals/store.go:55 |
| static | scanner | `py_loop_db_calls` | 1,9 | INFO | 1 | sites | loops containing DB calls (Python); runtime statement counts gate hot paths \| locations: src/memory/storage/sqlite_repository.py:96 |
| static | scanner | `py_loop_http_calls` | 11,12 | INFO | 0 | sites | loops containing HTTP calls (Python); runtime tests gate actual fan-out |
| static | scanner | `go_sql_literal_without_limit` | 3 | PASS | 0 | queries | multiline SELECT literals without LIMIT |
| static | scanner | `py_unbounded_fetchall` | 3 | PASS | 0 | sites | fetchall without nearby LIMIT |
| static | scanner | `leading_wildcard_like` | 6 | PASS | 0 | sites | LIKE percentage-prefixed search predicates |
| static | scanner | `offset_pagination` | 4 | INFO | 2 | sites | OFFSET pagination sites (keyset cursor path and query plans verified at runtime) \| locations: src/orchestrator/session/sqlite_session_queries.go:93, src/orchestrator/session/sqlite_session_queries.go:94 |
| static | scanner | `count_star` | 5 | INFO | 5 | sites | COUNT(*) sites (review hot paths) \| locations: src/orchestrator/session/sqlite_session_queries.go:464, src/orchestrator/session/sqlite_store.go:239, src/scheduler/store/store_history.go:82, src/memory/storage/sqlite_repository.py:324, src/memory/storage/sqlite_repository.py:333 |
| static | scanner | `go_http_client_without_timeout` | 14 | PASS | 0 | clients | http.Client without Timeout |
| static | scanner | `py_http_client_without_timeout` | 14 | PASS | 0 | clients | Python HTTP clients without explicit timeout |
| static | scanner | `py_http_client_in_function` | 16 | PASS | 0 | clients | HTTP clients constructed inside functions (no shared pool) |
| static | scanner | `py_sqlite_connect_sites` | 7,16 | PASS | 1 | sites | sqlite3.connect call sites (one persistent factory expected; runtime tests verify reuse) \| locations: src/memory/storage/sqlite_repository.py:25 |
| static | scanner | `fixed_retry_sleep_sites` | 15 | PASS | 0 | sites | fixed-duration sleeps on fallback/retry paths (no jitter) |
| static | scanner | `go_regex_compile_in_function` | 25 | PASS | 0 | sites | regex compiled inside functions (Go) |
| static | scanner | `py_regex_compile_in_function` | 25 | PASS | 0 | sites | regex compiled inside functions (Python) |
| static | scanner | `py_blocking_sleep_in_async` | 23 | PASS | 0 | sites | blocking time.sleep inside async functions |
| static | scanner | `py_blocking_http_in_async` | 23 | PASS | 0 | sites | blocking requests calls inside async functions |
| static | scanner | `py_heavy_cpu_in_async` | 26,25 | PASS | 0 | sites | heavy parsing/embedding/audio libraries referenced inside async functions |
| static | scanner | `go_goroutine_spawn_sites` | 28 | INFO | 83 | sites | goroutine spawn sites (review cancellation/leaks) \| locations: src/adapters/cli/repl.go:588, src/adapters/cli/repl.go:618, src/adapters/telegram/adapter.go:140, src/adapters/telegram/service.go:167, src/adapters/telegram/service.go:174, src/adapters/telegram/service.go:417, src/adapters/telegram/service.go:588, src/adapters/telegram/service.go:812 |
| static | scanner | `select_star_sites` | 20 | PASS | 0 | sites | SELECT * occurrences (Go + Python) |
| static | scanner | `go_sync_file_write_sites` | 24,30 | INFO | 15 | sites | synchronous file write sites in Go (includes intentional one-off durable writes; runtime tests gate hot paths) \| locations: src/adapters/telegram/restarter.go:366, src/adapters/telegram/turn_runner.go:521, src/bootstrap/web_attachments_service.go:55, src/bootstrap/web_config_service.go:588, src/bootstrap/web_memory_service.go:291, src/bootstrap/web_telegram_login.go:212, src/bootstrap/web_telegram_setup_service.go:421, src/context/context_spillover.go:71 |
| static | scanner | `py_heavy_top_level_imports` | 27 | PASS | 0 | imports | heavy libraries imported at process startup |
| static | scanner | `files_scanned` |  | INFO | 548 | files | go=362 python=186 |
| python | memory-sqlite | `find_exact_active_fact_plan` | 6 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING COVERING INDEX idx_memories_exact_active (category=? AND is_active=? AND normalized_content=?) |
| python | memory-sqlite | `find_exact_non_sargable_predicate` | 6 | PASS | 0 | non_sargable | normalized_content column with composite index idx_memories_exact_active(category, is_active, normalized_content) |
| python | memory-sqlite | `get_by_id_plan` | 2 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING INDEX sqlite_autoindex_episodic_memories_1 (id=?) |
| python | memory-sqlite | `hydrate_100_plan` | 1,2 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING COVERING INDEX idx_memories_active (is_active=? AND rowid=?) |
| python | memory-sqlite | `count_active_plan` | 5 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING COVERING INDEX idx_memories_active (is_active=?) |
| python | memory-sqlite | `count_unembedded_plan` | 5 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING INDEX idx_memories_active (is_active=?) |
| python | memory-sqlite | `rebuild_list_plan` | 3,2 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING INDEX idx_memories_active (is_active=?) |
| python | memory-sqlite | `update_embedding_in_plan` | 2 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING INTEGER PRIMARY KEY (rowid=?) |
| python | memory-sqlite | `index_count` | 2 | INFO | 4 | indexes | idx_memories_active, idx_memories_cat, idx_memories_exact_active, idx_memories_time |
| python | memory-sqlite | `sqlite_pragmas` | 7 | PASS | 1 | configured | journal_mode=wal busy_timeout=5000 |
| python | memory-sqlite | `get_by_id_statements` | 1 | INFO | 1 | statements | connections_opened=0 pragmas=0 |
| python | memory-sqlite | `get_by_id_connections_opened` | 7,16 | PASS | 0 | connections | persistent repository connection reused; no new connection or PRAGMAs per method call |
| python | memory-sqlite | `find_exact_statements` | 1 | INFO | 1 | statements | connections_opened=0 pragmas=0 |
| python | memory-sqlite | `find_exact_connections_opened` | 7,16 | PASS | 0 | connections | persistent repository connection reused; no new connection or PRAGMAs per method call |
| python | memory-sqlite | `hydrate_100_statements` | 1 | INFO | 1 | statements | connections_opened=0 pragmas=0 |
| python | memory-sqlite | `hydrate_100_connections_opened` | 7,16 | PASS | 0 | connections | persistent repository connection reused; no new connection or PRAGMAs per method call |
| python | memory-sqlite | `count_active_statements` | 1 | INFO | 1 | statements | connections_opened=0 pragmas=0 |
| python | memory-sqlite | `count_active_connections_opened` | 7,16 | PASS | 0 | connections | persistent repository connection reused; no new connection or PRAGMAs per method call |
| python | memory-sqlite | `count_unembedded_statements` | 1 | INFO | 1 | statements | connections_opened=0 pragmas=0 |
| python | memory-sqlite | `count_unembedded_connections_opened` | 7,16 | PASS | 0 | connections | persistent repository connection reused; no new connection or PRAGMAs per method call |
| python | memory-sqlite | `insert_record_statements` | 1 | INFO | 1 | statements | connections_opened=0 pragmas=0 |
| python | memory-sqlite | `insert_record_connections_opened` | 7,16 | PASS | 0 | connections | persistent repository connection reused; no new connection or PRAGMAs per method call |
| python | memory-sqlite | `update_embedding_50_statements` | 1 | INFO | 1 | statements | connections_opened=0 pragmas=0 |
| python | memory-sqlite | `update_embedding_50_connections_opened` | 7,16 | PASS | 0 | connections | persistent repository connection reused; no new connection or PRAGMAs per method call |
| python | memory-sqlite | `insert_100_records_connections` | 9,7 | PASS | 0 | connections | elapsed_ms=3.24 additional_connections=0 (persistent connection reused) |
| python | memory-sqlite | `insert_100_records_ms` | 9,7 | INFO | 3.24 | ms | 100 individual insert_record calls on persistent connection (one commit each) |
| python | memory-sqlite | `get_by_id_ms_p95` | 2 | INFO | 0.0137 | ms_p95 | iterations=20 rows=5000 |
| python | memory-sqlite | `find_exact_ms_p95` | 6 | INFO | 0.0039 | ms_p95 | iterations=20 rows=5000 |
| python | memory-sqlite | `hydrate_100_ms_p95` | 1 | INFO | 0.3213 | ms_p95 | iterations=20 rows=5000 |
| python | memory-sqlite | `count_active_ms_p95` | 5 | INFO | 0.0882 | ms_p95 | iterations=20 rows=5000 |
| python | memory-sqlite | `count_unembedded_ms_p95` | 5 | INFO | 0.2594 | ms_p95 | iterations=20 rows=5000 |
| python | memory-sqlite | `search_empty_store_statements` | 31,5 | PASS | 0 | statements | warm clean index skips count_active + count_unembedded_active reconciliation probes |
| python | startup | `faiss_index_import_ms` | 27 | PASS | 32.88 | ms | faiss is lazily imported on first FaissIndexManager initialization |
| python | provider-http | `provider_shared_http_clients` | 16,34 | PASS | 2 | instances | anthropic_ids=1 ollama_ids=1 reused across streams |
| python | provider-http | `google_fallback_backoff_jitter` | 15 | PASS | 64 | distinct_delays | attempt0_max=0.4796s attempt4_max=4.9935s |

## How to rerun

```bash
make perf-audit              # full audit + fresh report under reports/perf-audit/
make perf-audit-go           # Go perf tests only (PERF_METRIC lines on stdout)
make perf-audit-py           # Python perf tests only (pytest -m perf -s)
cd backend && go test -run '^TestPerf' -v ./src/orchestrator/session ./src/scheduler/store ./src/signals ./src/connectors/google_connector/gmail ./src/gateway
cd backend && ../.venv/bin/pytest -m perf -s
```

_Raw command output is saved next to this report; JSON report has the same data in machine-readable form._

