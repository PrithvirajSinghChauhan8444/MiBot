# Backend Performance Audit Suite

Repeatable audit for the 35 backend/API performance concerns (N+1 queries, missing indexes, unbounded queries, chatty remote calls, queue head-of-line blocking, connection reuse, etc.).

## Run

```bash
make perf-audit          # full audit; writes reports/perf-audit/latest.{md,json} + timestamped copies
make perf-audit-go       # Go runtime probes only (emits PERF_METRIC lines)
make perf-audit-py       # Python runtime + static probes only (`pytest -m perf -s`)
```

Or directly:

```bash
.venv/bin/python backend/scripts/run_perf_audit.py --label before-fix
.venv/bin/python backend/scripts/run_perf_audit.py --fail-on-warn   # gate mode
```

## What runs

| Layer | Files | Measures |
|---|---|---|
| Go SQLite probes | `backend/src/orchestrator/session/sqlite_perf_test.go`, `backend/src/scheduler/store/store_perf_test.go`, `backend/src/signals/store_perf_test.go` | `EXPLAIN QUERY PLAN`, SQL statement counts (seeded 300 sessions/3000 messages, 500 items/5000 history, 300 tasks/3000 runs), p95 latencies, concurrent writes |
| Go remote/queue probes | `backend/src/connectors/google_connector/gmail/gmail_perf_test.go`, `backend/src/gateway/queue_perf_test.go` | Mocked Gmail request counts (N+1 remote calls, in-flight concurrency, limit clamp, token cache), lane head-of-line blocking, autonomous throughput, queue backlog |
| Python SQLite probes | `backend/tests/test_perf_memory_sqlite.py` | Repository statement counts, connections opened per call, query plans, p95 latencies with 5000 seeded rows, per-search reconciliation counts |
| Python startup probe | `backend/tests/test_perf_startup.py` | Cold import time of heavy top-level modules (`faiss`) |
| Static scanner | `backend/scripts/perf_audit/scanner.py`, `backend/tests/test_perf_static_patterns.py` | Go/Python loops around DB/remote calls, SQL without LIMIT, leading-wildcard LIKE, OFFSET, missing HTTP timeouts, per-call HTTP clients, blocking calls in async functions, regex compiled in functions, sync file writes, heavy top-level imports |
| Existing provider timeouts | `backend/tests/test_provider_timeouts.py`, `backend/tests/test_google_client_timeout.py` | Confirms LLM stream timeouts still enforced |

Every probe prints a `PERF_METRIC {json}` line tagged with checklist item IDs (`items`). `run_perf_audit.py` aggregates them into:

- `reports/perf-audit/perf_report_<label>_<timestamp>.md` and `.json`
- `reports/perf-audit/latest.md` and `latest.json`
- `reports/perf-audit/raw/<timestamp>_<suite>.txt` (raw command output)

## Adding checks

1. Tag new probes with the checklist item IDs from `backend/scripts/perf_audit/checklist.py`.
2. Emit a `PERF_METRIC` line (Go: `perfutil.Emit(perfutil.Metric{...})`; Python: print the same JSON prefix).
3. Use statuses: `PASS` (within expectation), `WARN` (finding worth fixing), `FAIL` (regression/bug), `INFO` (measurement only).
4. Keep tests fast: seed via direct SQL inside one transaction, use temp dirs, no network.

## Static baseline

`backend/scripts/perf_audit/baseline.json` stores current scanner counts. `test_perf_static_patterns.py` fails if critical kinds increase at all (or heuristic kinds by more than 2). After a deliberate change, refresh with:

```bash
cd backend && PYTHONPATH=scripts ../.venv/bin/python -c "import json; from pathlib import Path; from perf_audit.scanner import scan_backend; Path('scripts/perf_audit/baseline.json').write_text(json.dumps(scan_backend(Path('.').resolve())['summary'], indent=2, sort_keys=True) + '\\n')"
```

## Notes

- SQLite test databases are seeded and ephemeral (`t.TempDir()` / pytest `tmp_path_factory`); no workspace DB is touched.
- The queue backlog probe intentionally starts no worker; it documents the unbounded queue behavior rather than exercising production paths.
- `tests/` and `*_test.go` are currently matched by `.gitignore`; new test files need `git add -f` to be tracked when committing.
