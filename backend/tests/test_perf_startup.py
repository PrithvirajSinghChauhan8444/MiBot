"""Cold-start measurements for heavy top-level imports."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest


def _emit(check: str, items: list[str], status: str, value: float, unit: str, detail: str) -> None:
    print(
        "PERF_METRIC "
        + json.dumps(
            {
                "suite": "python",
                "area": "startup",
                "check": check,
                "items": items,
                "status": status,
                "value": value,
                "unit": unit,
                "detail": detail,
            }
        )
    )


def _measure_import(module: str, backend_dir: Path) -> float:
    code = (
        "import time; t=time.perf_counter(); "
        f"import {module}; "
        "print(round((time.perf_counter()-t)*1000, 3))"
    )
    env = dict(os.environ)
    env["PYTHONPATH"] = str(backend_dir)
    result = subprocess.run(
        [sys.executable, "-c", code],
        cwd=str(backend_dir),
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=True,
    )
    return float(result.stdout.strip().splitlines()[-1])


@pytest.mark.perf
def test_perf_heavy_imports_cold_start() -> None:
    backend_dir = Path(__file__).resolve().parents[1]
    faiss_ms = _measure_import("src.memory.storage.faiss_index", backend_dir)
    _emit(
        "faiss_index_import_ms",
        ["27"],
        "WARN" if faiss_ms > 50 else "PASS",
        faiss_ms,
        "ms",
        detail="faiss is lazily imported on first FaissIndexManager initialization",
    )
    assert 0 < faiss_ms < 50
