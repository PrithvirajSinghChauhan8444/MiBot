"""Static anti-pattern scanner for the backend performance audit.

The scanner is heuristic: every finding is reported with file, line and a
snippet so a human can confirm it. Behavioral measurements live in the Go and
Python perf tests; this module covers patterns that are easier to spot in
source (loops around I/O, missing timeouts, blocking calls in async code).
"""

from __future__ import annotations

import ast
import json
import re
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence


@dataclass
class Finding:
    kind: str
    items: List[str]
    file: str
    line: int
    snippet: str
    note: str

    def metric(self) -> Dict[str, object]:
        return {
            "kind": self.kind,
            "items": self.items,
            "location": f"{self.file}:{self.line}",
            "snippet": self.snippet,
            "note": self.note,
        }


def _snippet(lines: Sequence[str], index: int, limit: int = 140) -> str:
    text = " ".join(lines[index].strip().split())
    return text[:limit]


def _iter_files(root: Path, suffixes: Iterable[str]) -> Iterable[Path]:
    for suffix in suffixes:
        for path in sorted(root.rglob(f"*{suffix}")):
            if "__pycache__" in path.parts or path.name.endswith("_test.go") or path.name.startswith("test_"):
                continue
            yield path


def _line_index(lines: Sequence[str], needle: str, start: int = 0) -> int:
    for idx in range(start, len(lines)):
        if needle in lines[idx]:
            return idx
    return -1


REMOTE_CALL_RE = re.compile(
    r"\.DoAuthorizedRequest\(|\.DoAuthorizedRawRequest\(|\.Do\(|http\.(?:Get|Post|Head)\(|\.QueryContext\(|\.Fetch\(|fetchClassroomJSON\("
)
DB_CALL_RE = re.compile(
    r"\.(?:QueryContext|QueryRowContext|ExecContext|QueryRow|Query|Exec)\(|\.PrepareContext\("
)
FILE_IO_LOG_RE = re.compile(
    r"os\.(?:WriteFile|AppendFile|Create)\(|ioutil\.WriteFile\(|\.Sync\(\)"
)
FIXED_SLEEP_RE = re.compile(r"asyncio\.sleep\(\s*[0-9.]+\s*\)|time\.sleep\(\s*[0-9.]+\s*\)")
GO_HTTP_CLIENT_RE = re.compile(r"&?http\.Client\{")


def _matching_brace(lines: Sequence[str], start: int) -> int:
    """Return the 0-based line index of the closing brace for a block starting at `start`."""
    depth = 0
    opened = False
    for idx in range(start, min(len(lines), start + 120)):
        for ch in lines[idx]:
            if ch == "{":
                depth += 1
                opened = True
            elif ch == "}":
                depth -= 1
        if opened and depth <= 0:
            return idx
    return min(len(lines) - 1, start + 80)


