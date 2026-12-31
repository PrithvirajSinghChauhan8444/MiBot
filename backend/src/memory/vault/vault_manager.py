"""Hierarchical Markdown Knowledge Vault Manager Facade.

Coordinates path validation, atomic file persistence, section edits,
and master indexing.
"""

from __future__ import annotations

from pathlib import Path
import re
from typing import List, Optional, Tuple

from src.context.token_budget import (
    chars_to_token_budget,
    count_tokens,
    truncate_to_tokens,
)
from src.memory.profiles.atomic_file import atomic_write_text
from src.memory.vault.indexer import VaultIndexer
from src.memory.vault.paths import resolve_vault_dir, safe_vault_path
from src.memory.vault.section_editor import (
    delete_section_entry,
    extract_section,
    filter_lines_by_query,
    upsert_section_entry,
)
from src.memory.vault.templates import (
    DEFAULT_DEVICES_MD,
    DEFAULT_PROFILE_MD,
    DEFAULT_RULES_MD,
    DEFAULT_SYSTEM_INFO_MD,
    DEFAULT_TECH_PREFERENCES_MD,
    DEFAULT_WORKFLOWS_MD,
)

# Preference bullets that express an obligation outrank ordinary profile facts when the
# profile must be compacted; otherwise an explicit "never do X" rule can be truncated away.
_IMPERATIVE_MARKERS = (
    "never",
    "always",
    "do not",
    "don't",
    "must",
    "only",
    "without consent",
    "strictly",
)
_PROFILE_BULLET_PREFIXES = ("- ", "* ", "• ")
_PROFILE_LINE_TOKEN_LIMIT = 55
_IMPERATIVE_PATTERN = re.compile(
    r"\b(?:" + "|".join(re.escape(marker) for marker in _IMPERATIVE_MARKERS) + r")\b",
    re.IGNORECASE,
)


