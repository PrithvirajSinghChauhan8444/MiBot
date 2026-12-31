#!/usr/bin/env python3
"""Run real Go/Python/Web coverage commands and save measured baseline metrics.

Every percentage is parsed from the actual tool output. If a command fails or a
percentage cannot be parsed, the metric is saved as null/unknown (never a fake
success) and the script exits non-zero.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

BACKEND_ROOT = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_ROOT.parent


def _run(command: List[str], cwd: Path, output_path: Path) -> Tuple[int, str]:
    completed = subprocess.run(
        command,
        cwd=str(cwd),
        capture_output=True,
        text=True,
        check=False,
    )
    combined = completed.stdout + ("\n--- STDERR ---\n" + completed.stderr if completed.stderr else "")
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(combined, encoding="utf-8")
    return completed.returncode, combined


def _parse_go_total(output: str) -> Optional[float]:
    for line in output.splitlines():
        if line.startswith("total:"):
            parts = line.split()
            if parts and parts[-1].endswith("%"):
                try:
                    return round(float(parts[-1].rstrip("%")), 2)
                except ValueError:
                    return None
    return None


def _parse_python_total(output: str) -> Optional[float]:
    match = re.search(r"^TOTAL\s+.*?(\d+(?:\.\d+)?)%\s*$", output, re.MULTILINE)
    if match:
        return round(float(match.group(1)), 2)
    return None


def _parse_web_total(output: str) -> Optional[float]:
    # Node's --experimental-test-coverage table ends with an "all files" row
    # (often prefixed by the test runner's "ℹ " line marker).
    match = re.search(
        r"all files\s*\|\s*(\d+(?:\.\d+)?)\s*\|",
        output,
    )
    if match:
        return round(float(match.group(1)), 2)
    return None


def main() -> int:
    out_dir = PROJECT_ROOT / "reports" / "metrics" / "coverage"
    out_dir.mkdir(parents=True, exist_ok=True)
    python_bin = str(PROJECT_ROOT / ".venv" / "bin" / "python")

    results: Dict[str, Any] = {
        "provenance": "unit",
        "note": "Coverage percentages parsed from actual tool output; null means command failed or output was not parseable.",
        "commands": {},
        "coverage_pct": {},
        "exit_codes": {},
    }

    go_profile = out_dir / "go_coverage.out"
    go_cmd = ["go", "test", "./...", "-coverprofile", str(go_profile)]
    go_rc, go_output = _run(go_cmd, BACKEND_ROOT, out_dir / "go_test_coverage.log")
    go_total: Optional[float] = None
    go_func_output = ""
    if go_rc == 0 and go_profile.exists():
        func_rc, go_func_output = _run(
            ["go", "tool", "cover", f"-func={go_profile}"],
            BACKEND_ROOT,
            out_dir / "go_coverage_funcs.txt",
        )
        results["exit_codes"]["go_cover_func"] = func_rc
        if func_rc == 0:
            go_total = _parse_go_total(go_func_output)
        else:
            go_total = _parse_go_total(go_output)
    results["commands"]["go"] = " ".join(go_cmd)
    results["exit_codes"]["go"] = go_rc
    results["coverage_pct"]["go"] = go_total

    py_cmd = [
        python_bin,
        "-m",
        "coverage",
        "run",
        "--source=src",
        "-m",
        "pytest",
        "-q",
    ]
    py_rc, py_output = _run(py_cmd, BACKEND_ROOT, out_dir / "python_pytest_coverage.log")
    py_total: Optional[float] = None
    if (BACKEND_ROOT / ".coverage").exists():
        report_cmd = [python_bin, "-m", "coverage", "report", "-m"]
        report_rc, report_output = _run(
            report_cmd,
            BACKEND_ROOT,
            out_dir / "python_coverage_report.txt",
        )
        results["exit_codes"]["python_report"] = report_rc
        if report_rc == 0:
            py_total = _parse_python_total(report_output)
    results["commands"]["python"] = " ".join(py_cmd)
    results["exit_codes"]["python"] = py_rc
    results["coverage_pct"]["python"] = py_total
    if py_rc != 0:
        results["python_test_failure_note"] = (
            "pytest exited non-zero; coverage is still measured from the actual test run. "
            "See python_pytest_coverage.log for exact failing tests."
        )

    web_dir = PROJECT_ROOT / "apps" / "web"
    web_cmd = [
        "node",
        "--experimental-strip-types",
        "--experimental-test-coverage",
        "--test",
        "tests/*.test.mjs",
    ]
    web_rc, web_output = _run(web_cmd, web_dir, out_dir / "web_tests_coverage.log")
    web_total: Optional[float] = _parse_web_total(web_output)
    results["commands"]["web"] = " ".join(web_cmd)
    results["exit_codes"]["web"] = web_rc
    results["coverage_pct"]["web_line"] = web_total
    if web_rc != 0:
        results["web_test_failure_note"] = (
            "Node test runner exited non-zero; coverage is still measured from the actual test run. "
            "See web_tests_coverage.log for exact failing tests."
        )

    (out_dir / "coverage_summary.json").write_text(
        json.dumps(results, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(results, indent=2))
    failed = any(rc != 0 for rc in results["exit_codes"].values())
    unparsed = any(value is None for value in results["coverage_pct"].values())
    return 1 if (failed or unparsed) else 0


if __name__ == "__main__":
    sys.exit(main())