def scan_go_file(path: Path, relative: str) -> List[Finding]:
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    findings: List[Finding] = []
    package_var_lines: set[int] = set()
    in_var_block = False
    for idx, line in enumerate(lines):
        if line.startswith("var ("):
            in_var_block = True
        elif in_var_block and line.startswith(")"):
            in_var_block = False
        elif in_var_block:
            package_var_lines.add(idx)

    for idx, line in enumerate(lines):
        stripped = line.strip()
        if re.match(r"^for\b", stripped):
            end = _matching_brace(lines, idx)
            block = lines[idx : end + 1]
            for offset, block_line in enumerate(block):
                if REMOTE_CALL_RE.search(block_line):
                    findings.append(
                        Finding(
                            "go_loop_remote_calls", ["11", "12"], relative, idx + offset + 1,
                            _snippet(block, offset),
                            "loop body performs a remote call; check for N+1 / serial fan-out",
                        )
                    )
                if DB_CALL_RE.search(block_line):
                    findings.append(
                        Finding(
                            "go_loop_db_calls", ["1", "9"], relative, idx + offset + 1,
                            _snippet(block, offset),
                            "loop body performs a DB statement; check for N+1 or per-row writes",
                        )
                    )
        if "LIKE" in line.upper() and re.search(r"LIKE\s*\?", line):
            near = "\n".join(lines[max(0, idx - 3) : idx + 1])
            if '"%"' in near or "'%'" in near or "%" in near:
                findings.append(
                    Finding(
                        "leading_wildcard_like", ["6"], relative, idx + 1, _snippet(lines, idx),
                        "LIKE with leading wildcard pattern cannot use a B-tree index",
                    )
                )
        if re.search(r"\bLIMIT\b[^;\n]*\bOFFSET\b|\bOFFSET\s+\?", line.upper()):
            findings.append(
                Finding(
                    "offset_pagination", ["4"], relative, idx + 1, _snippet(lines, idx),
                    "OFFSET pagination cost grows with page depth",
                )
            )
        if re.search(r"COUNT\s*\(\s*\*\s*\)", line, re.IGNORECASE):
            findings.append(
                Finding(
                    "count_star", ["5"], relative, idx + 1, _snippet(lines, idx),
                    "COUNT(*) site; verify it is not on a hot list endpoint with large rows",
                )
            )
        if GO_HTTP_CLIENT_RE.search(line):
            window = "\n".join(lines[idx : idx + 6])
            if "Timeout:" not in window:
                findings.append(
                    Finding(
                        "go_http_client_without_timeout", ["14"], relative, idx + 1,
                        _snippet(lines, idx), "http.Client constructed without Timeout",
                    )
                )
        if re.search(r"\bregexp\.(?:MustCompile|Compile)\(\s*[`\"]", line) and idx not in package_var_lines and line[:1] in ("\t", " "):
            for back in range(idx, max(-1, idx - 25), -1):
                if lines[back].lstrip().startswith("func "):
                    findings.append(
                        Finding(
                            "go_regex_compile_in_function", ["25"], relative, idx + 1,
                            _snippet(lines, idx), "constant regex compiled inside a function (may recompile on hot path)",
                        )
                    )
                    break
        if re.match(r"^go\s+func|^go\s+\w", stripped):
            findings.append(
                Finding("go_goroutine_spawn", ["28"], relative, idx + 1, _snippet(lines, idx),
                        "goroutine spawn site (check lifecycle/leak bounds)")
            )
        if FILE_IO_LOG_RE.search(line) and not stripped.startswith("func "):
            findings.append(
                Finding("go_sync_file_write", ["24", "30"], relative, idx + 1, _snippet(lines, idx),
                        "synchronous file write; verify it is not on the per-request hot path")
            )
        if re.search(r"SELECT\s+\*", line, re.IGNORECASE):
            findings.append(
                Finding("select_star", ["20"], relative, idx + 1, _snippet(lines, idx),
                        "SELECT * fetches every column; check payload/row width")
            )
    # Multiline SQL literals without LIMIT (heuristic).
    text = "\n".join(lines)
    for match in re.finditer(r"`(\s*SELECT\b[^`]*)`", text, re.IGNORECASE | re.DOTALL):
        body = match.group(1)
        upper = body.upper()
        if re.search(r"\bLIMIT\b", upper) or re.search(r"\bCOUNT\s*\(", upper) or "EXISTS" in upper or "PRAGMA" in upper or "RETURNING" in upper or "CASE " in upper:
            continue
        if "FROM" not in upper:
            continue
        line_no = text[: match.start()].count("\n") + 1
        if re.search(r"WHERE\s+\w+\s*=\s*\?", upper) and "ORDER BY" not in upper and "IN (" not in upper:
            kind_note = "single-row lookup should carry LIMIT 1"
        else:
            kind_note = "SELECT without LIMIT; confirm bounded result size"
        findings.append(
            Finding("go_sql_literal_without_limit", ["3"], relative, line_no, _snippet(lines, line_no - 1), kind_note)
        )
    return findings


