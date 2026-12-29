"""Decodes Playwright MCP image content blocks into multimodal attachments."""

from __future__ import annotations

import base64
import os
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Tuple

_IMAGE_LINK_PATTERN = re.compile(r"\]\(([^)]+\.(?:png|jpe?g|webp|gif))\)")
_MAX_IMAGE_BYTES = 25 * 1024 * 1024
_MIME_EXTENSIONS = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


def resolve_saved_image_path(text: str, output_dir: str) -> str | None:
    """Finds an existing screenshot path referenced by markdown in the tool output."""
    match = _IMAGE_LINK_PATTERN.search(text)
    if not match:
        return None
    candidate = match.group(1).strip()
    if not os.path.isabs(candidate):
        candidate = os.path.join(output_dir, candidate)
    return candidate if os.path.isfile(candidate) else None


def collect_image_attachments(
    output_dir: str, text: str, blocks: List[Any]
) -> Tuple[List[Dict[str, Any]], List[str]]:
    """Decodes image blocks, reusing saved paths or writing a new artifact file."""
    attachments: List[Dict[str, Any]] = []
    warnings: List[str] = []
    for index, block in enumerate(blocks):
        if not isinstance(block, dict):
            continue
        mime = str(block.get("mimeType") or "")
        is_image = str(block.get("type", "")).lower() == "image" or mime.lower().startswith("image/")
        if not is_image:
            continue
        mime = mime or "image/png"
        try:
            raw = base64.b64decode(str(block.get("data") or ""), validate=True)
        except (ValueError, TypeError) as exc:
            warnings.append(f"[browser media] image block {index} had invalid base64 data: {exc}")
            continue
        if not raw:
            warnings.append(f"[browser media] image block {index} was empty")
            continue
        if len(raw) > _MAX_IMAGE_BYTES:
            warnings.append(f"[browser media] image block {index} exceeds size limit")
            continue
        saved_path = resolve_saved_image_path(text, output_dir)
        if not saved_path:
            extension = _MIME_EXTENSIONS.get(mime.lower(), ".png")
            os.makedirs(output_dir, exist_ok=True)
            saved_path = os.path.join(output_dir, f"browser-{time.time_ns()}{extension}")
            try:
                Path(saved_path).write_bytes(raw)
            except OSError as exc:
                warnings.append(f"[browser media] failed to save image: {exc}")
                continue
        attachments.append(
            {"path": saved_path, "mime_type": mime, "filename": os.path.basename(saved_path)}
        )
    return attachments, warnings
