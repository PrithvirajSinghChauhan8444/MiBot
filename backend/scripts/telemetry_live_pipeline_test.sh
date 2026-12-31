#!/usr/bin/env bash
# Runs real end-to-end assistant turns through the full Go + Python bridge pipeline
# and verifies persisted telemetry spans/summaries plus real latency/token trends.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
REPO_ROOT="$(cd "${BACKEND_DIR}/.." && pwd)"

if [[ -f "${REPO_ROOT}/config/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${REPO_ROOT}/config/.env"
  set +a
elif [[ -f "${REPO_ROOT}/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${REPO_ROOT}/.env"
  set +a
fi

export AI_ASSISTANT_LIVE_TELEMETRY=1
export AI_ASSISTANT_LIVE_TELEMETRY_ITERATIONS="${AI_ASSISTANT_LIVE_TELEMETRY_ITERATIONS:-2}"
export AI_ASSISTANT_LIVE_TELEMETRY_REPORT="${AI_ASSISTANT_LIVE_TELEMETRY_REPORT:-${REPO_ROOT}/not_comit/future/$(date +%Y-%m-%d)_live-pipeline-telemetry-report.md}"

cd "${BACKEND_DIR}"
if [[ -n "${PROVENANCE_METADATA:-}" ]]; then
  "${SCRIPT_DIR}/run_with_provenance.sh" -- go test -count=1 -v -timeout 20m ./tests/go/live/...
else
  go test -count=1 -v -timeout 20m ./tests/go/live/...
fi