class _PythonVisitor(ast.NodeVisitor):
    BLOCKING_ATTRS = {"sleep", "run", "call", "check_output", "execute", "executemany", "commit", "fetchall"}
    HEAVY_MODULES = {
        "fitz", "docx", "pptx", "openpyxl", "sentence_transformers", "kokoro_onnx", "piper", "soundfile", "faiss",
    }

    def __init__(self, relative: str, lines: Sequence[str]) -> None:
        self.relative = relative
        self.lines = lines
        self.findings: List[Finding] = []
        self.async_depth = 0
        self.func_depth = 0
        self.func_stack: List[tuple[str, bool]] = []

    def _add(self, kind: str, items: List[str], node: ast.AST, note: str) -> None:
        line = getattr(node, "lineno", 1)
        self.findings.append(Finding(kind, items, self.relative, line, _snippet(self.lines, line - 1), note))

    @staticmethod
    def _is_cached_function(node: ast.FunctionDef | ast.AsyncFunctionDef) -> bool:
        for decorator in node.decorator_list:
            target = decorator.func if isinstance(decorator, ast.Call) else decorator
            name = _PythonVisitor._call_name_from_expr(target)
            if name.split(".")[-1] in {"lru_cache", "cache"}:
                return True
        return False

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        self.async_depth += 1
        self.func_depth += 1
        self.func_stack.append((node.name, self._is_cached_function(node)))
        self.generic_visit(node)
        self.func_stack.pop()
        self.func_depth -= 1
        self.async_depth -= 1

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self.func_depth += 1
        self.func_stack.append((node.name, self._is_cached_function(node)))
        self.generic_visit(node)
        self.func_stack.pop()
        self.func_depth -= 1

    def visit_For(self, node: ast.For) -> None:
        self._scan_loop(node)
        self.generic_visit(node)

    def visit_While(self, node: ast.While) -> None:
        self._scan_loop(node)
        self.generic_visit(node)

    def _scan_loop(self, node: ast.AST) -> None:
        body_nodes = [child for child in ast.walk(node) if child is not node]
        for child in body_nodes:
            if isinstance(child, ast.Call):
                name = self._call_name(child)
                if name in {"execute", "executemany", "commit"} or name.endswith(".execute"):
                    self._add("py_loop_db_calls", ["1", "9"], child, "loop body executes a DB statement")
                if name in {"get", "post", "put", "delete", "request"} and any(
                    module in name for module in ("requests", "httpx", "client", "http")
                ):
                    self._add("py_loop_http_calls", ["11", "12"], child, "loop body performs an HTTP call")

    def visit_Call(self, node: ast.Call) -> None:
        name = self._call_name(node)
        line_text = _snippet(self.lines, getattr(node, "lineno", 1) - 1)
        if name == "sqlite3.connect" or name.endswith("sqlite3.connect"):
            self._add("py_sqlite_connect", ["7", "16"], node, "new SQLite connection per call site")
        if name in {"httpx.AsyncClient", "httpx.Client", "httpx.Client()", "httpx.AsyncClient()"}:
            window = "\n".join(self.lines[node.lineno - 1 : node.lineno + 4])
            if "timeout" not in window:
                self._add("py_http_client_without_timeout", ["14"], node, "HTTP client created without explicit timeout")
            current_func = self.func_stack[-1][0] if self.func_stack else ""
            if self.func_depth > 0 and current_func != "__init__":
                self._add("py_http_client_per_call", ["16", "34"], node, "HTTP client created inside a function (no shared pool / new handshake per call)")
        if name in {"re.compile"} or name == "compile" and "re." in line_text:
            current_cached = self.func_stack[-1][1] if self.func_stack else False
            if self.func_depth > 0 and not current_cached:
                self._add("py_regex_compile_in_function", ["25"], node, "regex compiled inside a function")
        if isinstance(node.func, ast.Attribute) and isinstance(node.func.value, ast.Name):
            if node.func.value.id == "time" and node.func.attr == "sleep":
                if self.async_depth > 0:
                    self._add("py_blocking_sleep_in_async", ["23"], node, "time.sleep blocks the event loop")
            if node.func.value.id == "requests" and node.func.attr in {"get", "post", "put", "delete", "request"}:
                if self.async_depth > 0:
                    self._add("py_blocking_http_in_async", ["23"], node, "sync requests call inside async function")
        if self.async_depth > 0:
            for module in self.HEAVY_MODULES:
                if module in line_text or module in name:
                    self._add("py_heavy_cpu_in_async", ["26", "25"], node, "heavy processing library used inside async function")
        self.generic_visit(node)

    @staticmethod
    def _call_name(node: ast.Call) -> str:
        func = node.func
        if isinstance(func, ast.Attribute):
            base = _PythonVisitor._call_name_from_expr(func.value)
            return f"{base}.{func.attr}" if base else func.attr
        if isinstance(func, ast.Name):
            return func.id
        return ""

    @staticmethod
    def _call_name_from_expr(expr: ast.AST) -> str:
        if isinstance(expr, ast.Name):
            return expr.id
        if isinstance(expr, ast.Attribute):
            base = _PythonVisitor._call_name_from_expr(expr.value)
            return f"{base}.{expr.attr}" if base else expr.attr
        if isinstance(expr, ast.Call):
            return _PythonVisitor._call_name(expr)
        return ""


