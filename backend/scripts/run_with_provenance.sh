#!/usr/bin/env bash
# Run a command and record reproducibility metadata (sidecar or stderr header).
# Usage:
#   run_with_provenance.sh [--metadata PATH] [--log PATH] [--provider NAME]
#                          [--model NAME] -- COMMAND [ARGS...]
# Provider/model may also come from PROVENANCE_PROVIDER / PROVENANCE_MODEL.
# Exit code is always the wrapped command's exit code.
set -uo pipefail

usage() {
  sed -n '2,7p' "$0" | sed 's/^# \{0,1\}//'
}

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

metadata_path="${PROVENANCE_METADATA:-}"
log_path=""
provider="${PROVENANCE_PROVIDER:-}"
model="${PROVENANCE_MODEL:-}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --metadata)
      [[ $# -ge 2 ]] || { echo "error: --metadata requires a path" >&2; exit 2; }
      metadata_path="$2"; shift 2 ;;
    --log)
      [[ $# -ge 2 ]] || { echo "error: --log requires a path" >&2; exit 2; }
      log_path="$2"; shift 2 ;;
    --provider)
      [[ $# -ge 2 ]] || { echo "error: --provider requires a value" >&2; exit 2; }
      provider="$2"; shift 2 ;;
    --model)
      [[ $# -ge 2 ]] || { echo "error: --model requires a value" >&2; exit 2; }
      model="$2"; shift 2 ;;
    -h|--help)
      usage; exit 0 ;;
    --)
      shift; break ;;
    *)
      break ;;
  esac
done

if [[ $# -eq 0 ]]; then
  echo "error: no command provided" >&2
  usage >&2
  exit 2
fi

if [[ -z "${metadata_path}" && -n "${log_path}" ]]; then
  metadata_path="${log_path}.provenance.txt"
fi

timestamp_utc="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
git_sha="unavailable"
git_branch="unavailable"
git_dirty="unknown"
git_dirty_files="unknown"
if command -v git >/dev/null 2>&1 && git -C "${REPO_ROOT}" rev-parse --git-dir >/dev/null 2>&1; then
  git_sha="$(git -C "${REPO_ROOT}" rev-parse HEAD 2>/dev/null || echo unavailable)"
  git_branch="$(git -C "${REPO_ROOT}" rev-parse --abbrev-ref HEAD 2>/dev/null || echo unavailable)"
  dirty_count="$(git -C "${REPO_ROOT}" status --porcelain 2>/dev/null | wc -l | tr -d ' ')"
  git_dirty_files="${dirty_count:-0}"
  if [[ "${git_dirty_files}" == "0" ]]; then
    git_dirty="false"
  else
    git_dirty="true"
  fi
fi

format_version() {
  local label="$1"; shift
  if command -v "$1" >/dev/null 2>&1; then
    "$@" 2>&1 | head -n 1
  else
    echo "${label} unavailable"
  fi
}

go_version="$(format_version go go version)"
python_bin="python3"
if [[ -x "${REPO_ROOT}/.venv/bin/python" ]]; then
  python_bin="${REPO_ROOT}/.venv/bin/python"
fi
python_version="$("${python_bin}" --version 2>&1 | head -n 1 || echo "python unavailable")"
node_version="$(format_version node node --version)"

printf -v command_string '%q ' "$@"
command_string="${command_string% }"

if [[ -n "${log_path}" ]]; then
  "$@" 2>&1 | tee "${log_path}"
  exit_code="${PIPESTATUS[0]}"
else
  "$@"
  exit_code=$?
fi

metadata="$(
  printf 'timestamp_utc=%s\n' "${timestamp_utc}"
  printf 'git_sha=%s\n' "${git_sha}"
  printf 'git_branch=%s\n' "${git_branch}"
  printf 'git_dirty=%s\n' "${git_dirty}"
  printf 'git_dirty_files=%s\n' "${git_dirty_files}"
  printf 'command=%s\n' "${command_string}"
  printf 'exit_code=%s\n' "${exit_code}"
  printf 'go_version=%s\n' "${go_version}"
  printf 'python_version=%s\n' "${python_version}"
  printf 'node_version=%s\n' "${node_version}"
  if [[ -n "${provider}" ]]; then
    printf 'provider=%s\n' "${provider}"
  fi
  if [[ -n "${model}" ]]; then
    printf 'model=%s\n' "${model}"
  fi
)"

if [[ -n "${metadata_path}" ]]; then
  mkdir -p "$(dirname "${metadata_path}")"
  printf '%s\n' "${metadata}" > "${metadata_path}"
else
  printf '\n--- provenance ---\n%s\n' "${metadata}" >&2
fi

exit "${exit_code}"
