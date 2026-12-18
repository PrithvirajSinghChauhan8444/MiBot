#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
WEB_DIR="$ROOT_DIR/apps/web"
BIN_PATH="$ROOT_DIR/bin/assistant"
WEB_ADDR="${WEB_ADDR:-127.0.0.1:8080}"

MODE="dev"
EXTRA_ARGS=()

for arg in "$@"; do
  case "$arg" in
    --tui)
      MODE="tui"
      ;;
    --prod)
      MODE="prod"
      ;;
    --dev)
      MODE="dev"
      ;;
    -h|--help)
      cat <<'EOF'
Usage: ./run.sh [--dev | --tui | --prod] [assistant flags...]

Modes:
  --dev   (default) Build backend, start Go web server (:8080) + network-accessible Vite dev server (:5173)
  --tui   Build backend and launch interactive TUI with background web server (:8080)
  --prod  Build backend + frontend bundle and serve everything from Go (:8080)

Environment overrides:
  WEB_ADDR=127.0.0.1:8080   Override backend HTTP listen address
EOF
      exit 0
      ;;
    *)
      EXTRA_ARGS+=("$arg")
      ;;
  esac
done

echo "Building backend binary..."
mkdir -p "$ROOT_DIR/bin"
(cd "$BACKEND_DIR" && go build -o "$BIN_PATH" ./cmd/assistant)

if [[ ! -d "$WEB_DIR/node_modules" ]]; then
  echo "Installing frontend dependencies..."
  (cd "$WEB_DIR" && npm install)
fi

cd "$ROOT_DIR"

if [[ "$MODE" == "tui" ]]; then
  exec "$BIN_PATH" --tui --web --web-addr "$WEB_ADDR" "${EXTRA_ARGS[@]}"
fi

if [[ "$MODE" == "prod" ]]; then
  echo "Building frontend production bundle..."
  (cd "$WEB_DIR" && npm run build)
  exec "$BIN_PATH" --web --web-addr "$WEB_ADDR" --live-logs "${EXTRA_ARGS[@]}"
fi

BACKEND_PID=""
cleanup() {
  if [[ -n "$BACKEND_PID" ]] && kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo ""
    echo "Stopping backend (PID $BACKEND_PID)..."
    kill "$BACKEND_PID" 2>/dev/null || true
    wait "$BACKEND_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "Starting backend on http://$WEB_ADDR ..."
"$BIN_PATH" --web --web-addr "$WEB_ADDR" --live-logs "${EXTRA_ARGS[@]}" &
BACKEND_PID=$!

# Wait briefly for backend socket so Vite doesn't spam ECONNREFUSED on initial load.
for _ in $(seq 1 30); do
  if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo "Backend exited unexpectedly." >&2
    wait "$BACKEND_PID"
    exit 1
  fi
  if command -v curl >/dev/null 2>&1 && curl -fsS "http://$WEB_ADDR/api/config" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

echo "Starting Vite frontend dev server on http://0.0.0.0:5173/ (accessible via this machine's network IP)..."
(cd "$WEB_DIR" && npm run dev -- --host 0.0.0.0)