def scan_python_file(path: Path, relative: str) -> List[Finding]:
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    source = "\n".join(lines)
    findings: List[Finding] = []
    try:
        tree = ast.parse(source, filename=relative)
    except SyntaxError as exc:
        return [Finding("py_parse_error", [], relative, exc.lineno or 1, str(exc), "unable to parse Python file")]
    visitor = _PythonVisitor(relative, lines)
    visitor.visit(tree)
    findings.extend(visitor.findings)

    combined = re.sub(r"\s+", " ", source)
    for match in re.finditer(r"CREATE INDEX[^;]*", source, re.IGNORECASE):
        _ = match
    if re.search(r"LIKE\s+['\"]%|LIKE\s+\?[^;]{0,80}%\s*\+|like\s*=\s*f?['\"]%", source):
        for idx, line in enumerate(lines):
            if re.search(r"LIKE\s+['\"]%|like\s*=\s*f?['\"]%", line, re.IGNORECASE):
                findings.append(
                    Finding("leading_wildcard_like", ["6"], relative, idx + 1, _snippet(lines, idx),
                            "LIKE with leading wildcard cannot use a B-tree index")
                )
    for idx, line in enumerate(lines):
        if not line[:1].isspace() and re.match(r"^\s*(?:import|from)\s+", line):
            for module in _PythonVisitor.HEAVY_MODULES:
                if module in line and (
                    line.strip().startswith(f"import {module}")
                    or line.strip().startswith(f"from {module}")
                    or f"import {module}" in line
                ):
                    findings.append(
                        Finding("py_heavy_top_level_import", ["27"], relative, idx + 1, _snippet(lines, idx),
                                "heavy library imported at module import time (startup/cold-start cost)")
                    )
        if re.search(r"SELECT\s+\*", line, re.IGNORECASE):
            findings.append(
                Finding("select_star", ["20"], relative, idx + 1, _snippet(lines, idx),
                        "SELECT * fetches every column; check payload/row width")
            )
        if FIXED_SLEEP_RE.search(line):
            findings.append(
                Finding("fixed_retry_sleep", ["15"], relative, idx + 1, _snippet(lines, idx),
                        "fixed sleep without jitter in retry/fallback path")
            )
        if re.search(r"\bLIMIT\b[^;\n]*\bOFFSET\b|\bOFFSET\s+\?", line, re.IGNORECASE):
            findings.append(
                Finding("offset_pagination", ["4"], relative, idx + 1, _snippet(lines, idx),
                        "OFFSET pagination cost grows with page depth")
            )
        if re.search(r"COUNT\s*\(\s*\*\s*\)", line, re.IGNORECASE):
            findings.append(
                Finding("count_star", ["5"], relative, idx + 1, _snippet(lines, idx),
                        "COUNT(*) site; verify it is not on a hot path with large tables")
            )
        if re.search(r"\.fetchall\(\)", line) and "limit" not in "\n".join(lines[max(0, idx - 6) : idx + 1]).lower():
            findings.append(
                Finding("py_unbounded_fetchall", ["3"], relative, idx + 1, _snippet(lines, idx),
                        "fetchall without nearby LIMIT; confirm result set is bounded")
            )
    return findings


