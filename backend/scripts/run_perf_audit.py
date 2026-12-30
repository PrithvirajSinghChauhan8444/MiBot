#!/usr/bin/env python3
"""Run the full backend performance audit and write JSON + Markdown reports.

Usage:
    .venv/bin/python backend/scripts/run_perf_audit.py
    .venv/bin/python backend/scripts/run_perf_audit.py --label after-fix
    .venv/bin/python backend/scripts/run_perf_audit.py --skip-existing --fail-on-warn
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Sequence

SCRIPT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SCRIPT_DIR.parent
REPO_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(SCRIPT_DIR))

from perf_audit.report import build_report_context, write_report  # noqa: E402
from perf_audit.scanner import scan_backend, scanner_metrics  # noqa: E402

PERF_PREFIX = "PERF_METRIC "
GO_PACKAGES = [
    "./src/orchestrator/session",
    "./src/scheduler/store",
    "./src/signals",
    "./src/connectors/google_connector/gmail",
    "./src/gateway",
]
PY_PERF_FILES = [
    "tests/test_perf_static_patterns.py",
    "tests/test_perf_memory_sqlite.py",
    "tests/test_perf_startup.py",
    "tests/test_perf_provider_clients.py",
]
PY_EXISTING_FILES = [
    "tests/test_provider_timeouts.py",
    "tests/test_google_client_timeout.py",
]
TEST_LINE_RE = re.compile(r"^--- (PASS|FAIL): (\S+)", re.MULTILINE)


def _which_go() -> str:
    return os.environ.get("GO_BIN") or "go"


def _pytest_bin() -> str:
    candidate = REPO_ROOT / ".venv" / "bin" / "pytest"
    return str(candidate) if candidate.exists() else "pytest"


def _python_bin() -> str:
    candidate = REPO_ROOT / ".venv" / "bin" / "python"
    return str(candidate) if candidate.exists() else sys.executable


def _run(name: str, command: Sequence[str], cwd: Path, raw_dir: Path, timestamp: str, timeout: int = 300) -> Dict[str, Any]:
    print(f"[perf-audit] running {name}: {' '.join(command)}", flush=True)
    started = time.perf_counter()
    try:
        proc = subprocess.run(
            list(command),
            cwd=str(cwd),
            capture_output=True,
            text=True,
            timeout=timeout,
            env={**os.environ, "PYTHONUNBUFFERED": "1"},
        )
        exit_code = proc.returncode
        output = (proc.stdout or "") + (proc.stderr or "")
    except subprocess.TimeoutExpired as exc:
        exit_code = 124
        output = str(exc.stdout or "") + str(exc.stderr or "") + f"\nTIMEOUT after {timeout}s"
    duration_ms = (time.perf_counter() - started) * 1000.0
    raw_path = raw_dir / f"{timestamp}_{name}.txt"
    raw_path.write_text(output, encoding="utf-8")
    return {
        "exit_code": exit_code,
        "duration_ms": duration_ms,
        "output": output,
        "raw_path": str(raw_path.relative_to(REPO_ROOT)),
    }


def _parse_metrics(output: str) -> List[Dict[str, Any]]:
    metrics: List[Dict[str, Any]] = []
    for line in output.splitlines():
        idx = line.find(PERF_PREFIX)
        if idx == -1:
            continue
        payload = line[idx + len(PERF_PREFIX) :].strip()
        try:
            parsed = json.loads(payload)
        except json.JSONDecodeError:
            continue
        if isinstance(parsed, dict):
            metrics.append(parsed)
    return metrics


def _go_summary(output: str) -> str:
    matches = TEST_LINE_RE.findall(output)
    passed = sum(1 for status, _ in matches if status == "PASS")
    failed = sum(1 for status, _ in matches if status == "FAIL")
    if not matches:
        return "no tests parsed"
    return f"{passed} passed, {failed} failed"


def _pytest_summary(output: str) -> str:
    lines = [line.strip() for line in output.splitlines() if line.strip()]
    for line in reversed(lines):
        if " passed" in line or " failed" in line or " error" in line or " no tests ran" in line:
            return line.strip("= ")
    return lines[-1] if lines else "no output"


def _git_commit() -> str:
    try:
        result = subprocess.run(
            ["git", "rev-parse", "--short", "HEAD"], cwd=str(REPO_ROOT), capture_output=True, text=True, timeout=10
        )
        return result.stdout.strip() if result.returncode == 0 else ""
    except (OSError, subprocess.TimeoutExpired):
        return ""


def _go_version() -> str:
    try:
        result = subprocess.run([_which_go(), "version"], cwd=str(BACKEND_DIR), capture_output=True, text=True, timeout=10)
        return result.stdout.strip() if result.returncode == 0 else ""
    except (OSError, subprocess.TimeoutExpired):
        return ""


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default=str(REPO_ROOT / "reports" / "perf-audit"), help="Report output directory")
    parser.add_argument("--label", default="", help="Optional label included in artifact filenames")
    parser.add_argument("--skip-go", action="store_true", help="Skip Go perf tests")
    parser.add_argument("--skip-py", action="store_true", help="Skip Python perf tests")
    parser.add_argument("--skip-existing", action="store_true", help="Skip existing provider timeout suites")
    parser.add_argument("--fail-on-warn", action="store_true", help="Exit non-zero if any checklist item is WARN/FAIL")
    args = parser.parse_args()

    out_dir = Path(args.out).resolve()
    timestamp = datetime.now().strftime("%Y-%m-%d_%H%M%S")
    generated_at = datetime.now().astimezone().isoformat(timespec="seconds")
    raw_dir = out_dir / "raw"
    raw_dir.mkdir(parents=True, exist_ok=True)

    metrics: List[Dict[str, Any]] = []
    suites: Dict[str, Any] = {}
    raw_files: Dict[str, str] = {}

    scan_started = time.perf_counter()
    scan = scan_backend(BACKEND_DIR)
    scan_duration_ms = (time.perf_counter() - scan_started) * 1000.0
    suites["static-scan"] = {
        "exit_code": 0,
        "duration_ms": scan_duration_ms,
        "summary": f"{len(scan['findings'])} findings across {len(scan['summary'])} kinds",
    }
    if args.skip_py:
        metrics.extend(scanner_metrics(scan))

    if not args.skip_go:
        result = _run(
            "go_perf_tests",
            [_which_go(), "test", "-count=1", "-v", "-run", "^TestPerf", *GO_PACKAGES],
            BACKEND_DIR,
            raw_dir,
            timestamp,
        )
        go_metrics = _parse_metrics(result["output"])
        metrics.extend(go_metrics)
        suites["go-perf"] = {
            "exit_code": result["exit_code"],
            "duration_ms": result["duration_ms"],
            "summary": _go_summary(result["output"]),
            "metrics": len(go_metrics),
        }
        raw_files["go-perf"] = result["raw_path"]

    if not args.skip_py:
        result = _run(
            "python_perf_tests",
            [_pytest_bin(), "-q", "-s", "-m", "perf", *PY_PERF_FILES],
            BACKEND_DIR,
            raw_dir,
            timestamp,
        )
        py_metrics = _parse_metrics(result["output"])
        metrics.extend(py_metrics)
        suites["python-perf"] = {
            "exit_code": result["exit_code"],
            "duration_ms": result["duration_ms"],
            "summary": _pytest_summary(result["output"]),
            "metrics": len(py_metrics),
        }
        raw_files["python-perf"] = result["raw_path"]
        if not py_metrics:
            metrics.extend(scanner_metrics(scan))

    if not args.skip_existing:
        result = _run(
            "existing_timeout_tests",
            [_pytest_bin(), "-q", *PY_EXISTING_FILES],
            BACKEND_DIR,
            raw_dir,
            timestamp,
        )
        suites["existing-timeout-tests"] = {
            "exit_code": result["exit_code"],
            "duration_ms": result["duration_ms"],
            "summary": _pytest_summary(result["output"]),
        }
        raw_files["existing-timeout-tests"] = result["raw_path"]

    report = build_report_context(
        generated_at=generated_at,
        label=args.label,
        repo_root=REPO_ROOT,
        backend_dir=BACKEND_DIR,
        metrics=metrics,
        scan=scan,
        suites=suites,
        raw_files=raw_files,
        go_version=_go_version(),
        git_commit=_git_commit(),
    )
    paths = write_report(report, out_dir, timestamp)

    counts = report["summary"]["checklist_status_counts"]
    print("\n[perf-audit] summary")
    print(f"  checklist: PASS={counts.get('PASS', 0)} WARN={counts.get('WARN', 0)} FAIL={counts.get('FAIL', 0)} "
          f"INFO={counts.get('INFO', 0)} N/A={counts.get('N/A', 0)}")
    print(f"  metrics: {report['summary']['metrics_total']} {report['summary']['metric_status_counts']}")
    print(f"  markdown report: {paths['markdown']}")
    print(f"  json report:     {paths['json']}")
    print(f"  latest copies:   {paths['latest_markdown']} , {paths['latest_json']}")

    suite_failed = any(suite.get("exit_code", 0) != 0 for suite in suites.values())
    warn_or_fail = bool(report["summary"]["warn_or_fail_items"])
    if suite_failed:
        return 1
    if args.fail_on_warn and warn_or_fail:
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
