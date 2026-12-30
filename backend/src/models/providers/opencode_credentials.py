"""Bearer-token discovery for OpenCode Go subscription inference."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
from dataclasses import dataclass
from typing import Any, Callable, Optional

from ..types import AuthenticationError


@dataclass(frozen=True)
class OpencodeCredential:
    """Resolved bearer token with its origin and expiry."""

    token: str
    source: str
    expires_at: Optional[float] = None


def export_opencode_credentials() -> Any:
    """Reads local OpenCode credentials through the CLI export command."""
    completed = subprocess.run(
        ["opencode", "auth", "export"],
        capture_output=True,
        text=True,
        timeout=5.0,
        check=False,
    )
    if completed.returncode != 0:
        raise RuntimeError(
            completed.stderr.strip() or f"opencode auth export exited with {completed.returncode}"
        )
    return json.loads(completed.stdout or "[]")


class OpencodeCredentialResolver:
    """Resolves an OpenCode Go bearer token from explicit key, env, or local OpenCode login."""

    API_KEY_ENV = "OPENCODE_API_KEY"

    def __init__(self, exporter: Optional[Callable[[], Any]] = None) -> None:
        self._exporter = exporter or export_opencode_credentials

    def resolve(self, api_key: Optional[str] = None) -> str:
        """Returns the first usable credential: explicit key, env key, then active local login."""
        explicit = (api_key or "").strip()
        if explicit:
            return explicit
        env_key = os.environ.get(self.API_KEY_ENV, "").strip()
        if env_key:
            return env_key
        local = self._resolve_local_credential()
        if local is not None:
            return local.token
        raise AuthenticationError(
            "OpenCode Go credentials not found. Set OPENCODE_API_KEY or sign in with `opencode auth login`."
        )

    def _resolve_local_credential(self) -> Optional[OpencodeCredential]:
        try:
            credentials = self._exporter()
        except (OSError, RuntimeError, subprocess.SubprocessError, json.JSONDecodeError) as exc:
            sys.stderr.write(f"[opencode] Could not read local OpenCode login: {exc}\n")
            return None
        return self._select_credential(credentials)

    @staticmethod
    def _select_credential(credentials: Any) -> Optional[OpencodeCredential]:
        entries = credentials if isinstance(credentials, list) else []
        now_seconds = time.time()
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            if str(entry.get("integrationID", "")).lower() != "opencode" or not entry.get("active"):
                continue
            credential = OpencodeCredentialResolver._parse_oauth_entry(entry, now_seconds)
            if credential is not None:
                return credential
        return None

    @staticmethod
    def _parse_oauth_entry(entry: dict, now_seconds: float) -> Optional[OpencodeCredential]:
        value = entry.get("value") or {}
        token = str(value.get("access") or "").strip()
        if not token or str(value.get("type", "")) != "oauth":
            return None
        expires_ms = value.get("expires")
        expires_at = float(expires_ms) / 1000.0 if isinstance(expires_ms, (int, float)) else None
        if expires_at is not None and expires_at <= now_seconds:
            sys.stderr.write(
                "[opencode] Local OpenCode login token expired; run `opencode auth login` or set OPENCODE_API_KEY.\n"
            )
            return None
        return OpencodeCredential(token=token, source="opencode-cli", expires_at=expires_at)