def scan_backend(backend_root: Path) -> Dict[str, object]:
    """Scan Go and Python production sources under backend_root."""
    src_root = backend_root / "src"
    all_findings: List[Finding] = []
    go_files = list(_iter_files(src_root, [".go"]))
    py_files = list(_iter_files(src_root, [".py"]))
    for path in go_files:
        all_findings.extend(scan_go_file(path, str(path.relative_to(backend_root))))
    for path in py_files:
        all_findings.extend(scan_python_file(path, str(path.relative_to(backend_root))))

    by_kind: Dict[str, List[Finding]] = {}
    for finding in all_findings:
        by_kind.setdefault(finding.kind, []).append(finding)
    summary = {kind: len(values) for kind, values in sorted(by_kind.items())}
    return {
        "files_scanned": {"go": len(go_files), "python": len(py_files)},
        "summary": summary,
        "findings": [asdict(f) for f in all_findings],
        "by_kind": {kind: [f.metric() for f in values] for kind, values in by_kind.items()},
    }


def scanner_metrics(scan: Dict[str, object]) -> List[Dict[str, object]]:
    """Convert scanner summary counts into PERF_METRIC-shaped records."""
    summary: Dict[str, int] = scan["summary"]  # type: ignore[assignment]
    by_kind: Dict[str, List[Dict[str, object]]] = scan["by_kind"]  # type: ignore[assignment]

    def metric(kind: str, items: List[str], check: str, status: str, unit: str, note: str) -> Dict[str, object]:
        locations = [entry["location"] for entry in by_kind.get(kind, [])][:8]
        return {
            "suite": "static",
            "area": "scanner",
            "check": check,
            "items": items,
            "status": status,
            "value": summary.get(kind, 0),
            "unit": unit,
            "detail": note + (f" | locations: {', '.join(locations)}" if locations else ""),
        }

    return [
        metric("go_loop_remote_calls", ["11", "12"], "go_loop_remote_calls", "INFO",
               "sites", "loops containing remote calls (Go); runtime tests gate actual N+1 paths"),
        metric("go_loop_db_calls", ["1", "9"], "go_loop_db_calls", "INFO",
               "sites", "loops containing DB calls (Go); runtime statement counts gate hot paths"),
        metric("py_loop_db_calls", ["1", "9"], "py_loop_db_calls", "INFO",
               "sites", "loops containing DB calls (Python); runtime statement counts gate hot paths"),
        metric("py_loop_http_calls", ["11", "12"], "py_loop_http_calls", "INFO",
               "sites", "loops containing HTTP calls (Python); runtime tests gate actual fan-out"),
        metric("go_sql_literal_without_limit", ["3"], "go_sql_literal_without_limit",
               "WARN" if summary.get("go_sql_literal_without_limit", 0) else "PASS",
               "queries", "multiline SELECT literals without LIMIT"),
        metric("py_unbounded_fetchall", ["3"], "py_unbounded_fetchall",
               "WARN" if summary.get("py_unbounded_fetchall", 0) else "PASS",
               "sites", "fetchall without nearby LIMIT"),
        metric("leading_wildcard_like", ["6"], "leading_wildcard_like",
               "WARN" if summary.get("leading_wildcard_like", 0) else "PASS",
               "sites", "LIKE percentage-prefixed search predicates"),
        metric("offset_pagination", ["4"], "offset_pagination",
               "INFO" if summary.get("offset_pagination", 0) else "PASS",
               "sites", "OFFSET pagination sites (keyset cursor path and query plans verified at runtime)"),
        metric("count_star", ["5"], "count_star", "INFO", "sites",
               "COUNT(*) sites (review hot paths)"),
        metric("go_http_client_without_timeout", ["14"], "go_http_client_without_timeout",
               "WARN" if summary.get("go_http_client_without_timeout", 0) else "PASS",
               "clients", "http.Client without Timeout"),
        metric("py_http_client_without_timeout", ["14"], "py_http_client_without_timeout",
               "WARN" if summary.get("py_http_client_without_timeout", 0) else "PASS",
               "clients", "Python HTTP clients without explicit timeout"),
        metric("py_http_client_per_call", ["16"], "py_http_client_in_function",
               "WARN" if summary.get("py_http_client_per_call", 0) else "PASS",
               "clients", "HTTP clients constructed inside functions (no shared pool)"),
        metric("py_sqlite_connect", ["7", "16"], "py_sqlite_connect_sites",
               "PASS" if summary.get("py_sqlite_connect", 0) <= 1 else "WARN",
               "sites", "sqlite3.connect call sites (one persistent factory expected; runtime tests verify reuse)"),
        metric("fixed_retry_sleep", ["15"], "fixed_retry_sleep_sites",
               "WARN" if summary.get("fixed_retry_sleep", 0) else "PASS",
               "sites", "fixed-duration sleeps on fallback/retry paths (no jitter)"),
        metric("go_regex_compile_in_function", ["25"], "go_regex_compile_in_function",
               "WARN" if summary.get("go_regex_compile_in_function", 0) else "PASS",
               "sites", "regex compiled inside functions (Go)"),
        metric("py_regex_compile_in_function", ["25"], "py_regex_compile_in_function",
               "WARN" if summary.get("py_regex_compile_in_function", 0) else "PASS",
               "sites", "regex compiled inside functions (Python)"),
        metric("py_blocking_sleep_in_async", ["23"], "py_blocking_sleep_in_async",
               "WARN" if summary.get("py_blocking_sleep_in_async", 0) else "PASS",
               "sites", "blocking time.sleep inside async functions"),
        metric("py_blocking_http_in_async", ["23"], "py_blocking_http_in_async",
               "WARN" if summary.get("py_blocking_http_in_async", 0) else "PASS",
               "sites", "blocking requests calls inside async functions"),
        metric("py_heavy_cpu_in_async", ["26", "25"], "py_heavy_cpu_in_async",
               "WARN" if summary.get("py_heavy_cpu_in_async", 0) else "PASS",
               "sites", "heavy parsing/embedding/audio libraries referenced inside async functions"),
        metric("go_goroutine_spawn", ["28"], "go_goroutine_spawn_sites", "INFO",
               "sites", "goroutine spawn sites (review cancellation/leaks)"),
        metric("select_star", ["20"], "select_star_sites",
               "WARN" if summary.get("select_star", 0) else "PASS",
               "sites", "SELECT * occurrences (Go + Python)"),
        metric("go_sync_file_write", ["24", "30"], "go_sync_file_write_sites",
               "INFO" if summary.get("go_sync_file_write", 0) else "PASS",
               "sites", "synchronous file write sites in Go (includes intentional one-off durable writes; runtime tests gate hot paths)"),
        metric("py_heavy_top_level_import", ["27"], "py_heavy_top_level_imports",
               "WARN" if summary.get("py_heavy_top_level_import", 0) else "PASS",
               "imports", "heavy libraries imported at process startup"),
    ]


def main() -> None:
    backend_root = Path(__file__).resolve().parents[2]
    print(json.dumps(scan_backend(backend_root), indent=2))


if __name__ == "__main__":
    main()
