# Backend Performance Audit Report — 2026-12-30T17:41:39+05:30

**Label:** `initial`  
**Git commit:** `f0ed098`  
**Go:** `go version go1.27.4-X:nodwarf5 linux/amd64`  

## Headline numbers

| Checklist items | Count |
|---|---:|
| PASS | 9 |
| WARN | 20 |
| FAIL | 0 |
| INFO | 5 |
| N/A | 1 |
| **Total** | **35** |

**Metrics captured:** 121 (PASS 34, WARN 41, FAIL 0, INFO 46)
**Static scan coverage:** 357 Go files + 182 Python files

### Test suites

| Suite | Status | Tests | Duration | Raw output |
|---|---|---|---:|---|
| static-scan | PASS | 136 findings across 16 kinds | 699 ms | `` |
| go-perf | PASS | 17 passed, 0 failed | 1161 ms | `reports/perf-audit/raw/2026-12-30_174139_go_perf_tests.txt` |
| python-perf | PASS | 9 passed, 3 warnings in 1.88s | 2479 ms | `reports/perf-audit/raw/2026-12-30_174139_python_perf_tests.txt` |
| existing-timeout-tests | PASS | 7 passed, 1 warning in 1.82s | 2754 ms | `reports/perf-audit/raw/2026-12-30_174139_existing_timeout_tests.txt` |

## Key findings (WARN / FAIL items)

| # | Group | Check | Status | Measured / evidence |
|---|---|---|---|---|
| 1 | Database | N+1 queries (DB) | WARN | `fork_session_inserts_per_message`=1 statements/message [WARN]; `go_loop_db_calls`=7 sites [WARN]; `py_loop_db_calls`=1 sites [WARN] |
| 2 | Database | Missing or unused indexes | WARN | `list_sessions_no_filter_plan`=1 full_scan [WARN]; `list_sessions_deep_offset_plan`=1 full_scan [WARN]; `list_session_titles_plan`=1 full_scan [WARN]; `needs_approval_exists_plan`=1 full_scan [WARN] (+4 more) |
| 3 | Database | Unbounded queries | WARN | `list_session_titles_plan`=1 full_scan [WARN]; `list_items_no_filter_plan`=1 full_scan [WARN]; `list_history_all_plan`=1 full_scan [WARN]; `list_tasks_no_filter_plan`=1 full_scan [WARN] (+3 more) |
| 4 | Database | OFFSET deep pagination | WARN | `list_sessions_deep_offset_plan`=1 full_scan [WARN]; `offset_pagination`=2 sites [WARN] |
| 5 | Database | Full COUNT(*) on list metadata | WARN | `search_empty_store_statements`=2 statements [WARN] |
| 6 | Database | Non-sargable predicates | WARN | `list_sessions_search_like_plan`=1 full_scan [WARN]; `leading_wildcard_like`=1 sites [WARN]; `find_exact_non_sargable_predicate`=1 non_sargable [WARN] |
| 7 | Database | Connection handling (WAL, busy_timeout, pooling) | WARN | `py_sqlite_connect_sites`=1 sites [WARN]; `get_by_id_connections_opened`=1 connections [WARN]; `find_exact_connections_opened`=1 connections [WARN]; `hydrate_100_connections_opened`=1 connections [WARN] (+5 more) |
| 9 | Database | Bulk writes one-by-one | WARN | `fork_session_inserts_per_message`=1 statements/message [WARN]; `go_loop_db_calls`=7 sites [WARN]; `py_loop_db_calls`=1 sites [WARN]; `insert_100_records_connections`=100 connections [WARN] |
| 11 | Remote calls | N+1 remote calls | WARN | `list_messages_remote_requests`=51 http_requests [WARN]; `go_loop_remote_calls`=4 sites [WARN]; `py_loop_http_calls`=0 sites [WARN] |
| 12 | Remote calls | Serial dependent calls / fan-out | WARN | `list_messages_max_inflight`=1 concurrent_http_requests [WARN]; `autonomous_throughput`=98.07 turns/sec [WARN]; `go_loop_remote_calls`=4 sites [WARN]; `py_loop_http_calls`=0 sites [WARN] |
| 15 | Remote calls | Retries without backoff / jitter | WARN | `fixed_retry_sleep_sites`=2 sites [WARN] |
| 16 | Remote calls | No connection reuse | WARN | `py_http_client_in_function`=2 clients [WARN]; `py_sqlite_connect_sites`=1 sites [WARN]; `get_by_id_connections_opened`=1 connections [WARN]; `find_exact_connections_opened`=1 connections [WARN] (+5 more) |
| 21 | Concurrency | Head-of-line blocking | WARN | `interactive_lane_hol_wait`=50.3 ms [WARN]; `autonomous_throughput`=98.07 turns/sec [WARN] |
| 22 | Concurrency | Unbounded queue / buffers | WARN | `enqueue_backlog_accepted`=1000 pending_turns [WARN] |
| 24 | Concurrency | Middleware / monitoring pile-up | WARN | `go_sync_file_write_sites`=14 sites [WARN] |
| 25 | CPU | Catastrophic regex / heavy parsing on request path | WARN | `go_regex_compile_in_function`=6 sites [WARN]; `py_regex_compile_in_function`=3 sites [WARN] |
| 27 | Startup | Cold-start cost | WARN | `py_heavy_top_level_imports`=1 imports [WARN]; `faiss_index_import_ms`=160.2 ms [WARN] |
| 30 | Observability | Logging / metric overhead & cardinality | WARN | `go_sync_file_write_sites`=14 sites [WARN] |
| 31 | CPU | Redundant recomputation | WARN | `search_empty_store_statements`=2 statements [WARN] |
| 33 | Concurrency | No backpressure / rate limiting | WARN | `enqueue_backlog_accepted`=1000 pending_turns [WARN] |

