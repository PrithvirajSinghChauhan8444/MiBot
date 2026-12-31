"""Live host grounding: runtime environment, terminal discovery, profile.

Moved from ``src.agents.environment`` and ``ManagerAgent`` helpers. This
module imports no agents/orchestrator implementation: the persona section
and memory engine are injected by callers, and the memory vault is loaded
lazily inside ``load_core_profile`` (importing it at module load would drag
the embedding/FAISS stack — and its contracts — into every consumer).
"""

from __future__ import annotations

import getpass
import json
import os
import platform
import socket
import subprocess
import sys
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Iterator, Optional

from src.context.context_models import ContextConfig

_current_turn_channel: ContextVar[Optional[str]] = ContextVar(
    "current_turn_channel",
    default=None,
)


def get_current_turn_channel() -> Optional[str]:
    """Returns the client adapter/channel for the active async turn, if set."""
    return _current_turn_channel.get()


@contextmanager
def turn_channel_scope(channel: Optional[str]) -> Iterator[None]:
    """Binds the active client adapter/channel to the current async context."""
    normalized = str(channel).strip() if channel else None
    token = _current_turn_channel.set(normalized or None)
    try:
        yield
    finally:
        _current_turn_channel.reset(token)


def _read_os_pretty_name() -> str:
    """Reads PRETTY_NAME from /etc/os-release when available."""
    os_release = Path("/etc/os-release")
    if not os_release.is_file():
        return ""
    try:
        for line in os_release.read_text(encoding="utf-8", errors="ignore").splitlines():
            if line.startswith("PRETTY_NAME="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    except OSError as err:
        sys.stderr.write(f"[context] Warning: could not read {os_release}: {err}\n")
    return ""


def load_runtime_paths() -> Dict[str, Any]:
    """Loads workspace/artifacts/memory settings from config/system.json."""
    try:
        from src.config_paths import resolve_config_path

        target = resolve_config_path("config/system.json")
        if target.is_file():
            data = json.loads(target.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
    except (OSError, json.JSONDecodeError) as err:
        sys.stderr.write(f"[context] Warning: could not load system config: {err}\n")
    return {}


def build_runtime_environment(
    agent_name: str,
    model_name: Optional[str] = None,
    session_id: Optional[str] = None,
    extra_details: Optional[Dict[str, str]] = None,
    minimal: bool = False,
    channel: Optional[str] = None,
    runtime_config: Optional[Dict[str, Any]] = None,
) -> str:
    """Builds the authoritative self-identity & host environment block.

    ``minimal=True`` emits only identity, local time, and artifacts dir for
    non-OS agents. ``runtime_config`` may be injected (tests, callers that
    already loaded system.json); otherwise it is loaded per call, matching
    the old environment builder.
    """
    cfg = runtime_config if runtime_config is not None else load_runtime_paths()
    local_now = datetime.now().astimezone().isoformat(timespec="seconds")
    tz_cfg = cfg.get("timezone", "local")
    effective_channel = (channel or get_current_turn_channel() or "").strip()

    lines = [
        "### Agent Self-Identity & Host Environment (Live Runtime):",
        f"- **Agent**: `{agent_name}`",
    ]
    if model_name:
        lines.append(f"- **Model**: `{model_name}`")
    if session_id:
        lines.append(f"- **Session ID**: `{session_id}`")
    if effective_channel:
        lines.append(f"- **Client Adapter / Channel**: `{effective_channel}`")

    if minimal:
        lines.append(f"- **Local Time**: `{local_now}` (configured timezone: `{tz_cfg}`)")
        artifacts_dir = cfg.get("artifacts_dir")
        if artifacts_dir:
            lines.append(f"- **Artifacts Dir**: `{artifacts_dir}`")
        if extra_details:
            lines.extend(f"- **{key}**: {value}" for key, value in extra_details.items())
        return "\n".join(lines)

    try:
        user = getpass.getuser()
    except Exception:  # getpass can raise KeyError/OSError without env
        user = os.environ.get("USER") or os.environ.get("LOGNAME") or "unknown"

    try:
        hostname = socket.gethostname()
    except OSError:
        hostname = "unknown"

    os_pretty = _read_os_pretty_name()
    kernel = f"{platform.system()} {platform.release()} ({platform.machine()})"
    os_description = f"{os_pretty} — {kernel}" if os_pretty else kernel
    shell = os.environ.get("SHELL", "unknown")
    desktop = os.environ.get("XDG_CURRENT_DESKTOP") or "headless"
    wayland = os.environ.get("WAYLAND_DISPLAY") or "none"
    x11 = os.environ.get("DISPLAY") or "none"
    hyprland = "active" if os.environ.get("HYPRLAND_INSTANCE_SIGNATURE") else "inactive"

    workspace_dir = cfg.get("workspace_dir")
    default_cwd = str(workspace_dir).strip() if workspace_dir else str(Path.home())

    lines.extend(
        [
            f"- **OS / Kernel**: {os_description}",
            f"- **User @ Host**: `{user}@{hostname}` (Home: `{Path.home()}`)",
            f"- **Shell**: `{shell}`",
            f"- **Desktop / Display**: desktop=`{desktop}`, wayland=`{wayland}`, x11=`{x11}`, hyprland=`{hyprland}`",
            f"- **Default Working Dir**: `{default_cwd}`",
            f"- **Local Time**: `{local_now}` (configured timezone: `{tz_cfg}`)",
        ]
    )

    artifacts_dir = cfg.get("artifacts_dir")
    memory_dir = cfg.get("memory_dir")
    allowed_roots = cfg.get("allowed_access_roots")
    if workspace_dir:
        lines.append(f"- **Workspace Dir**: `{workspace_dir}`")
    if artifacts_dir:
        lines.append(f"- **Artifacts Dir**: `{artifacts_dir}`")
    if memory_dir:
        lines.append(f"- **Memory Dir**: `{memory_dir}`")
    if isinstance(allowed_roots, list) and allowed_roots:
        roots_str = ", ".join(f"`{root}`" for root in allowed_roots)
        lines.append(f"- **Allowed Access Roots**: {roots_str}")

    if extra_details:
        lines.extend(f"- **{key}**: {value}" for key, value in extra_details.items())
    return "\n".join(lines)


def build_memory_grounding(memory_engine: Any, include_system: bool = True) -> str:
    """Returns the engine's grounding prompt, or "" when unavailable.

    Duck-typed exactly like the old compose helper: engines may accept
    ``include_system`` or no arguments.
    """
    if memory_engine is None or not hasattr(memory_engine, "build_grounding_prompt"):
        return ""
    try:
        try:
            grounding = memory_engine.build_grounding_prompt(include_system=include_system)
        except TypeError:
            grounding = memory_engine.build_grounding_prompt()
    except Exception as err:
        sys.stderr.write(f"[context] Warning: memory grounding failed: {err}\n")
        return ""
    return str(grounding or "")


def compose_system_prompt(
    base_prompt: str,
    agent_name: str,
    model_client: Any = None,
    session_id: Optional[str] = None,
    memory_engine: Any = None,
    minimal_env: bool = False,
    include_grounding: bool = True,
    include_system_grounding: bool = True,
    include_persona: bool = True,
    channel: Optional[str] = None,
    persona_section: Optional[str] = None,
    runtime_config: Optional[Dict[str, Any]] = None,
) -> str:
    """Assembles base prompt + persona + runtime env + memory grounding.

    The persona section is caller-injected (agents layer owns personas);
    pass ``persona_section`` to include it. Grounding is appended once.
    """
    sections = [base_prompt.strip()] if base_prompt and base_prompt.strip() else []
    if include_persona and persona_section:
        sections.append(persona_section)

    model_name = getattr(model_client, "model_name", None) or getattr(model_client, "model_id", None)
    env_context = build_runtime_environment(
        agent_name=agent_name,
        model_name=model_name,
        session_id=session_id,
        minimal=minimal_env,
        channel=channel,
        runtime_config=runtime_config,
    )
    if env_context:
        sections.append(env_context)

    effective_prompt = "\n\n".join(sections)
    if include_grounding:
        grounding = build_memory_grounding(memory_engine, include_system=include_system_grounding)
        if grounding and "=== User Context and Memory Grounding ===" not in effective_prompt:
            effective_prompt = f"{effective_prompt}\n\n{grounding}".strip()
    return effective_prompt


def load_active_terminals(timeout_seconds: float = 2.0) -> str:
    """Discovers live tmux sessions; stale names in history must be ignored."""
    try:
        result = subprocess.run(
            ["tmux", "list-sessions", "-F", "#{session_name}\t#{session_attached}"],
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as err:
        sys.stderr.write(f"[context] Warning: tmux discovery failed: {err}\n")
        result = None

    lines = []
    if result is not None and result.returncode == 0 and result.stdout.strip():
        for raw_line in result.stdout.strip().splitlines():
            if not raw_line.strip():
                continue
            parts = raw_line.split("\t")
            name = parts[0].strip()
            attached = len(parts) > 1 and parts[1].strip() == "1"
            lines.append(f"- `{name}` ({'attached' if attached else 'detached'})")

    if lines:
        return (
            "Active Terminal Sessions on Host (Authoritative):\n"
            + "\n".join(lines)
            + "\n(Policy: Prefer routing terminal tasks to an existing available session unless the user explicitly requests a new session. "
            "Only the sessions listed above are currently running; ignore any other session names from prior conversation turns.)"
        )
    return (
        "Active Terminal Sessions on Host (Authoritative): None (0 active tmux sessions).\n"
        "(Policy: Any sessions mentioned in prior conversation history are closed; do not assume they are still running.)"
    )


def load_core_profile(
    config: Optional[ContextConfig] = None,
    base_dir: Optional[str] = None,
) -> str:
    """Loads profile/rules/system grounding digest from the Memory Vault.

    Caps come from ``config.profile_grounding.files`` when configured,
    falling back to the manager's historical caps. The vault is imported
    lazily (see module docstring); failures fall back to raw files, then "".
    """
    cfg = config or ContextConfig()
    files = cfg.profile_grounding.files

    def _cap(file_name: str, fallback_tokens: int) -> int:
        file_cfg = files.get(file_name)
        return file_cfg.max_tokens if file_cfg is not None else fallback_tokens

    try:
        from src.memory.vault.vault_manager import VaultManager

        resolved_base_dir = base_dir
        if resolved_base_dir is None:
            from src.memory.engine import resolve_memory_base_dir

            resolved_base_dir = resolve_memory_base_dir()
        vault = VaultManager(resolved_base_dir)
        digest = vault.get_compact_grounding_digest(
            include_system=True,
            max_core_profile_tokens=_cap("core_profile.md", 800),
            max_profile_tokens=_cap("profile.md", 800),
            max_rules_tokens=_cap("rules.md", 0),
            max_system_tokens=_cap("system_info.md", 650),
            max_dirs_tokens=_cap("directories.md", 650),
            max_bindings_tokens=300,
        )
        if digest:
            return digest
        core_profile_path = Path(resolved_base_dir) / "core_profile.md"
        if core_profile_path.is_file():
            content = core_profile_path.read_text(encoding="utf-8").strip()
            if content:
                return content
    except Exception as err:
        sys.stderr.write(f"[context] Warning: could not load core profile: {err}\n")

    default_memory_dir = Path.home() / ".config" / "ai_assistant" / "Memory"
    for candidate in (default_memory_dir / "profile.md", default_memory_dir / "core_profile.md"):
        if candidate.is_file():
            try:
                content = candidate.read_text(encoding="utf-8").strip()
            except OSError as err:
                sys.stderr.write(f"[context] Warning: could not read {candidate}: {err}\n")
                continue
            if content:
                return content
    return ""
