"""Runtime configuration and browser binary resolution for the BrowserAgent MCP bridge."""

from __future__ import annotations

import json
import logging
import os
import shutil
import socket
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urlparse

logger = logging.getLogger(__name__)


def try_load_dotenv() -> None:
    """Loads .env key-value pairs into os.environ when not already set."""
    candidates = [".env", "config/.env", "../config/.env", "../../config/.env"]
    for path in candidates:
        if not os.path.isfile(path):
            continue
        try:
            with open(path, "r", encoding="utf-8") as handle:
                for line in handle:
                    line = line.strip()
                    if not line or line.startswith("#"):
                        continue
                    line = line.removeprefix("export ")
                    if "=" not in line:
                        continue
                    key, val = line.split("=", 1)
                    key = key.strip()
                    val = val.strip().strip("'\"")
                    if key and key not in os.environ:
                        os.environ[key] = val
        except OSError as exc:
            logger.warning("Failed to read %s: %s", path, exc)
        return


def load_browser_config() -> Dict[str, Any]:
    """Loads browser_config.json from common working directories."""
    candidates = [
        os.getenv("BROWSER_CONFIG_PATH", ""),
        "src/agents/browser/browser_config.json",
        "backend/src/agents/browser/browser_config.json",
        "../src/agents/browser/browser_config.json",
        "../../src/agents/browser/browser_config.json",
    ]
    for candidate in candidates:
        if not candidate or not os.path.isfile(candidate):
            continue
        try:
            data = json.loads(Path(candidate).read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except (OSError, json.JSONDecodeError) as exc:
            logger.warning("Ignoring invalid browser config %s: %s", candidate, exc)
    return {}


def normalize_viewport_size(raw: Optional[str]) -> str:
    """Returns an empty string for auto/native modes so Playwright follows the window."""
    value = (raw or "").strip()
    if value.lower() in ("", "auto", "native", "none", "window"):
        return ""
    return value


def env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


_BROWSER_SEARCH_CANDIDATES: Dict[str, List[str]] = {
    "brave": [
        "brave",
        "brave-browser",
        "/usr/bin/brave",
        "/usr/bin/brave-browser",
        "/opt/brave.com/brave/brave-browser",
        "/snap/bin/brave",
    ],
    "chrome": [
        "google-chrome-stable",
        "google-chrome",
        "chrome",
        "/usr/bin/google-chrome-stable",
        "/usr/bin/google-chrome",
        "/opt/google/chrome/google-chrome",
    ],
    "chromium": [
        "chromium",
        "chromium-browser",
        "/usr/bin/chromium",
        "/usr/lib/chromium/chromium",
        "/usr/bin/chromium-browser",
        "/snap/bin/chromium",
    ],
}


def _find_executable(candidates: List[str]) -> Optional[str]:
    for candidate in candidates:
        if "/" in candidate:
            if os.path.isfile(candidate) and os.access(candidate, os.X_OK):
                return candidate
        else:
            found = shutil.which(candidate)
            if found:
                return found
    return None


def resolve_browser(browser_type: Optional[str] = None) -> Tuple[str, str]:
    """Resolves an installed browser binary, falling back to auto-detection."""
    requested = (browser_type or os.getenv("BROWSER_TYPE", "auto")).lower().strip()
    if requested == "google-chrome":
        requested = "chrome"
    if requested and requested != "auto":
        executable = _find_executable(_BROWSER_SEARCH_CANDIDATES.get(requested, []))
        if executable:
            return requested, executable
    for browser_name in ("brave", "chrome", "chromium"):
        executable = _find_executable(_BROWSER_SEARCH_CANDIDATES[browser_name])
        if executable:
            return browser_name, executable
    return "chromium", ""


def resolve_user_data_dir(
    browser_type: str,
    profile_name: Optional[str] = None,
    explicit_dir: Optional[str] = None,
) -> str:
    """Computes the persistent profile directory path for the assistant."""
    if explicit_dir:
        return os.path.expanduser(explicit_dir)
    name = (profile_name or os.getenv("BROWSER_PROFILE_NAME", "assistant-profile")).strip()
    if not name:
        name = "assistant-profile"
    return os.path.join(os.path.expanduser("~"), ".config", f"{browser_type}-{name}")


def resolve_browser_output_dir(workspace_dir: Optional[str] = None) -> str:
    """Resolves the directory for screenshots and browser artifacts."""
    explicit = os.getenv("BROWSER_OUTPUT_DIR", "").strip()
    if explicit:
        return os.path.expanduser(explicit)
    if workspace_dir and workspace_dir.strip():
        return os.path.join(os.path.expanduser(workspace_dir.strip()), "artifacts", "browser")
    cfg_path = Path("config/system.json")
    if cfg_path.is_file():
        try:
            cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
            ws = str(cfg.get("workspace_dir") or "").strip()
            if ws:
                return os.path.join(os.path.expanduser(ws), "artifacts", "browser")
        except (OSError, json.JSONDecodeError) as exc:
            logger.warning("Could not read workspace_dir from %s: %s", cfg_path, exc)
    return os.path.join(os.path.expanduser("~"), ".config", "ai_assistant", "browser")


def is_cdp_open(cdp_url: str) -> bool:
    """Checks whether a Chrome DevTools Protocol endpoint accepts TCP connections."""
    if not cdp_url or not cdp_url.strip():
        return False
    parsed = urlparse(cdp_url if "://" in cdp_url else f"http://{cdp_url}")
    host = parsed.hostname or "127.0.0.1"
    port = parsed.port or 9222
    try:
        with socket.create_connection((host, port), timeout=0.5):
            return True
    except OSError:
        return False


def resolve_output_filename(name: Any, output_dir: str) -> Optional[str]:
    """Anchors explicit relative output names inside the browser artifacts directory."""
    if not isinstance(name, str) or not name.strip():
        return None
    expanded = os.path.expanduser(name.strip())
    if os.path.isabs(expanded):
        os.makedirs(os.path.dirname(expanded) or output_dir, exist_ok=True)
        return expanded
    clean = os.path.normpath(expanded)
    if clean == ".." or clean.startswith("../"):
        clean = os.path.basename(clean)
    destination = os.path.join(output_dir, clean)
    os.makedirs(os.path.dirname(destination) or output_dir, exist_ok=True)
    return destination
