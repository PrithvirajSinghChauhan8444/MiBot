"""JSON + Markdown report rendering for the backend performance audit."""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

from .checklist import CHECKLIST

SEVERITY = {"FAIL": 4, "WARN": 3, "PASS": 2, "INFO": 1, "N/A": 0}
STATUS_ICON = {"PASS": "PASS", "WARN": "WARN", "FAIL": "FAIL", "INFO": "INFO", "N/A": "N/A"}


def _status_rank(status: str) -> int:
    return SEVERITY.get(status, 0)


def _combine_status(metrics: List[Dict[str, Any]]) -> str:
    if not metrics:
        return ""
    statuses = [str(m.get("status", "INFO")).upper() for m in metrics]
    for candidate in ("FAIL", "WARN", "PASS", "INFO"):
        if candidate in statuses:
            return candidate
    return "INFO"


def aggregate_items(metrics: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    by_item: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for metric in metrics:
        for item_id in metric.get("items", []) or []:
            by_item[str(item_id)].append(metric)

    rows: List[Dict[str, Any]] = []
    for item in CHECKLIST:
        item_id = str(item["id"])
        item_metrics = by_item.get(item_id, [])
        auto_status = _combine_status(item_metrics)
        manual = item.get("manual") or {}
        if auto_status:
            status = auto_status
        elif manual:
            status = str(manual.get("status", "INFO"))
        else:
            status = "INFO"
        rows.append(
            {
                "id": item_id,
                "group": item["group"],
                "title": item["title"],
                "how": item["how"],
                "status": status,
                "metrics": item_metrics,
                "manual_note": manual.get("note", ""),
                "manual_status": manual.get("status", ""),
                "auto_status": auto_status,
            }
        )
    return rows


def _fmt_value(value: Any) -> str:
    if isinstance(value, float):
        if abs(value) >= 100:
            return f"{value:.1f}"
        if abs(value) >= 1:
            return f"{value:.2f}".rstrip("0").rstrip(".")
        return f"{value:.4f}".rstrip("0").rstrip(".")
    return str(value)


def _metric_brief(metric: Dict[str, Any]) -> str:
    check = metric.get("check", "?")
    value = _fmt_value(metric.get("value", ""))
    unit = metric.get("unit", "")
    status = metric.get("status", "INFO")
    return f"`{check}`={value} {unit} [{status}]"


def _short_list(values: Iterable[str], limit: int = 6) -> str:
    items = list(values)
    shown = items[:limit]
    suffix = f" (+{len(items) - limit} more)" if len(items) > limit else ""
    return "; ".join(shown) + suffix


def build_report_context(
    *,
    generated_at: str,
    label: str,
    repo_root: Path,
    backend_dir: Path,
    metrics: List[Dict[str, Any]],
    scan: Dict[str, Any],
    suites: Dict[str, Any],
    raw_files: Dict[str, str],
    go_version: str = "",
    git_commit: str = "",
) -> Dict[str, Any]:
    items = aggregate_items(metrics)
    status_counts: Dict[str, int] = defaultdict(int)
    for row in items:
        status_counts[row["status"]] += 1
    metric_counts: Dict[str, int] = defaultdict(int)
    for metric in metrics:
        metric_counts[str(metric.get("status", "INFO")).upper()] += 1
    warnings = [
        {
            "id": row["id"],
            "title": row["title"],
            "group": row["group"],
            "status": row["status"],
            "metrics": [m for m in row["metrics"] if str(m.get("status", "")).upper() in ("WARN", "FAIL")],
            "manual_note": row["manual_note"],
        }
        for row in items
        if row["status"] in ("WARN", "FAIL")
    ]
    return {
        "generated_at": generated_at,
        "label": label,
        "repo_root": str(repo_root),
        "backend_dir": str(backend_dir),
        "git_commit": git_commit,
        "go_version": go_version,
        "summary": {
            "checklist_status_counts": dict(status_counts),
            "metric_status_counts": dict(metric_counts),
            "metrics_total": len(metrics),
            "warn_or_fail_items": [row["id"] for row in warnings],
            "files_scanned": scan.get("files_scanned", {}),
            "scanner_summary": scan.get("summary", {}),
        },
        "suites": suites,
        "items": items,
        "static_findings": scan.get("by_kind", {}),
        "raw_output_files": raw_files,
        "metrics": metrics,
    }


def render_markdown(report: Dict[str, Any]) -> str:
    summary = report["summary"]
    counts = summary["checklist_status_counts"]
    lines: List[str] = []
    lines.append(f"# Backend Performance Audit Report — {report['generated_at']}")
    lines.append("")
    if report.get("label"):
        lines.append(f"**Label:** `{report['label']}`  ")
    if report.get("git_commit"):
        lines.append(f"**Git commit:** `{report['git_commit']}`  ")
    if report.get("go_version"):
        lines.append(f"**Go:** `{report['go_version']}`  ")
    lines.append("")
    lines.append("## Headline numbers")
    lines.append("")
    lines.append("| Checklist items | Count |")
    lines.append("|---|---:|")
    for status in ("PASS", "WARN", "FAIL", "INFO", "N/A"):
        lines.append(f"| {STATUS_ICON[status]} | {counts.get(status, 0)} |")
    lines.append(f"| **Total** | **{sum(counts.values())}** |")
    lines.append("")
    metric_counts = summary["metric_status_counts"]
    lines.append(
        f"**Metrics captured:** {summary['metrics_total']} "
        f"(PASS {metric_counts.get('PASS', 0)}, WARN {metric_counts.get('WARN', 0)}, "
        f"FAIL {metric_counts.get('FAIL', 0)}, INFO {metric_counts.get('INFO', 0)})"
    )
    files = summary.get("files_scanned", {})
    if files:
        lines.append(
            f"**Static scan coverage:** {files.get('go', 0)} Go files + {files.get('python', 0)} Python files"
        )
    lines.append("")
    lines.append("### Test suites")
    lines.append("")
    lines.append("| Suite | Status | Tests | Duration | Raw output |")
    lines.append("|---|---|---|---:|---|")
    for name, suite in report["suites"].items():
        status = "PASS" if suite.get("exit_code") == 0 else "FAIL"
        raw = report["raw_output_files"].get(name, "")
        lines.append(
            f"| {name} | {status} | {suite.get('summary', '')} | {suite.get('duration_ms', 0):.0f} ms | `{raw}` |"
        )
    lines.append("")
    lines.append("## Key findings (WARN / FAIL items)")
    lines.append("")
    warn_rows = [row for row in report["items"] if row["status"] in ("WARN", "FAIL")]
    if not warn_rows:
        lines.append("No WARN or FAIL items.")
    else:
        lines.append("| # | Group | Check | Status | Measured / evidence |")
        lines.append("|---|---|---|---|---|")
        for row in warn_rows:
            evidence_parts = []
            for metric in row["metrics"]:
                if str(metric.get("status", "")).upper() in ("WARN", "FAIL"):
                    evidence_parts.append(_metric_brief(metric))
            if not evidence_parts:
                evidence_parts = [_metric_brief(m) for m in row["metrics"][:3]]
            evidence = _short_list(evidence_parts, limit=4)
            if row["manual_note"]:
                evidence += f" — {row['manual_note']}"
            lines.append(
                f"| {row['id']} | {row['group']} | {row['title']} | {row['status']} | {evidence} |"
            )
    lines.append("")
    lines.append("## Full checklist (35 items)")
    lines.append("")
    lines.append("| # | Group | Check | Status | Key numbers / evidence |")
    lines.append("|---|---|---|---|---|")
    for row in report["items"]:
        evidence_parts = [_metric_brief(m) for m in row["metrics"][:4]]
        if len(row["metrics"]) > 4:
            evidence_parts.append(f"+{len(row['metrics']) - 4} more metrics")
        evidence = "; ".join(evidence_parts)
        if row["manual_note"]:
            if evidence:
                evidence += " — "
            evidence += row["manual_note"]
        if not evidence:
            evidence = "—"
        evidence = evidence.replace("|", "\\|")
        lines.append(f"| {row['id']} | {row['group']} | {row['title']} | {row['status']} | {evidence} |")
    lines.append("")
    lines.append("## Static scan findings")
    lines.append("")
    findings = report.get("static_findings", {})
    if not findings:
        lines.append("No static findings.")
    else:
        lines.append("| Kind | Count | Locations |")
        lines.append("|---|---:|---|")
        for kind in sorted(findings):
            entries = findings[kind]
            locations = [f"`{entry['location']}`" for entry in entries]
            lines.append(f"| {kind} | {len(entries)} | {_short_list(locations, limit=8)} |")
    lines.append("")
    lines.append("## All measurements")
    lines.append("")
    lines.append("| Suite | Area | Check | Items | Status | Value | Unit | Detail |")
    lines.append("|---|---|---|---|---|---:|---|---|")
    for metric in report["metrics"]:
        detail = str(metric.get("detail", "")).replace("|", "\\|")
        lines.append(
            f"| {metric.get('suite', '')} | {metric.get('area', '')} | `{metric.get('check', '')}` | "
            f"{','.join(metric.get('items', []) or [])} | {metric.get('status', '')} | "
            f"{_fmt_value(metric.get('value', ''))} | {metric.get('unit', '')} | {detail} |"
        )
    lines.append("")
    lines.append("## How to rerun")
    lines.append("")
    lines.append("```bash")
    lines.append("make perf-audit              # full audit + fresh report under reports/perf-audit/")
    lines.append("make perf-audit-go           # Go perf tests only (PERF_METRIC lines on stdout)")
    lines.append("make perf-audit-py           # Python perf tests only (pytest -m perf -s)")
    lines.append("cd backend && go test -run '^TestPerf' -v ./src/orchestrator/session ./src/scheduler/store ./src/signals ./src/connectors/google_connector/gmail ./src/gateway")
    lines.append("cd backend && ../.venv/bin/pytest -m perf -s")
    lines.append("```")
    lines.append("")
    lines.append("_Raw command output is saved next to this report; JSON report has the same data in machine-readable form._")
    lines.append("")
    return "\n".join(lines)


def write_report(report: Dict[str, Any], out_dir: Path, timestamp: str) -> Dict[str, Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    slug = f"{report['label']}_" if report.get("label") else ""
    json_path = out_dir / f"perf_report_{slug}{timestamp}.json"
    md_path = out_dir / f"perf_report_{slug}{timestamp}.md"
    latest_json = out_dir / "latest.json"
    latest_md = out_dir / "latest.md"
    payload = json.dumps(report, indent=2)
    markdown = render_markdown(report)
    json_path.write_text(payload + "\n", encoding="utf-8")
    md_path.write_text(markdown + "\n", encoding="utf-8")
    latest_json.write_text(payload + "\n", encoding="utf-8")
    latest_md.write_text(markdown + "\n", encoding="utf-8")
    return {"json": json_path, "markdown": md_path, "latest_json": latest_json, "latest_markdown": latest_md}
