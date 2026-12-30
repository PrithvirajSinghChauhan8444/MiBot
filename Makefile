.PHONY: build test test-go test-py build-web dev-web perf-audit perf-audit-go perf-audit-py

build:
	cd backend && go build -o ../bin/assistant ./cmd/assistant

test: test-go test-py

test-go:
	cd backend && go test ./src/...

test-py:
	cd backend && ../.venv/bin/pytest

build-web:
	cd apps/web && npm run build

dev-web:
	cd apps/web && npm run dev

perf-audit:
	.venv/bin/python backend/scripts/run_perf_audit.py

perf-audit-go:
	cd backend && go test -count=1 -v -run '^TestPerf' ./src/orchestrator/session ./src/scheduler/store ./src/signals ./src/connectors/google_connector/gmail ./src/gateway

perf-audit-py:
	cd backend && ../.venv/bin/pytest -q -s -m perf
