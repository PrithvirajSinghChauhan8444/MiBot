"""Persistent manager runtime with cached client, prompt blocks, and profile digest."""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import sqlite3
import threading
from typing import Any, Callable, Dict, List, Optional, Tuple

from src.config_paths import REPO_ROOT, resolve_config_path
from src.models.factory import ModelFactory
from src.models.provider_governance import ProviderGovernance
from src.orchestrator.manager.manager_compact_context import (
    _persona_section,
    compact_profile_digest,
)
from src.orchestrator.manager.manager_stream import (
    build_stream_system_prompt,
    run_stream_response,
)

_MEMORY_FILES = (
    "profile.md",
    "core_profile.md",
    "rules.md",
    "system_info.md",
    "directories.md",
    "bindings.md",
)


class ManagerRuntime:
    """Reuses one ManagerAgent, provider client, and static prompt blocks per daemon."""

    def __init__(
        self,
        *,
        config_dir: Optional[str | Path] = None,
        memory_dir: Optional[str | Path] = None,
        manager_factory: Optional[Callable[[], Any]] = None,
        client_factory: Optional[Callable[..., Any]] = None,
        profile_loader: Optional[Callable[[], str]] = None,
        memory_db_path: Optional[str | Path] = None,
        governance: Optional[ProviderGovernance] = None,
    ) -> None:
        self._config_dir_override = Path(config_dir) if config_dir else None
        self._memory_dir_override = Path(memory_dir) if memory_dir else None
        self._memory_db_path_override = Path(memory_db_path) if memory_db_path else None
        self._manager_factory = manager_factory
        self._client_factory = client_factory
        self._profile_loader = profile_loader
        self._governance = governance
        self._lock = threading.RLock()

        self._manager: Optional[Any] = None
        self._config_signature: Optional[Tuple[Any, ...]] = None
        self._system_prompt: Optional[str] = None
        self._system_prompt_signature: Optional[Tuple[Any, ...]] = None
        self._persona_section: Optional[str] = None
        self._persona_signature: Optional[Tuple[Any, ...]] = None
        self._profile_digest: Optional[str] = None
        self._profile_signature: Optional[Tuple[Any, ...]] = None
        self._client: Optional[Any] = None
        self._client_key: Optional[str] = None
        self._cache_metrics: Dict[str, int] = {
            "config_hits": 0,
            "config_misses": 0,
            "config_invalidations": 0,
            "prompt_hits": 0,
            "prompt_misses": 0,
            "prompt_invalidations": 0,
            "persona_hits": 0,
            "persona_misses": 0,
            "persona_invalidations": 0,
            "profile_hits": 0,
            "profile_misses": 0,
            "profile_invalidations": 0,
            "stale_grounding_served": 0,
            "stale_grounding_invalidated": 0,
        }

    def cache_metrics(self) -> Dict[str, int]:
        """Returns cache hit/miss/invalidation/stale-grounding counters."""
        with self._lock:
            return dict(self._cache_metrics)

    def _note_cache(self, name: str, *, hit: bool, invalidated: bool = False) -> None:
        if hit:
            self._cache_metrics[f"{name}_hits"] += 1
        else:
            self._cache_metrics[f"{name}_misses"] += 1
        if invalidated:
            self._cache_metrics[f"{name}_invalidations"] += 1

    def current_manager(self) -> Any:
        """Returns the cached ManagerAgent, rebuilding when config files change."""
        signature = self._config_signature_now()
        with self._lock:
            if self._manager is None:
                self._note_cache("config", hit=False, invalidated=False)
                self._manager = self._create_manager()
                self._config_signature = signature
                self._system_prompt = None
                self._system_prompt_signature = None
                self._client = None
                self._client_key = None
            elif signature != self._config_signature:
                self._note_cache("config", hit=False, invalidated=True)
                if self._system_prompt is not None:
                    self._cache_metrics["prompt_invalidations"] += 1
                self._manager = self._create_manager()
                self._config_signature = signature
                self._system_prompt = None
                self._system_prompt_signature = None
                self._client = None
                self._client_key = None
            else:
                self._note_cache("config", hit=True)
            return self._manager

    def _create_manager(self) -> Any:
        if self._manager_factory is not None:
            return self._manager_factory()
        from src.orchestrator.manager.manager import ManagerAgent

        return ManagerAgent()

    def client_for(self, manager: Any) -> Any:
        """Returns a cached provider client for the manager's model configuration."""
        key = self._client_cache_key(manager)
        with self._lock:
            if self._client is not None and self._client_key == key:
                return self._client
            if self._client_factory is not None:
                client = self._client_factory(
                    model_id=manager.model_id,
                    temperature=manager.temperature,
                    **manager.model_client_kwargs(),
                )
            else:
                client = ModelFactory.get_client(
                    model_id=manager.model_id,
                    temperature=manager.temperature,
                    governance=self._governance,
                    **manager.model_client_kwargs(),
                )
            self._client = client
            self._client_key = key
            return client

    def _client_cache_key(self, manager: Any) -> str:
        return json.dumps(
            {
                "model_id": manager.model_id,
                "temperature": manager.temperature,
                "kwargs": manager.model_client_kwargs(),
            },
            sort_keys=True,
            default=str,
        )

    def system_prompt_for(self, manager: Any) -> str:
        """Returns the cached compact streaming system prompt."""
        signature = self._config_signature_now()
        with self._lock:
            if self._system_prompt is None:
                self._note_cache("prompt", hit=False)
                self._system_prompt = build_stream_system_prompt(manager.build_stream_system_prompt())
                self._system_prompt_signature = signature
            elif signature != self._system_prompt_signature:
                self._note_cache("prompt", hit=False, invalidated=True)
                self._system_prompt = build_stream_system_prompt(manager.build_stream_system_prompt())
                self._system_prompt_signature = signature
            else:
                self._note_cache("prompt", hit=True)
            return self._system_prompt

    def persona_section_for(self) -> str:
        """Returns the cached active persona block."""
        signature = self._config_signature_now()
        with self._lock:
            if self._persona_section is None:
                self._note_cache("persona", hit=False)
                self._persona_section = _persona_section()
                self._persona_signature = signature
            elif signature != self._persona_signature:
                self._note_cache("persona", hit=False, invalidated=True)
                self._persona_section = _persona_section()
                self._persona_signature = signature
            else:
                self._note_cache("persona", hit=True)
            return self._persona_section

    def profile_digest_for(self) -> str:
        """Returns the cached compact profile digest, invalidated on memory file changes."""
        signature = self._memory_signature_now()
        with self._lock:
            if self._profile_digest is None:
                self._note_cache("profile", hit=False)
                raw = self._profile_loader() if self._profile_loader is not None else _load_core_profile()
                self._profile_digest = compact_profile_digest(raw)
                self._profile_signature = signature
            elif signature != self._profile_signature:
                self._note_cache("profile", hit=False, invalidated=True)
                self._cache_metrics["stale_grounding_invalidated"] += 1
                raw = self._profile_loader() if self._profile_loader is not None else _load_core_profile()
                self._profile_digest = compact_profile_digest(raw)
                self._profile_signature = signature
            else:
                self._note_cache("profile", hit=True)
            return self._profile_digest

    async def stream_response(
        self,
        *,
        goal: str,
        context_data: Optional[Dict[str, Any]],
        conversation_history: Optional[List[Dict[str, Any]]],
        attachments: Optional[List[Dict[str, Any]]],
        telemetry_recorder: Optional[Any],
        session_id: str,
        turn_id: str,
        trace_id: str,
        on_text: Callable[[str], Any],
    ) -> Dict[str, Any]:
        """Runs the streaming manager turn using cached runtime resources."""
        manager = self.current_manager()
        user_content = manager.build_stream_user_content(
            goal=goal,
            context_data=context_data,
            conversation_history=conversation_history,
            attachments=attachments,
            profile_digest=self.profile_digest_for(),
            persona_section=self.persona_section_for(),
        )
        return await run_stream_response(
            manager,
            goal=goal,
            context_data=context_data,
            conversation_history=conversation_history,
            attachments=attachments,
            telemetry_recorder=telemetry_recorder,
            session_id=session_id,
            turn_id=turn_id,
            trace_id=trace_id,
            on_text=on_text,
            client=self.client_for(manager),
            stream_system_prompt=self.system_prompt_for(manager),
            user_content=user_content,
        )

    async def legacy_plan(
        self,
        *,
        goal: str,
        context_data: Optional[Dict[str, Any]],
        conversation_history: Optional[List[Dict[str, Any]]],
        attachments: Optional[List[Dict[str, Any]]],
        telemetry_recorder: Optional[Any],
        session_id: str,
        turn_id: str,
        trace_id: str,
    ) -> Dict[str, Any]:
        """Runs the legacy JSON plan path through the cached manager instance."""
        manager = self.current_manager()
        return await manager.plan(
            goal=goal,
            context_data=context_data,
            conversation_history=conversation_history,
            attachments=attachments,
            telemetry_recorder=telemetry_recorder,
            session_id=session_id,
            turn_id=turn_id,
            trace_id=trace_id,
        )

    def _config_signature_now(self) -> Tuple[Tuple[str, int, int], ...]:
        paths: List[Path] = [
            self._config_file("agents.json"),
            self._config_file("system.json"),
        ]
        agents_dir = REPO_ROOT / "backend" / "src" / "agents"
        paths.extend(sorted(agents_dir.glob("*/*_config.json")))
        personas_dir = self._config_dir() / "personas"
        if personas_dir.is_dir():
            paths.extend(sorted(personas_dir.glob("*.md")))
        return self._file_signature(paths)

    def _memory_signature_now(self) -> Tuple[Any, ...]:
        memory_dir = self._memory_dir()
        file_sig = self._file_signature([memory_dir / name for name in _MEMORY_FILES])
        sqlite_sig = self._sqlite_memory_signature()
        return (file_sig, sqlite_sig) if sqlite_sig else file_sig

    def _memory_db_path(self) -> Path:
        if self._memory_db_path_override is not None:
            return self._memory_db_path_override
        return self._memory_dir() / "storage" / "memories.db"

    def _sqlite_memory_signature(self) -> Tuple[Any, ...]:
        """Reads a content-derived SQLite revision so memory mutations invalidate the digest."""
        db_path = self._memory_db_path()
        if not db_path.is_file():
            return ()
        try:
            conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True, timeout=1.0)
        except sqlite3.Error:
            return ("sqlite-unreadable", str(db_path))
        try:
            cursor = conn.execute(
                "SELECT COUNT(*), COALESCE(MAX(updated_at), 0), COALESCE(SUM(is_active), 0) "
                "FROM episodic_memories"
            )
            row = cursor.fetchone()
            file_sig = self._file_signature([db_path, Path(str(db_path) + "-wal")])
            return ("sqlite", tuple(row or ()), file_sig)
        except sqlite3.Error:
            return ("sqlite-no-table", self._file_signature([db_path]))
        finally:
            conn.close()

    @staticmethod
    def _file_signature(paths: List[Path]) -> Tuple[Tuple[Any, ...], ...]:
        items: List[Tuple[Any, ...]] = []
        for path in paths:
            try:
                stat = path.stat()
            except OSError:
                continue
            try:
                digest = hashlib.sha256(path.read_bytes()).hexdigest()
            except OSError:
                digest = "unreadable"
            items.append((str(path), stat.st_mtime_ns, stat.st_size, digest))
        return tuple(items)

    def _config_file(self, name: str) -> Path:
        if self._config_dir_override is not None:
            return self._config_dir_override / name
        return resolve_config_path(f"config/{name}")

    def _config_dir(self) -> Path:
        if self._config_dir_override is not None:
            return self._config_dir_override
        return self._config_file("system.json").parent

    def _memory_dir(self) -> Path:
        if self._memory_dir_override is not None:
            return self._memory_dir_override
        env_dir = os.environ.get("AI_ASSISTANT_MEMORY_DIR", "").strip()
        if env_dir:
            return Path(os.path.abspath(os.path.expanduser(os.path.expandvars(env_dir))))
        try:
            cfg = json.loads(self._config_file("system.json").read_text(encoding="utf-8"))
            if isinstance(cfg, dict) and cfg.get("memory_dir"):
                raw = str(cfg["memory_dir"])
                return Path(os.path.abspath(os.path.expanduser(os.path.expandvars(raw))))
        except (OSError, json.JSONDecodeError):
            pass
        workspace = os.environ.get("AI_ASSISTANT_WORKSPACE_DIR", "").strip()
        if workspace:
            return Path(os.path.abspath(os.path.expanduser(os.path.expandvars(workspace)))) / "Memory"
        return Path.home() / ".config" / "ai_assistant" / "Memory"


def _load_core_profile() -> str:
    from src.context.context_grounding import load_core_profile

    return load_core_profile()