## Full checklist (35 items)

| # | Group | Check | Status | Key numbers / evidence |
|---|---|---|---|---|
| 1 | Database | N+1 queries (DB) | WARN | `get_session_statements`=1 statements [INFO]; `list_sessions_statements`=1 statements [INFO]; `history_after_statements`=1 statements [INFO]; `list_titles_statements`=1 statements [INFO]; +21 more metrics |
| 2 | Database | Missing or unused indexes | WARN | `get_session_plan`=0 full_scan [PASS]; `list_sessions_user_filter_plan`=0 full_scan [PASS]; `list_sessions_no_filter_plan`=1 full_scan [WARN]; `list_sessions_deep_offset_plan`=1 full_scan [WARN]; +34 more metrics |
| 3 | Database | Unbounded queries | WARN | `list_session_titles_plan`=1 full_scan [WARN]; `list_sessions_no_filter_50_ms_p95`=0.655 ms_p95 [INFO]; `list_session_titles_ms_p95`=0.414 ms_p95 [INFO]; `history_default_cap`=50 rows [PASS]; +10 more metrics |
| 4 | Database | OFFSET deep pagination | WARN | `list_sessions_deep_offset_plan`=1 full_scan [WARN]; `offset_pagination`=2 sites [WARN] |
| 5 | Database | Full COUNT(*) on list metadata | WARN | `count_runs_plan`=0 full_scan [PASS]; `count_runs_statements`=1 statements [INFO]; `count_runs_ms_p95`=0.015 ms_p95 [INFO]; `count_star`=4 sites [INFO]; +5 more metrics |
| 6 | Database | Non-sargable predicates | WARN | `list_sessions_search_like_plan`=1 full_scan [WARN]; `list_sessions_search_ms_p95`=0.683 ms_p95 [INFO]; `leading_wildcard_like`=1 sites [WARN]; `find_exact_active_fact_plan`=0 full_scan [PASS]; +2 more metrics |
| 7 | Database | Connection handling (WAL, busy_timeout, pooling) | WARN | `concurrent_append_writes`=0 errors [PASS]; `py_sqlite_connect_sites`=1 sites [WARN]; `sqlite_pragmas`=1 configured [PASS]; `get_by_id_connections_opened`=1 connections [WARN]; +8 more metrics |
| 8 | Database | Lock contention on concurrent writes | PASS | `concurrent_append_writes`=0 errors [PASS] |
| 9 | Database | Bulk writes one-by-one | WARN | `fork_session_inserts_per_message`=1 statements/message [WARN]; `record_run_statements`=1 statements [INFO]; `record_run_statements`=1 statements [INFO]; `go_loop_db_calls`=7 sites [WARN]; +3 more metrics |
| 10 | Database | ORM / repository hook overhead | PASS | No ORM is used; SQL is explicit in the Go stores and Python repository. Measured repository methods issue exactly 1 SQL statement each (see item 1 metrics). Per-call connection/commit overhead is tracked under items 7 and 9. |
| 11 | Remote calls | N+1 remote calls | WARN | `list_messages_remote_requests`=51 http_requests [WARN]; `list_messages_elapsed`=60.53 ms [INFO]; `go_loop_remote_calls`=4 sites [WARN]; `py_loop_http_calls`=0 sites [WARN] |
| 12 | Remote calls | Serial dependent calls / fan-out | WARN | `list_messages_max_inflight`=1 concurrent_http_requests [WARN]; `list_messages_elapsed`=60.53 ms [INFO]; `autonomous_throughput`=98.07 turns/sec [WARN]; `go_loop_remote_calls`=4 sites [WARN]; +1 more metrics |
| 13 | Remote calls | Chatty pagination | PASS | `list_limit_clamped`=50 maxResults [PASS]; `list_page_requests`=1 list_requests [PASS] |
| 14 | Remote calls | Missing timeouts / cancellation | PASS | `go_http_client_without_timeout`=0 clients [PASS]; `py_http_client_without_timeout`=0 clients [PASS] |
| 15 | Remote calls | Retries without backoff / jitter | WARN | `fixed_retry_sleep_sites`=2 sites [WARN] |
| 16 | Remote calls | No connection reuse | WARN | `py_http_client_in_function`=2 clients [WARN]; `py_sqlite_connect_sites`=1 sites [WARN]; `get_by_id_connections_opened`=1 connections [WARN]; `find_exact_connections_opened`=1 connections [WARN]; +5 more metrics |
| 17 | Remote calls | Auth / token refresh on hot path | PASS | `token_cache_reused`=2 calls_served_from_cache [PASS] |
| 18 | Caching | Cache stampede / penetration | INFO | No shared TTL cache sits on the HTTP request path; only the in-process Google token cache (validated by item 17) and static catalogs. No stampede exposure found in this pass. If a TTL cache is added, add jittered expiry + singleflight tests. |
| 19 | Payload | Serialization overhead | INFO | No JSON serialization micro-benchmark exists in this pass. Session histories are capped (default 200 rows) and tool outputs spill to artifacts, but encode time for the largest session/history payloads is not yet measured. |
| 20 | Payload | Oversized payloads / overfetching | PASS | `select_star_sites`=0 sites [PASS] |
| 21 | Concurrency | Head-of-line blocking | WARN | `interactive_lane_hol_wait`=50.3 ms [WARN]; `autonomous_lane_wait`=0.017 ms [PASS]; `autonomous_throughput`=98.07 turns/sec [WARN] |
| 22 | Concurrency | Unbounded queue / buffers | WARN | `enqueue_backlog_accepted`=1000 pending_turns [WARN]; `enqueue_1000_ms`=3.63 ms [INFO] |
| 23 | Concurrency | Blocking calls in async event loop | PASS | `py_blocking_sleep_in_async`=0 sites [PASS]; `py_blocking_http_in_async`=0 sites [PASS] |
| 24 | Concurrency | Middleware / monitoring pile-up | WARN | `go_sync_file_write_sites`=14 sites [WARN] |
| 25 | CPU | Catastrophic regex / heavy parsing on request path | WARN | `go_regex_compile_in_function`=6 sites [WARN]; `py_regex_compile_in_function`=3 sites [WARN]; `py_heavy_cpu_in_async`=0 sites [PASS] |
| 26 | CPU | CPU-heavy work inline (embeddings, TTS, audio) | PASS | `py_heavy_cpu_in_async`=0 sites [PASS] |
| 27 | Startup | Cold-start cost | WARN | `py_heavy_top_level_imports`=1 imports [WARN]; `faiss_index_import_ms`=160.2 ms [WARN] |
| 28 | Resources | Thread / goroutine leaks | INFO | `go_goroutine_spawn_sites`=81 sites [INFO] — 81 goroutine spawn sites detected (cancellation-aware in gateway tests). No soak/leak test exists yet; add a goroutine-count soak test around long-lived adapters/watchers if leak suspected. |
| 29 | Resources | Memory leak / identity-map bloat | INFO | No heap soak test in this pass. The queue backlog test shows 1000 pending turns are retained until drained, which is a bounded-workload concern when combined with the unbounded queue (item 22). |
| 30 | Observability | Logging / metric overhead & cardinality | WARN | `go_sync_file_write_sites`=14 sites [WARN] |
| 31 | CPU | Redundant recomputation | WARN | `search_empty_store_statements`=2 statements [WARN] |
| 32 | CPU | Algorithmic blowups (O(n^2)) | PASS | Review of temporal_ranker/context packing shows sorting over bounded candidate sets (probe_k capped, top_k small); no quadratic merge over unbounded rows found in this pass. |
| 33 | Concurrency | No backpressure / rate limiting | WARN | `enqueue_backlog_accepted`=1000 pending_turns [WARN] |
| 34 | Networking | DNS / TLS handshake per call | INFO | — |
| 35 | Deployment | Cross-region, read replicas, proxies, compression | N/A | Backend is local-first (single-process Go gateway + Python plane, local SQLite, local FAISS). Cross-region/read-replica/proxy-hop/compression items do not apply unless a hosted deployment is introduced. |

