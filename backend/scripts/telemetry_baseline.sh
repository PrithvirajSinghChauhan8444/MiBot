#!/usr/bin/env bash
# Runs a reproducible live baseline (5 prompts x N iterations) against the real assistant
# and reports median/p95 queue, planning, TTFT, total latency, model calls, and tokens.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${BACKEND_DIR}/.." && pwd)"
BIN="${BIN:-${REPO_ROOT}/bin/assistant}"
ITERATIONS="${ITERATIONS:-5}"
OUT_FILE="${OUT_FILE:-}"
WS="${BASELINE_WORKSPACE:-$(mktemp -d "${TMPDIR:-/tmp}/assistant-telemetry-baseline.XXXXXX")}"

if [[ ! -x "${BIN}" ]]; then
  echo "Baseline binary not found or not executable: ${BIN}" >&2
  echo "Build it first: (cd \"${BACKEND_DIR}\" && go build -o \"${REPO_ROOT}/bin/assistant\" ./cmd/assistant)" >&2
  exit 1
fi

PROMPTS=(
  "wanna hear a joke"
  "what is 2 + 2? answer briefly"
  "list the files in the current directory"
  "explain what git status does in one sentence"
  "write a short haiku about coding"
)

mkdir -p "${WS}/data" "${WS}/artifacts"
echo "Running ${#PROMPTS[@]} prompts x ${ITERATIONS} iterations (workspace: ${WS})" >&2

for prompt in "${PROMPTS[@]}"; do
  for ((i = 1; i <= ITERATIONS; i++)); do
    echo "[${i}/${ITERATIONS}] ${prompt}" >&2
    "${BIN}" \
      --prompt "${prompt}" \
      --workspace "${WS}" \
      --db "${WS}/data/sessions.db" \
      --artifacts "${WS}/artifacts" \
      --watch-mail=false >/dev/null
  done
done

REPORT_CMD=(go run ./cmd/telemetry-report -dir "${WS}/logs/telemetry")
if [[ -n "${OUT_FILE}" ]]; then
  mkdir -p "$(dirname "${OUT_FILE}")"
  (cd "${BACKEND_DIR}" && "${REPORT_CMD[@]}") | tee "${OUT_FILE}"
else
  (cd "${BACKEND_DIR}" && "${REPORT_CMD[@]}")
fi
echo "Raw JSONL telemetry: ${WS}/logs/telemetry" >&2
