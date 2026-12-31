"""Redaction helpers for credential-shaped values in logs/telemetry."""

from __future__ import annotations

import re

_REPLACEMENT = "[REDACTED]"

_PATTERNS = [
    re.compile(r"\bbearer\s+[A-Za-z0-9._~+/=-]{6,}", re.IGNORECASE),
    re.compile(r"\bsk-[A-Za-z0-9_-]{10,}"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}"),
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}"),
    re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}"),
    re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}"),
    re.compile(
        r"\b((?:api[_-]?key|access[_-]?token|refresh[_-]?token|id[_-]?token|client[_-]?secret|password|secret|token)\b\s*[=:]\s*[\"']?)([^\s\"',;&]+)",
        re.IGNORECASE,
    ),
    re.compile(r"([?&](?:access_token|refresh_token|id_token|api_key|key)=)([^&\s]+)", re.IGNORECASE),
]


def redact_secrets(text: str) -> str:
    """Replaces credential-shaped substrings with [REDACTED]."""
    if not text:
        return text
    out = text
    for pattern in _PATTERNS:
        if pattern.groups >= 2:
            out = pattern.sub(lambda m: m.group(1) + _REPLACEMENT, out)
        else:
            out = pattern.sub(_REPLACEMENT, out)
    return out