class VaultManager:
    """Manages reading, writing, section-grouping, and indexing for the markdown vault."""

    def __init__(self, vault_dir: Optional[str] = None) -> None:
        self.root_dir = resolve_vault_dir(vault_dir)
        self.root_dir.mkdir(parents=True, exist_ok=True)
        self.indexer = VaultIndexer(self.root_dir)
        self._ensure_baseline_files()

    def _ensure_baseline_files(self) -> None:
        """Initializes standard vault files, migrating legacy files if present."""
        self._init_profile()
        self._init_file("rules.md", DEFAULT_RULES_MD)
        self._init_file("system_info.md", DEFAULT_SYSTEM_INFO_MD)
        self._init_file("devices.md", DEFAULT_DEVICES_MD)
        self._init_file("tech_preferences.md", DEFAULT_TECH_PREFERENCES_MD)
        self._init_file("workflows.md", DEFAULT_WORKFLOWS_MD)

    def _init_file(self, filename: str, default_content: str) -> Path:
        target = self.root_dir / filename
        if not target.is_file():
            atomic_write_text(str(target), default_content.strip() + "\n")
        return target

    def _init_profile(self) -> None:
        """Initializes profile.md, migrating legacy core_profile.md and accounts.md if found."""
        profile_path = self.root_dir / "profile.md"
        if profile_path.is_file():
            return

        core_profile = self.root_dir / "core_profile.md"
        accounts = self.root_dir / "accounts.md"

        if core_profile.is_file():
            content = core_profile.read_text(encoding="utf-8").strip()
            if accounts.is_file():
                content += "\n\n" + accounts.read_text(encoding="utf-8").strip()
            atomic_write_text(str(profile_path), content + "\n")
            return

        atomic_write_text(str(profile_path), DEFAULT_PROFILE_MD.strip() + "\n")

    def read(
        self,
        file_path: Optional[str] = None,
        query: Optional[str] = None,
        section: Optional[str] = None,
    ) -> str:
        """Reads or searches content in the vault."""
        if not file_path:
            return self.indexer.search_all(query or "")

        target = safe_vault_path(self.root_dir, file_path)
        if not target.is_file():
            return f"Error: File '{file_path}' not found in memory vault."

        content = target.read_text(encoding="utf-8")
        if section:
            return extract_section(content, section)
        if query:
            return filter_lines_by_query(content, query, file_path)
        return content.strip()

    def add(
        self,
        file_path: str,
        section: str,
        content: str,
        key: Optional[str] = None,
    ) -> str:
        """Adds or updates an entry within a specified section of a markdown file."""
        target = safe_vault_path(self.root_dir, file_path)
        target.parent.mkdir(parents=True, exist_ok=True)

        existing_text = target.read_text(encoding="utf-8") if target.is_file() else ""
        updated_text, status = upsert_section_entry(existing_text, section, content, key)

        atomic_write_text(str(target), updated_text)
        self.indexer.ensure_indexed(file_path)
        return f"Successfully {status} in '{file_path}' under section '## {section}'."

    def remove(self, file_path: str, section: str, key: str) -> str:
        """Removes an entry from a section in a markdown file."""
        target = safe_vault_path(self.root_dir, file_path)
        if not target.is_file():
            return f"Error: File '{file_path}' not found."

        existing_text = target.read_text(encoding="utf-8")
        updated_text, removed = delete_section_entry(existing_text, section, key)

        if not removed:
            return f"Key or pattern '{key}' was not found in '{file_path}' section '## {section}'."

        atomic_write_text(str(target), updated_text)
        return f"Successfully removed '{key}' from '{file_path}' section '## {section}'."

    def create(self, file_path: str, description: str, initial_content: str = "") -> str:
        """Creates a new topic markdown file or subdirectory and updates index.md."""
        target = safe_vault_path(self.root_dir, file_path)
        target.parent.mkdir(parents=True, exist_ok=True)

        if not initial_content.strip():
            title = target.stem.replace("_", " ").title()
            initial_content = f"# {title}\n\n## Overview\n"

        atomic_write_text(str(target), initial_content.strip() + "\n")
        self.indexer.register_entry(file_path, description)
        return f"Created file '{file_path}' and registered in index.md."

    def get_profile_markdown(self) -> str:
        """Returns the current profile.md contents for startup grounding."""
        return self.read("profile.md")

    def get_rules_markdown(self) -> str:
        """Returns the current rules.md contents for startup grounding."""
        return self.read("rules.md")

    def get_system_info_markdown(self) -> str:
        """Returns the current system_info.md contents if present."""
        return self.read("system_info.md")

    def get_optional_markdown(self, filename: str) -> str:
        """Reads a vault markdown file if it exists, returning empty string otherwise."""
        try:
            target = safe_vault_path(self.root_dir, filename)
            if target.is_file():
                return target.read_text(encoding="utf-8").strip()
        except Exception:
            pass
        return ""

    @staticmethod
    def _truncate_block_tokens(text: str, max_tokens: int, file_hint: str) -> str:
        cleaned = text.strip()
        if not cleaned or max_tokens <= 0 or count_tokens(cleaned) <= max_tokens:
            return cleaned
        note = f'\n... [truncated; call memory_read(file="{file_hint}") for full details]'
        note_tokens = count_tokens(note)
        budget = max_tokens - note_tokens if max_tokens > note_tokens else max(1, max_tokens // 2)
        return truncate_to_tokens(cleaned, budget, mode="head", suffix="").rstrip() + note

    @staticmethod
    def _is_priority_profile_line(line: str) -> bool:
        stripped = line.strip()
        if not stripped:
            return False
        if stripped.startswith(_PROFILE_BULLET_PREFIXES):
            return bool(_IMPERATIVE_PATTERN.search(stripped))
        return bool(_IMPERATIVE_PATTERN.search(stripped))

    @classmethod
    def _compact_profile_markdown_tokens(
        cls,
        text: str,
        max_tokens: int,
        file_hint: str = "profile.md",
        exclude_lines: Optional[set[str]] = None,
    ) -> str:
        """Compacts profile markdown within max_tokens while prioritizing imperative rules."""
        cleaned = text.strip()
        if not cleaned or max_tokens <= 0:
            return cleaned

        skip_keys = exclude_lines or set()
        if count_tokens(cleaned) <= max_tokens and not skip_keys:
            return cleaned

        priority_entries: List[Tuple[str, str]] = []
        normal_entries: List[Tuple[str, str]] = []
        current_heading = ""

        for raw_line in cleaned.splitlines():
            stripped = raw_line.strip()
            if not stripped:
                continue
            if stripped.startswith("#"):
                current_heading = stripped
                continue
            if stripped.lower() in skip_keys:
                continue
            line_val = truncate_to_tokens(stripped, _PROFILE_LINE_TOKEN_LIMIT)
            if cls._is_priority_profile_line(stripped):
                priority_entries.append((current_heading, line_val))
            else:
                normal_entries.append((current_heading, line_val))

        truncation_note = f'\n... [truncated; call memory_read(file="{file_hint}") for full details]'
        note_tokens = count_tokens(truncation_note)
        budget = max(16, max_tokens - note_tokens) if max_tokens > note_tokens else max_tokens

        selected: List[str] = []
        used_tokens = 0
        seen_lines: set[str] = set()
        last_heading = ""
        omitted = False

        for heading, entry in priority_entries + normal_entries:
            norm_key = entry.lower()
            if norm_key in seen_lines:
                continue
            chunk_lines: List[str] = []
            if heading and heading != last_heading:
                chunk_lines.append(heading)
            chunk_lines.append(entry)
            chunk = "\n".join(chunk_lines)
            cost = count_tokens(chunk) + (1 if selected else 0)
            if used_tokens + cost > budget:
                omitted = True
                continue
            selected.extend(chunk_lines)
            used_tokens += cost
            seen_lines.add(norm_key)
            if heading:
                last_heading = heading

        if not selected:
            return cls._truncate_block_tokens(cleaned, max_tokens, file_hint)

        output = "\n".join(selected).strip()
        if omitted:
            output = output + truncation_note
        return output

    @staticmethod
    def _truncate_block(text: str, max_chars: int, file_hint: str) -> str:
        """Deprecated character-based wrapper; converts to a token budget."""
        return VaultManager._truncate_block_tokens(
            text, chars_to_token_budget(max_chars), file_hint
        )

    @classmethod
    def _compact_profile_markdown(
        cls,
        text: str,
        max_chars: int,
        file_hint: str = "profile.md",
        exclude_lines: Optional[set[str]] = None,
    ) -> str:
        """Deprecated character-based wrapper; converts to a token budget."""
        return cls._compact_profile_markdown_tokens(
            text, chars_to_token_budget(max_chars), file_hint, exclude_lines
        )

    def record_dynamic_fact(
        self,
        category: str,
        section: str,
        content: str,
        key: Optional[str] = None,
    ) -> str:
        """Dynamically creates or updates an entry under any category file (e.g. 'devices', 'tech_preferences', 'homelab')."""
        raw_name = category.strip().lower().replace(" ", "_")
        if not raw_name.endswith(".md"):
            raw_name += ".md"

        target = safe_vault_path(self.root_dir, raw_name)
        if not target.is_file():
            title = target.stem.replace("_", " ").title()
            initial_content = f"# {title}\n\n## {section}\n"
            self.create(raw_name, f"User knowledge category for {title}", initial_content)

        return self.add(raw_name, section, content, key=key)

    def get_compact_grounding_digest(
        self,
        include_system: bool = True,
        max_profile_chars: Optional[int] = None,
        max_rules_chars: Optional[int] = None,
        max_devices_chars: Optional[int] = None,
        max_tech_pref_chars: Optional[int] = None,
        max_system_chars: Optional[int] = None,
        max_dirs_chars: Optional[int] = None,
        max_bindings_chars: Optional[int] = None,
        max_core_profile_chars: Optional[int] = None,
        *,
        max_profile_tokens: Optional[int] = None,
        max_rules_tokens: Optional[int] = None,
        max_devices_tokens: Optional[int] = None,
        max_tech_pref_tokens: Optional[int] = None,
        max_system_tokens: Optional[int] = None,
        max_dirs_tokens: Optional[int] = None,
        max_bindings_tokens: Optional[int] = None,
        max_core_profile_tokens: Optional[int] = None,
    ) -> str:
        """Assembles a token-bounded grounding digest from vault markdown files.

        Token kwargs are canonical; legacy ``*_chars`` kwargs are converted to
        token budgets when the matching token kwarg is absent.
        """
        def _resolve(tokens: Optional[int], chars: Optional[int], default_tokens: int) -> int:
            if tokens is not None:
                return tokens
            if chars is not None:
                return chars_to_token_budget(chars)
            return default_tokens

        profile_budget = _resolve(max_profile_tokens, max_profile_chars, 625)
        rules_budget = _resolve(max_rules_tokens, max_rules_chars, 0)
        devices_budget = _resolve(max_devices_tokens, max_devices_chars, 250)
        tech_budget = _resolve(max_tech_pref_tokens, max_tech_pref_chars, 250)
        system_budget = _resolve(max_system_tokens, max_system_chars, 500)
        dirs_budget = _resolve(max_dirs_tokens, max_dirs_chars, 500)
        bindings_budget = _resolve(max_bindings_tokens, max_bindings_chars, 300)
        core_budget = _resolve(max_core_profile_tokens, max_core_profile_chars, 750)

        sections = []

        core_profile_md = self.get_optional_markdown("core_profile.md")
        core_lines: set[str] = set()
        if core_profile_md:
            compacted_core = self._compact_profile_markdown_tokens(
                core_profile_md, core_budget, "core_profile.md"
            )
            sections.append(compacted_core)
            core_lines = {
                ln.strip().lower()
                for ln in compacted_core.splitlines()
                if ln.strip() and not ln.strip().startswith("#")
            }

        rules_md = self.get_optional_markdown("rules.md")
        if rules_md:
            sections.append(self._truncate_block_tokens(rules_md, rules_budget, "rules.md"))

        accounts_md = self.get_optional_markdown("accounts.md")
        if accounts_md:
            sections.append(self._truncate_block_tokens(accounts_md, 250, "accounts.md"))

        profile_md = self.get_optional_markdown("profile.md")
        if profile_md:
            sections.append(
                self._compact_profile_markdown_tokens(
                    profile_md, profile_budget, "profile.md", exclude_lines=core_lines
                )
            )

        devices_md = self.get_optional_markdown("devices.md")
        if devices_md:
            sections.append(self._truncate_block_tokens(devices_md, devices_budget, "devices.md"))

        tech_pref_md = self.get_optional_markdown("tech_preferences.md")
        if tech_pref_md:
            sections.append(self._truncate_block_tokens(tech_pref_md, tech_budget, "tech_preferences.md"))

        if include_system:
            for fname, limit in (
                ("system_info.md", system_budget),
                ("directories.md", dirs_budget),
                ("bindings.md", bindings_budget),
            ):
                content = self.get_optional_markdown(fname)
                if content:
                    sections.append(self._truncate_block_tokens(content, limit, fname))

        return "\n\n".join(s for s in sections if s).strip()
