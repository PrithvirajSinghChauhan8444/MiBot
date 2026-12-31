"""Loader for ``config/context.json`` with spec-default fallback.

Mirrors ``context_config.go`` and the ``src.skills`` loader conventions:
missing file -> defaults; malformed file -> logged warning + defaults for
the CLI/library path, so a bad config never crashes a turn. Path templates
(``{workspace_dir}``, ``~``) are resolved at call time, never hardcoded.

All size limits are token budgets. Legacy character keys (``*_chars``,
``history_turns``) are still accepted and converted to tokens when the
corresponding token key is absent.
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
from src.context.token_budget import chars_to_token_budget

_BACKEND_ROOT = Path(__file__).resolve().parent.parent.parent
_PROJECT_ROOT = _BACKEND_ROOT.parent if (_BACKEND_ROOT.parent / "config").is_dir() else _BACKEND_ROOT
DEFAULT_CONTEXT_CONFIG_PATH = _PROJECT_ROOT / "config" / "context.json"

_LEGACY_TOKEN_KEYS = {
    "compaction": {
        "max_line_chars": "max_line_tokens",
        "max_summary_chars": "max_summary_tokens",
    },
    "working_state": {"max_active_goal_chars": "max_active_goal_tokens"},
    "worker": {
        "recent_turn_max_chars": "recent_turn_max_tokens",
        "older_turn_max_chars": "older_turn_max_tokens",
        "max_tool_output_chars": "max_tool_output_tokens",
    },
}


def _migrate_legacy_section(section_name: str, raw: Any) -> Any:
    """Maps legacy character-based keys onto token-based keys."""
    if not isinstance(raw, dict):
        return raw
    migrated = dict(raw)
    for old_key, new_key in _LEGACY_TOKEN_KEYS.get(section_name, {}).items():
        if old_key in migrated and new_key not in migrated:
            migrated[new_key] = chars_to_token_budget(int(migrated[old_key] or 0))
    if section_name == "worker" and "history_turns" in migrated:
        migrated.setdefault("history_max_messages", migrated["history_turns"])
    return migrated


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
            file_data = dict(file_raw) if isinstance(file_raw, dict) else {}
            if "max_chars" in file_data and "max_tokens" not in file_data:
                file_data["max_tokens"] = chars_to_token_budget(int(file_data["max_chars"] or 0))
            merged[str(name)] = ProfileFileConfig(**_section_kwargs(base, file_data))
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
    if config.compaction.trigger_token_threshold <= 0:
        config.compaction.trigger_token_threshold = 4000
    if config.compaction.keep_raw_tokens <= 0:
        config.compaction.keep_raw_tokens = 1500
    if config.compaction.fetch_uncompacted_limit <= 0:
        config.compaction.fetch_uncompacted_limit = 200
    if config.compaction.max_line_tokens <= 0:
        config.compaction.max_line_tokens = 48
    if config.compaction.max_summary_tokens <= 0:
        config.compaction.max_summary_tokens = 640
    if config.working_state.max_active_goal_tokens <= 0:
        config.working_state.max_active_goal_tokens = 48
    if config.planner.window_size <= 0:
        config.planner.window_size = 10
    if config.planner.history_budget_tokens <= 0:
        config.planner.history_budget_tokens = 2000
    if config.worker.history_max_messages <= 0:
        config.worker.history_max_messages = 12
    if config.worker.history_budget_tokens <= 0:
        config.worker.history_budget_tokens = 1800
    if config.worker.recent_turn_count <= 0:
        config.worker.recent_turn_count = 4
    if config.worker.recent_turn_max_tokens <= 0:
        config.worker.recent_turn_max_tokens = 220
    if config.worker.older_turn_max_tokens <= 0:
        config.worker.older_turn_max_tokens = 80
    if config.worker.react_message_window <= 0:
        config.worker.react_message_window = 16
    if config.worker.react_min_message_window <= 0:
        config.worker.react_min_message_window = 6
    if config.worker.react_context_budget_tokens <= 0:
        config.worker.react_context_budget_tokens = 6000
    if config.worker.max_tool_output_tokens <= 0:
        config.worker.max_tool_output_tokens = 2000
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
            **_section_kwargs(defaults.compaction, _migrate_legacy_section("compaction", data.get("compaction")))
        ),
        working_state=type(defaults.working_state)(
            **_section_kwargs(
                defaults.working_state,
                _migrate_legacy_section("working_state", data.get("working_state")),
            )
        ),
        planner=type(defaults.planner)(**_section_kwargs(defaults.planner, data.get("planner"))),
        worker=type(defaults.worker)(
            **_section_kwargs(defaults.worker, _migrate_legacy_section("worker", data.get("worker")))
        ),
        profile_grounding=_build_profile_grounding(data.get("profile_grounding")),
        spillover=type(defaults.spillover)(
            **_section_kwargs(defaults.spillover, data.get("spillover"))
        ),
    )
    _apply_zero_defaults(config)
    return config


def load_context_config(config_path: Optional[Union[str, Path]] = None) -> ContextConfig:
    """Loads config/context.json over spec defaults; missing file -> defaults."""
    if config_path:
        target = Path(config_path)
    else:
        from src.config_paths import resolve_config_path

        target = resolve_config_path("config/context.json")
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