## Static scan findings

| Kind | Count | Locations |
|---|---:|---|
| count_star | 4 | `src/orchestrator/session/sqlite_store.go:189`; `src/scheduler/store/store_history.go:82`; `src/memory/storage/sqlite_repository.py:277`; `src/memory/storage/sqlite_repository.py:286` |
| fixed_retry_sleep | 2 | `src/models/providers/google.py:154`; `src/models/providers/google.py:225` |
| go_goroutine_spawn | 81 | `src/adapters/cli/repl.go:588`; `src/adapters/cli/repl.go:618`; `src/adapters/telegram/adapter.go:140`; `src/adapters/telegram/service.go:167`; `src/adapters/telegram/service.go:174`; `src/adapters/telegram/service.go:417`; `src/adapters/telegram/service.go:588`; `src/adapters/telegram/service.go:812` (+73 more) |
| go_loop_db_calls | 7 | `src/orchestrator/session/sqlite_session_queries.go:237`; `src/orchestrator/session/sqlite_session_queries.go:472`; `src/orchestrator/session/sqlite_store.go:71`; `src/orchestrator/session/sqlite_store.go:177`; `src/scheduler/store/store.go:58`; `src/scheduler/store/store.go:179`; `src/signals/store.go:55` |
| go_loop_remote_calls | 4 | `src/connectors/google_connector/calendar/calendar_colors.go:148`; `src/connectors/google_connector/classroom/classroom_courses.go:285`; `src/connectors/google_connector/classroom/classroom_posts.go:280`; `src/connectors/google_connector/gmail/gmail_compose.go:232` |
| go_regex_compile_in_function | 6 | `src/agents/research/AgentTools/tools.go:230`; `src/context/context_compactor.go:135`; `src/context/context_compactor.go:139`; `src/scheduler/scripts/script_functions_impl.go:199`; `src/tools/fs/fs_ripgrep.go:132`; `src/tools/sys/sys_media.go:68` |
| go_sql_literal_without_limit | 5 | `src/orchestrator/session/sqlite_session_queries.go:144`; `src/orchestrator/session/sqlite_session_queries.go:309`; `src/orchestrator/session/sqlite_session_queries.go:431`; `src/orchestrator/session/sqlite_session_queries.go:439`; `src/orchestrator/session/sqlite_store.go:429` |
| go_sync_file_write | 14 | `src/adapters/telegram/restarter.go:366`; `src/adapters/telegram/turn_runner.go:521`; `src/bootstrap/web_attachments_service.go:55`; `src/bootstrap/web_config_service.go:582`; `src/bootstrap/web_memory_service.go:291`; `src/context/context_spillover.go:70`; `src/gateway/catalog.go:494`; `src/gateway/session_file_logger.go:75` (+6 more) |
| leading_wildcard_like | 1 | `src/orchestrator/session/sqlite_session_queries.go:132` |
| offset_pagination | 2 | `src/orchestrator/session/sqlite_session_queries.go:84`; `src/orchestrator/session/sqlite_session_queries.go:85` |
| py_heavy_top_level_import | 1 | `src/memory/storage/faiss_index.py:8` |
| py_http_client_per_call | 2 | `src/models/providers/anthropic.py:59`; `src/models/providers/ollama.py:65` |
| py_loop_db_calls | 1 | `src/memory/storage/sqlite_repository.py:58` |
| py_regex_compile_in_function | 3 | `src/memory/vault/section_editor.py:11`; `src/memory/vault/section_editor.py:40`; `src/memory/vault/section_editor.py:69` |
| py_sqlite_connect | 1 | `src/memory/storage/sqlite_repository.py:22` |
| py_unbounded_fetchall | 2 | `src/memory/storage/sqlite_repository.py:201`; `src/memory/storage/sqlite_repository.py:271` |

