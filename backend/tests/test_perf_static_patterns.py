"""Static anti-pattern scan regression guard for the performance audit.

The scanner emits PERF_METRIC lines that scripts/run_perf_audit.py aggregates.
Counts are checked against scripts/perf_audit/baseline.json so new anti-pattern
sites fail this test unless the baseline is intentionally refreshed.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from perf_audit.scanner import scan_backend, scanner_metrics

pytestmark = pytest.mark.perf

# Critical kinds must not regress at all. Heuristic kinds allow small drift.
CRITICAL_KINDS = {
    "go_loop_remote_calls",
    "go_loop_db_calls",
    "py_loop_db_calls",
    "py_loop_http_calls",
    "py_http_client_per_call",
    "go_http_client_without_timeout",
    "py_http_client_without_timeout",
}
HEURISTIC_TOLERANCE = 2


def _backend_root() -> Path:
    return Path(__file__).resolve().parents[1]


def test_perf_static_scan_emits_metrics() -> None:
    scan = scan_backend(_backend_root())
    files = scan["files_scanned"]
    assert files["go"] > 0 and files["python"] > 0
    metrics = scanner_metrics(scan)
    assert len(metrics) >= 15
    for metric in metrics:
        print("PERF_METRIC " + json.dumps(metric))
    print(
        "PERF_METRIC "
        + json.dumps(
            {
                "suite": "static",
                "area": "scanner",
                "check": "files_scanned",
                "items": [],
                "status": "INFO",
                "value": files["go"] + files["python"],
                "unit": "files",
                "detail": f"go={files['go']} python={files['python']}",
            }
        )
    )


def test_perf_static_scan_no_regression() -> None:
    baseline_path = _backend_root() / "scripts" / "perf_audit" / "baseline.json"
    baseline = json.loads(baseline_path.read_text(encoding="utf-8"))
    scan = scan_backend(_backend_root())
    summary = scan["summary"]
    regressions = []
    for kind, allowed in baseline.items():
        current = int(summary.get(kind, 0))
        tolerance = 0 if kind in CRITICAL_KINDS else HEURISTIC_TOLERANCE
        if current > int(allowed) + tolerance:
            regressions.append(f"{kind}: {current} > baseline {allowed} (+{tolerance} allowed)")
    assert not regressions, "Static anti-pattern regression:\n" + "\n".join(regressions)
