.PHONY: build test test-go test-py build-web dev-web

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
