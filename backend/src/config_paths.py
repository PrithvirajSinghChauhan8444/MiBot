"""Neutral runtime configuration and workspace path resolution for Python layers."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[2]


def _expand_path(raw: str) -> Path:
    return Path(os.path.abspath(os.path.expanduser(os.path.expandvars(raw.strip()))))


def default_external_workspace_dir() -> Path:
    """Returns the external workspace root from AI_ASSISTANT_WORKSPACE_DIR or ~/.config/ai_assistant."""
    env_ws = os.environ.get("AI_ASSISTANT_WORKSPACE_DIR", "").strip()
    if env_ws:
        return _expand_path(env_ws)
    return Path.home() / ".config" / "ai_assistant"


def resolve_config_dir() -> Path:
    """Resolves the active config directory via env vars, CWD, or repo root."""
    candidates: list[Path] = []
    env_cfg = os.environ.get("AI_ASSISTANT_CONFIG_DIR", "").strip()
    if env_cfg:
        candidates.append(_expand_path(env_cfg))

    env_ws = os.environ.get("AI_ASSISTANT_WORKSPACE_DIR", "").strip()
    if env_ws:
        candidates.append(_expand_path(env_ws) / "config")

    candidates.append(Path("config"))
    candidates.append(REPO_ROOT / "config")

    for candidate in candidates:
        if candidate.is_dir():
            return candidate
    return Path("config")


def resolve_config_path(config_path: str | Path) -> Path:
    """Resolves a config file path (e.g. 'config/system.json') against the active config dir."""
    raw = Path(config_path)
    if raw.is_absolute():
        return raw

    parts = raw.parts
    if parts and parts[0] == "config":
        rel = Path(*parts[1:]) if len(parts) > 1 else Path(".")
        resolved = resolve_config_dir() / rel
        if resolved.exists():
            return resolved
        repo_fallback = REPO_ROOT / "config" / rel
        if repo_fallback.exists():
            return repo_fallback
        return resolved

    if raw.exists():
        return raw
    candidate = resolve_config_dir() / raw
    if candidate.exists():
        return candidate
    return raw


def load_config_dotenv(override: bool = False) -> Optional[Path]:
    """Loads .env from the resolved config directory (falling back to CWD .env)."""
    env_path = resolve_config_path("config/.env")
    if env_path.is_file():
        load_dotenv(env_path, override=override)
        return env_path
    cwd_env = Path(".env")
    if cwd_env.is_file():
        load_dotenv(cwd_env, override=override)
        return cwd_env
    return None