## All measurements

| Suite | Area | Check | Items | Status | Value | Unit | Detail |
|---|---|---|---|---|---:|---|---|
| go | session-sqlite | `get_session_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH sessions USING INDEX sqlite_autoindex_sessions_1 (session_id=?) |
| go | session-sqlite | `list_sessions_user_filter_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=true plan=SEARCH sessions USING INDEX idx_sessions_user_updated (user_id=?) ; USE TEMP B-TREE FOR ORDER BY |
| go | session-sqlite | `list_sessions_no_filter_plan` | 2 | WARN | 1 | full_scan | uses_index=false temp_btree=true plan=SCAN sessions ; USE TEMP B-TREE FOR ORDER BY |
| go | session-sqlite | `list_sessions_deep_offset_plan` | 4,2 | WARN | 1 | full_scan | uses_index=false temp_btree=true plan=SCAN sessions ; USE TEMP B-TREE FOR ORDER BY |
| go | session-sqlite | `list_sessions_search_like_plan` | 6 | WARN | 1 | full_scan | uses_index=false temp_btree=true plan=SCAN sessions ; USE TEMP B-TREE FOR ORDER BY |
| go | session-sqlite | `list_session_titles_plan` | 3,2 | WARN | 1 | full_scan | uses_index=false temp_btree=false plan=SCAN sessions |
| go | session-sqlite | `history_after_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH messages USING INDEX idx_messages_session (session_id=? AND id>?) |
| go | session-sqlite | `pending_checkpoints_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=true plan=SEARCH checkpoints USING INDEX idx_checkpoints_session (session_id=? AND status=?) ; USE TEMP B-TREE FOR ORDER BY |
| go | session-sqlite | `needs_approval_exists_plan` | 2 | WARN | 1 | full_scan | uses_index=true temp_btree=true plan=SCAN sessions ; SEARCH c EXISTS USING COVERING INDEX idx_checkpoints_session (session_id=? AND status=?) ; USE TEMP B-TREE FOR ORDER BY |
| go | session-sqlite | `fork_messages_scan_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH messages USING COVERING INDEX idx_messages_session (session_id=?) |
| go | session-sqlite | `index_count` | 2 | INFO | 4 | indexes | sessions/messages/checkpoints/tool_audit_log indexes created by schema |
| go | session-sqlite | `get_session_statements` | 1 | INFO | 1 | statements | queries=1 execs=0 begins=0 commits=0 |
| go | session-sqlite | `list_sessions_statements` | 1 | INFO | 1 | statements | queries=1 execs=0 begins=0 commits=0 |
| go | session-sqlite | `history_after_statements` | 1 | INFO | 1 | statements | queries=1 execs=0 begins=0 commits=0 |
| go | session-sqlite | `list_titles_statements` | 1 | INFO | 1 | statements | queries=1 execs=0 begins=0 commits=0 |
| go | session-sqlite | `pending_checkpoints_statements` | 1 | INFO | 1 | statements | queries=1 execs=0 begins=0 commits=0 |
| go | session-sqlite | `fork_session_inserts_per_message` | 1,9 | WARN | 1 | statements/message | messages=60 message_inserts=60 total_statements=64 begins=1 commits=1 (single-row inserts in loop) |
| go | session-sqlite | `get_session_ms_p95` | 2 | INFO | 0.029 | ms_p95 | iterations=30 p50_ms=0.020 |
| go | session-sqlite | `list_sessions_50_ms_p95` | 2 | INFO | 0.114 | ms_p95 | iterations=30 p50_ms=0.102 |
| go | session-sqlite | `list_sessions_no_filter_50_ms_p95` | 2,3 | INFO | 0.655 | ms_p95 | iterations=30 p50_ms=0.591 |
| go | session-sqlite | `list_sessions_search_ms_p95` | 6 | INFO | 0.683 | ms_p95 | iterations=10 p50_ms=0.642 |
| go | session-sqlite | `history_200_ms_p95` | 2 | INFO | 0.191 | ms_p95 | iterations=30 p50_ms=0.147 |
| go | session-sqlite | `list_session_titles_ms_p95` | 3 | INFO | 0.414 | ms_p95 | iterations=30 p50_ms=0.160 |
| go | session-sqlite | `pending_checkpoints_ms_p95` | 2 | INFO | 0.07 | ms_p95 | iterations=30 p50_ms=0.048 |
| go | session-sqlite | `concurrent_append_writes` | 8,7 | PASS | 0 | errors | goroutines=8 writes_each=20 total_writes=160 elapsed_ms=13.7 |
| go | session-sqlite | `history_default_cap` | 3 | PASS | 50 | rows | limit<=0 defaults to 200 rows; seeded 50 rows for this session |
| go | scheduler-sqlite | `get_item_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH scheduled_items USING INDEX sqlite_autoindex_scheduled_items_1 (id=?) |
| go | scheduler-sqlite | `list_items_status_plan` | 2,3 | PASS | 0 | full_scan | uses_index=true temp_btree=true plan=SEARCH scheduled_items USING INDEX idx_sched_status_next (status=?) ; USE TEMP B-TREE FOR ORDER BY |
| go | scheduler-sqlite | `list_items_no_filter_plan` | 2,3 | WARN | 1 | full_scan | uses_index=false temp_btree=true plan=SCAN scheduled_items ; USE TEMP B-TREE FOR ORDER BY |
| go | scheduler-sqlite | `list_event_items_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=true plan=SEARCH scheduled_items USING INDEX idx_sched_status_next (status=?) ; USE TEMP B-TREE FOR ORDER BY |
| go | scheduler-sqlite | `list_due_items_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=true plan=MULTI-INDEX OR ; INDEX 1 ; SEARCH scheduled_items USING INDEX idx_sched_status_next (status=? AND next_run_at>? AND next_run_at<?) ; INDEX 2 ; SEARCH scheduled_items USING INDEX idx_sched_status_next (status=?) ; USE TEMP B-TREE FOR ORDER BY |
| go | scheduler-sqlite | `list_history_item_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH scheduler_run_history USING COVERING INDEX idx_sched_history_item (item_id=?) |
| go | scheduler-sqlite | `list_history_all_plan` | 2,3 | WARN | 1 | full_scan | uses_index=false temp_btree=false plan=SCAN scheduler_run_history |
| go | scheduler-sqlite | `count_runs_plan` | 5 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SCAN scheduler_run_history USING COVERING INDEX idx_sched_history_item |
| go | scheduler-sqlite | `list_items_statements` | 1 | INFO | 1 | statements |  |
| go | scheduler-sqlite | `list_due_items_statements` | 1 | INFO | 1 | statements |  |
| go | scheduler-sqlite | `list_history_statements` | 1 | INFO | 1 | statements |  |
| go | scheduler-sqlite | `count_runs_statements` | 1,5 | INFO | 1 | statements |  |
| go | scheduler-sqlite | `list_items_status_ms_p95` | 2 | INFO | 3.73 | ms_p95 | iterations=20 rows_items=500 rows_history=5000 |
| go | scheduler-sqlite | `list_due_items_ms_p95` | 2 | INFO | 5.88 | ms_p95 | iterations=20 rows_items=500 rows_history=5000 |
| go | scheduler-sqlite | `list_history_item_ms_p95` | 2 | INFO | 0.075 | ms_p95 | iterations=30 rows_items=500 rows_history=5000 |
| go | scheduler-sqlite | `count_runs_ms_p95` | 5 | INFO | 0.015 | ms_p95 | iterations=20 rows_items=500 rows_history=5000 |
| go | scheduler-sqlite | `record_run_statements` | 1,9 | INFO | 1 | statements |  |
| go | signals-sqlite | `get_task_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH signal_tasks USING INDEX sqlite_autoindex_signal_tasks_1 (id=?) |
| go | signals-sqlite | `list_tasks_by_signal_plan` | 2,3 | PASS | 0 | full_scan | uses_index=true temp_btree=true plan=SEARCH signal_tasks USING INDEX idx_signal_tasks_signal (signal=? AND enabled=?) ; USE TEMP B-TREE FOR ORDER BY |
| go | signals-sqlite | `list_tasks_no_filter_plan` | 2,3 | WARN | 1 | full_scan | uses_index=false temp_btree=true plan=SCAN signal_tasks ; USE TEMP B-TREE FOR ORDER BY |
| go | signals-sqlite | `list_runs_by_task_plan` | 2 | PASS | 0 | full_scan | uses_index=true temp_btree=false plan=SEARCH signal_runs USING COVERING INDEX idx_signal_runs_task (task_id=?) |
| go | signals-sqlite | `list_runs_all_plan` | 2,3 | WARN | 1 | full_scan | uses_index=false temp_btree=false plan=SCAN signal_runs |
| go | signals-sqlite | `list_tasks_statements` | 1 | INFO | 1 | statements |  |
| go | signals-sqlite | `list_runs_statements` | 1 | INFO | 1 | statements |  |
| go | signals-sqlite | `list_tasks_by_signal_ms_p95` | 2 | INFO | 0.088 | ms_p95 | iterations=20 rows_tasks=300 rows_runs=3000 |
| go | signals-sqlite | `list_runs_by_task_ms_p95` | 2 | INFO | 0.066 | ms_p95 | iterations=30 rows_tasks=300 rows_runs=3000 |
| go | signals-sqlite | `record_run_statements` | 1,9 | INFO | 1 | statements |  |
| go | gmail-connector | `list_messages_remote_requests` | 11 | WARN | 51 | http_requests | items=50 list_requests=1 detail_requests=50 requests_per_item=1.02 |
| go | gmail-connector | `list_messages_max_inflight` | 12 | WARN | 1 | concurrent_http_requests | detail fetches executed in a sequential loop; expected >1 when parallelized |
| go | gmail-connector | `list_messages_elapsed` | 11,12 | INFO | 60.53 | ms | 500us simulated latency per detail fetch |
| go | gmail-connector | `list_limit_clamped` | 13,3 | PASS | 50 | maxResults | requested=1000 cap=50 list_requests=1 |
| go | gmail-connector | `list_page_requests` | 13 | PASS | 1 | list_requests | single list page fetched (no unbounded nextPageToken loop) |
| go | gmail-connector | `token_cache_reused` | 17 | PASS | 2 | calls_served_from_cache | second call succeeded after token file deletion, proving in-memory token cache is used |
| go | gateway-queue | `enqueue_backlog_accepted` | 22,33 | WARN | 1000 | pending_turns | queue has no capacity bound; accepted 1000 queued turns before any worker started |
| go | gateway-queue | `enqueue_1000_ms` | 22 | INFO | 3.63 | ms | avg_us_per_enqueue=3.63 |
| go | gateway-queue | `interactive_lane_hol_wait` | 21 | WARN | 50.3 | ms | blocked_while_slow_active=true (single interactive worker serializes turns) |
| go | gateway-queue | `autonomous_lane_wait` | 21 | PASS | 0.017 | ms | interactive_wait_ms=50.295 auto_wait_ms=0.017 |
| go | gateway-queue | `autonomous_throughput` | 12,21 | WARN | 98.07 | turns/sec | turns=20 each_sleep=10ms total_elapsed_ms=203.93 serial_baseline_ms=200 (single autonomous worker => head-of-line) |
| static | scanner | `go_loop_remote_calls` | 11,12 | WARN | 4 | sites | loops containing remote calls (Go) \| locations: src/connectors/google_connector/calendar/calendar_colors.go:148, src/connectors/google_connector/classroom/classroom_courses.go:285, src/connectors/google_connector/classroom/classroom_posts.go:280, src/connectors/google_connector/gmail/gmail_compose.go:232 |
| static | scanner | `go_loop_db_calls` | 1,9 | WARN | 7 | sites | loops containing DB calls (Go) \| locations: src/orchestrator/session/sqlite_session_queries.go:237, src/orchestrator/session/sqlite_session_queries.go:472, src/orchestrator/session/sqlite_store.go:71, src/orchestrator/session/sqlite_store.go:177, src/scheduler/store/store.go:58, src/scheduler/store/store.go:179, src/signals/store.go:55 |
| static | scanner | `py_loop_db_calls` | 1,9 | WARN | 1 | sites | loops containing DB calls (Python) \| locations: src/memory/storage/sqlite_repository.py:58 |
| static | scanner | `py_loop_http_calls` | 11,12 | WARN | 0 | sites | loops containing HTTP calls (Python) |
| static | scanner | `go_sql_literal_without_limit` | 3 | WARN | 5 | queries | multiline SELECT literals without LIMIT \| locations: src/orchestrator/session/sqlite_session_queries.go:144, src/orchestrator/session/sqlite_session_queries.go:309, src/orchestrator/session/sqlite_session_queries.go:431, src/orchestrator/session/sqlite_session_queries.go:439, src/orchestrator/session/sqlite_store.go:429 |
| static | scanner | `py_unbounded_fetchall` | 3 | WARN | 2 | sites | fetchall without nearby LIMIT \| locations: src/memory/storage/sqlite_repository.py:201, src/memory/storage/sqlite_repository.py:271 |
| static | scanner | `leading_wildcard_like` | 6 | WARN | 1 | sites | LIKE percentage-prefixed search predicates \| locations: src/orchestrator/session/sqlite_session_queries.go:132 |
| static | scanner | `offset_pagination` | 4 | WARN | 2 | sites | OFFSET pagination sites \| locations: src/orchestrator/session/sqlite_session_queries.go:84, src/orchestrator/session/sqlite_session_queries.go:85 |
| static | scanner | `count_star` | 5 | INFO | 4 | sites | COUNT(*) sites (review hot paths) \| locations: src/orchestrator/session/sqlite_store.go:189, src/scheduler/store/store_history.go:82, src/memory/storage/sqlite_repository.py:277, src/memory/storage/sqlite_repository.py:286 |
| static | scanner | `go_http_client_without_timeout` | 14 | PASS | 0 | clients | http.Client without Timeout |
| static | scanner | `py_http_client_without_timeout` | 14 | PASS | 0 | clients | Python HTTP clients without explicit timeout |
| static | scanner | `py_http_client_in_function` | 16 | WARN | 2 | clients | HTTP clients constructed inside functions (no shared pool) \| locations: src/models/providers/anthropic.py:59, src/models/providers/ollama.py:65 |
| static | scanner | `py_sqlite_connect_sites` | 7,16 | WARN | 1 | sites | sqlite3.connect call sites \| locations: src/memory/storage/sqlite_repository.py:22 |
| static | scanner | `fixed_retry_sleep_sites` | 15 | WARN | 2 | sites | fixed-duration sleeps on fallback/retry paths (no jitter) \| locations: src/models/providers/google.py:154, src/models/providers/google.py:225 |
| static | scanner | `go_regex_compile_in_function` | 25 | WARN | 6 | sites | regex compiled inside functions (Go) \| locations: src/agents/research/AgentTools/tools.go:230, src/context/context_compactor.go:135, src/context/context_compactor.go:139, src/scheduler/scripts/script_functions_impl.go:199, src/tools/fs/fs_ripgrep.go:132, src/tools/sys/sys_media.go:68 |
| static | scanner | `py_regex_compile_in_function` | 25 | WARN | 3 | sites | regex compiled inside functions (Python) \| locations: src/memory/vault/section_editor.py:11, src/memory/vault/section_editor.py:40, src/memory/vault/section_editor.py:69 |
| static | scanner | `py_blocking_sleep_in_async` | 23 | PASS | 0 | sites | blocking time.sleep inside async functions |
| static | scanner | `py_blocking_http_in_async` | 23 | PASS | 0 | sites | blocking requests calls inside async functions |
| static | scanner | `py_heavy_cpu_in_async` | 26,25 | PASS | 0 | sites | heavy parsing/embedding/audio libraries referenced inside async functions |
| static | scanner | `go_goroutine_spawn_sites` | 28 | INFO | 81 | sites | goroutine spawn sites (review cancellation/leaks) \| locations: src/adapters/cli/repl.go:588, src/adapters/cli/repl.go:618, src/adapters/telegram/adapter.go:140, src/adapters/telegram/service.go:167, src/adapters/telegram/service.go:174, src/adapters/telegram/service.go:417, src/adapters/telegram/service.go:588, src/adapters/telegram/service.go:812 |
| static | scanner | `select_star_sites` | 20 | PASS | 0 | sites | SELECT * occurrences (Go + Python) |
| static | scanner | `go_sync_file_write_sites` | 24,30 | WARN | 14 | sites | synchronous file write sites in Go \| locations: src/adapters/telegram/restarter.go:366, src/adapters/telegram/turn_runner.go:521, src/bootstrap/web_attachments_service.go:55, src/bootstrap/web_config_service.go:582, src/bootstrap/web_memory_service.go:291, src/context/context_spillover.go:70, src/gateway/catalog.go:494, src/gateway/session_file_logger.go:75 |
| static | scanner | `py_heavy_top_level_imports` | 27 | WARN | 1 | imports | heavy libraries imported at process startup \| locations: src/memory/storage/faiss_index.py:8 |
| static | scanner | `files_scanned` |  | INFO | 539 | files | go=357 python=182 |
| python | memory-sqlite | `find_exact_active_fact_plan` | 6 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING INDEX idx_memories_active (is_active=?) |
| python | memory-sqlite | `find_exact_non_sargable_predicate` | 6 | WARN | 1 | non_sargable | LOWER(TRIM(content)) = ? cannot use a content index; lookup scans active rows via idx_memories_active and filters in memory |
| python | memory-sqlite | `get_by_id_plan` | 2 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING INDEX sqlite_autoindex_episodic_memories_1 (id=?) |
| python | memory-sqlite | `hydrate_100_plan` | 1,2 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING COVERING INDEX idx_memories_active (is_active=? AND rowid=?) |
| python | memory-sqlite | `count_active_plan` | 5 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING COVERING INDEX idx_memories_active (is_active=?) |
| python | memory-sqlite | `count_unembedded_plan` | 5 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING INDEX idx_memories_active (is_active=?) |
| python | memory-sqlite | `rebuild_list_plan` | 3,2 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING INDEX idx_memories_active (is_active=?) |
| python | memory-sqlite | `update_embedding_in_plan` | 2 | PASS | 0 | full_scan | uses_index=True plan=SEARCH episodic_memories USING INTEGER PRIMARY KEY (rowid=?) |
| python | memory-sqlite | `index_count` | 2 | INFO | 3 | indexes | idx_memories_active, idx_memories_cat, idx_memories_time |
| python | memory-sqlite | `sqlite_pragmas` | 7 | PASS | 1 | configured | journal_mode=wal busy_timeout=5000 |
| python | memory-sqlite | `get_by_id_statements` | 1 | INFO | 1 | statements | connections_opened=1 pragmas=0 |
| python | memory-sqlite | `get_by_id_connections_opened` | 7,16 | WARN | 1 | connections | repository opens a new sqlite3 connection (plus PRAGMAs) on every method call |
| python | memory-sqlite | `find_exact_statements` | 1 | INFO | 1 | statements | connections_opened=1 pragmas=0 |
| python | memory-sqlite | `find_exact_connections_opened` | 7,16 | WARN | 1 | connections | repository opens a new sqlite3 connection (plus PRAGMAs) on every method call |
| python | memory-sqlite | `hydrate_100_statements` | 1 | INFO | 1 | statements | connections_opened=1 pragmas=0 |
| python | memory-sqlite | `hydrate_100_connections_opened` | 7,16 | WARN | 1 | connections | repository opens a new sqlite3 connection (plus PRAGMAs) on every method call |
| python | memory-sqlite | `count_active_statements` | 1 | INFO | 1 | statements | connections_opened=1 pragmas=0 |
| python | memory-sqlite | `count_active_connections_opened` | 7,16 | WARN | 1 | connections | repository opens a new sqlite3 connection (plus PRAGMAs) on every method call |
| python | memory-sqlite | `count_unembedded_statements` | 1 | INFO | 1 | statements | connections_opened=1 pragmas=0 |
| python | memory-sqlite | `count_unembedded_connections_opened` | 7,16 | WARN | 1 | connections | repository opens a new sqlite3 connection (plus PRAGMAs) on every method call |
| python | memory-sqlite | `insert_record_statements` | 1 | INFO | 1 | statements | connections_opened=1 pragmas=0 |
| python | memory-sqlite | `insert_record_connections_opened` | 7,16 | WARN | 1 | connections | repository opens a new sqlite3 connection (plus PRAGMAs) on every method call |
| python | memory-sqlite | `update_embedding_50_statements` | 1 | INFO | 1 | statements | connections_opened=1 pragmas=0 |
| python | memory-sqlite | `update_embedding_50_connections_opened` | 7,16 | WARN | 1 | connections | repository opens a new sqlite3 connection (plus PRAGMAs) on every method call |
| python | memory-sqlite | `insert_100_records_connections` | 9,7 | WARN | 100 | connections | elapsed_ms=26.47 connections_per_record=1.00 |
| python | memory-sqlite | `insert_100_records_ms` | 9,7 | INFO | 26.47 | ms | 100 individual insert_record calls (one connection+commit each) |
| python | memory-sqlite | `get_by_id_ms_p95` | 2 | INFO | 0.0751 | ms_p95 | iterations=20 rows=5000 |
| python | memory-sqlite | `find_exact_ms_p95` | 6 | INFO | 0.8852 | ms_p95 | iterations=20 rows=5000 |
| python | memory-sqlite | `hydrate_100_ms_p95` | 1 | INFO | 0.4445 | ms_p95 | iterations=20 rows=5000 |
| python | memory-sqlite | `count_active_ms_p95` | 5 | INFO | 0.1425 | ms_p95 | iterations=20 rows=5000 |
| python | memory-sqlite | `count_unembedded_ms_p95` | 5 | INFO | 0.3853 | ms_p95 | iterations=20 rows=5000 |
| python | memory-sqlite | `search_empty_store_statements` | 31,5 | WARN | 2 | statements | every search() runs count_active + count_unembedded_active reconciliation probes |
| python | startup | `faiss_index_import_ms` | 27 | WARN | 160.2 | ms | top-level `import faiss` in src/memory/storage/faiss_index.py |

## How to rerun

```bash
make perf-audit              # full audit + fresh report under reports/perf-audit/
make perf-audit-go           # Go perf tests only (PERF_METRIC lines on stdout)
make perf-audit-py           # Python perf tests only (pytest -m perf -s)
cd backend && go test -run '^TestPerf' -v ./src/orchestrator/session ./src/scheduler/store ./src/signals ./src/connectors/google_connector/gmail ./src/gateway
cd backend && ../.venv/bin/pytest -m perf -s
```

_Raw command output is saved next to this report; JSON report has the same data in machine-readable form._

