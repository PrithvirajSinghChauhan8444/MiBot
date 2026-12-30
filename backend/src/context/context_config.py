"""Loader for ``config/context.json`` with spec-default fallback.

Mirrors ``context_config.go`` and the ``src.skills`` loader conventions:
missing file -> defaults; malformed file -> logged warning + defaults for
the CLI/library path, so a bad config never crashes a turn. Path templates
(``{workspace_dir}``, ``~``) are resolved at call time, never hardcoded.
"""

from __future__ import annotations

import json
import sys
from dataclasses import fields
from pathlib import Path
from typing import Any, Dict, Optional, Union

from src.context.context_models import (
    ContextConfig,
    ProfileFileConfig,
    ProfileGroundingConfig,
)

_BACKEND_ROOT = Path(__file__).resolve().parent.parent.parent
_PROJECT_ROOT = _BACKEND_ROOT.parent if (_BACKEND_ROOT.parent / "config").is_dir() else _BACKEND_ROOT
DEFAULT_CONTEXT_CONFIG_PATH = _PROJECT_ROOT / "config" / "context.json"


def _section_kwargs(default_section: Any, raw: Any) -> Dict[str, Any]:
    """Returns dataclass kwargs: defaults overlaid with known raw keys."""
    kwargs: Dict[str, Any] = {
        f.name: getattr(default_section, f.name) for f in fields(default_section)  # type: ignore[arg-type]
    }
    if isinstance(raw, dict):
        known = set(kwargs)
        kwargs.update({k: v for k, v in raw.items() if k in known})
    return kwargs


def _build_profile_grounding(raw: Any) -> ProfileGroundingConfig:
    defaults = ProfileGroundingConfig()
    if not isinstance(raw, dict):
        return defaults
    kwargs = _section_kwargs(defaults, raw)
    raw_files = raw.get("files")
    if isinstance(raw_files, dict):
        merged = dict(defaults.files)
        for name, file_raw in raw_files.items():
            base = merged.get(str(name), ProfileFileConfig())
            merged[str(name)] = ProfileFileConfig(**_section_kwargs(base, file_raw))
        kwargs["files"] = merged
    return ProfileGroundingConfig(**kwargs)


def _apply_zero_defaults(config: ContextConfig) -> None:
    """Refills numeric limits left at 0 by partial JSON (same rule as Go)."""
    if config.session.default_history_window <= 0:
        config.session.default_history_window = 50
    if config.session.max_title_runes <= 0:
        config.session.max_title_runes = 60
    if config.compaction.trigger_threshold <= 0:
        config.compaction.trigger_threshold = 16
    if config.compaction.fetch_uncompacted_limit <= 0:
        config.compaction.fetch_uncompacted_limit = 200
    if config.compaction.max_line_chars <= 0:
        config.compaction.max_line_chars = 180
    if config.compaction.max_summary_chars <= 0:
        config.compaction.max_summary_chars = 2400
    if config.planner.window_size <= 0:
        config.planner.window_size = 10
    if config.worker.history_turns <= 0:
        config.worker.history_turns = 4
    if config.worker.recent_turn_max_chars <= 0:
        config.worker.recent_turn_max_chars = 800
    if config.worker.older_turn_max_chars <= 0:
        config.worker.older_turn_max_chars = 300
    if config.worker.react_message_window <= 0:
        config.worker.react_message_window = 16
    if config.worker.react_min_message_window <= 0:
        config.worker.react_min_message_window = 6
    if config.worker.max_tool_output_chars <= 0:
        config.worker.max_tool_output_chars = 8_000
    if config.spillover.threshold_bytes <= 0:
        config.spillover.threshold_bytes = 102_400
    if config.spillover.preview_lines <= 0:
        config.spillover.preview_lines = 50


def context_config_from_dict(data: Any) -> ContextConfig:
    """Builds a ContextConfig from parsed JSON, overlaying spec defaults."""
    defaults = ContextConfig()
    if not isinstance(data, dict):
        return defaults
    config = ContextConfig(
        session=type(defaults.session)(**_section_kwargs(defaults.session, data.get("session"))),
        compaction=type(defaults.compaction)(
            **_section_kwargs(defaults.compaction, data.get("compaction"))
        ),
        working_state=type(defaults.working_state)(
            **_section_kwargs(defaults.working_state, data.get("working_state"))
        ),
        planner=type(defaults.planner)(**_section_kwargs(defaults.planner, data.get("planner"))),
        worker=type(defaults.worker)(**_section_kwargs(defaults.worker, data.get("worker"))),
        profile_grounding=_build_profile_grounding(data.get("profile_grounding")),
        spillover=type(defaults.spillover)(
            **_section_kwargs(defaults.spillover, data.get("spillover"))
        ),
    )
    _apply_zero_defaults(config)
    return config


def load_context_config(config_path: Optional[Union[str, Path]] = None) -> ContextConfig:
    """Loads config/context.json over spec defaults; missing file -> defaults."""
    target = Path(config_path) if config_path else DEFAULT_CONTEXT_CONFIG_PATH
    if target.is_file():
        try:
            data = json.loads(target.read_text(encoding="utf-8"))
            return context_config_from_dict(data)
        except (OSError, json.JSONDecodeError) as err:
            sys.stderr.write(f"[context] Warning: could not load {target}: {err}\n")
    return ContextConfig()


def resolve_template_path(raw_path: str, workspace_dir: Path) -> Path:
    """Expands ``{workspace_dir}`` and ``~``; anchors relatives at workspace_dir."""
    text = str(raw_path).strip()
    if not text:
        return Path("")
    text = text.replace("{workspace_dir}", str(workspace_dir))
    expanded = Path(text).expanduser()
    if expanded.is_absolute():
        return expanded
    return (workspace_dir / expanded).resolve()
