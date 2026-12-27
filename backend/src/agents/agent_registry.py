"""Canonical agent identity registry shared by factory, manager, and skills.

Every entry in ``config/agents.json`` is an agent instance with:

- ``id``: stable, immutable key used in plans, logs, and persisted history
  (the config entry key itself).
- ``name``: unique, human-facing identity used for task assignment.
- ``type``: the specialist template that owns the code and tools
  (``research``, ``browser``, ``manager``, ...). Several instances may share
  a type, but never a name.

Names are compared case-insensitively after normalization. Uniqueness is
global across ids, names, and aliases: a name always resolves to exactly one
agent.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterable, List, Mapping, Optional, Sequence, Tuple, Union

from src.agents.manifest import AgentManifest, find_agent_config, load_manifest

MAX_AGENT_NAME_LENGTH = 64
RESERVED_AGENT_KEYS = frozenset({"auto", "all"})
_AGENT_KEY_PATTERN = re.compile(r"[a-z0-9][a-z0-9 _-]*")
_WORD_SPLIT_PATTERN = re.compile(r"[ _-]+")


class AgentNameError(ValueError):
    """Raised when an agent name cannot be normalized into a valid identity key."""


class AgentNameConflict(AgentNameError):
    """Raised when two agents claim the same identity key."""


def normalize_agent_name(raw: Any) -> str:
    """Normalizes an agent id, name, or alias into its canonical lookup key.

    Rules (mirrored exactly by the Go registry): trim, collapse whitespace,
    reject non-ASCII, lowercase, then require ``[a-z0-9][a-z0-9 _-]*``.
    """
    if not isinstance(raw, str):
        raise AgentNameError(f"agent name must be a string, got {type(raw).__name__}")
    text = " ".join(raw.split())
    if not text:
        raise AgentNameError("agent name must not be empty")
    if not text.isascii():
        raise AgentNameError(
            f"agent name {raw!r} must be ASCII; use a display-only spelling elsewhere"
        )
    key = text.lower()
    if len(key) > MAX_AGENT_NAME_LENGTH:
        raise AgentNameError(
            f"agent name {raw!r} exceeds {MAX_AGENT_NAME_LENGTH} characters"
        )
    if not _AGENT_KEY_PATTERN.fullmatch(key):
        raise AgentNameError(
            f"agent name {raw!r} is invalid; expected [a-z0-9] then letters, digits, spaces, '_' or '-'"
        )
    if key in RESERVED_AGENT_KEYS:
        raise AgentNameError(f"agent name {raw!r} is reserved")
    return key


def default_agent_name(agent_id: str) -> str:
    """Returns the title-cased display name used when none is configured."""
    parts = [p for p in _WORD_SPLIT_PATTERN.split(agent_id.strip()) if p]
    return " ".join(p[:1].upper() + p[1:].lower() for p in parts)


@dataclass(frozen=True)
class AgentIdentity:
    """Resolved identity of one configured agent instance."""

    agent_id: str
    name: str
    agent_type: str
    aliases: Tuple[str, ...] = ()
    enabled: bool = True
    description: str = ""
    routing_rules: Tuple[str, ...] = ()
    fallback: str = ""

    @property
    def name_key(self) -> str:
        """Normalized form of the display name used for matching."""
        return normalize_agent_name(self.name)

    def identity_keys(self) -> Tuple[str, ...]:
        """Keys that must be globally unique for this agent (id, name, aliases)."""
        keys = [self.agent_id, self.name_key]
        keys.extend(normalize_agent_name(a) for a in self.aliases if a.strip())
        return _dedupe(keys)

    def matching_names(self) -> Tuple[str, ...]:
        """All normalized strings that may refer to this agent, including type."""
        return _dedupe([*self.identity_keys(), self.agent_type])


def _dedupe(values: Iterable[str]) -> Tuple[str, ...]:
    seen: Dict[str, None] = {}
    for value in values:
        if value and value not in seen:
            seen[value] = None
    return tuple(seen)


@dataclass
class AgentRegistry:
    """Validated collection of agent identities with unambiguous resolution."""

    identities: Tuple[AgentIdentity, ...] = ()
    _by_id: Dict[str, AgentIdentity] = field(default_factory=dict, repr=False)
    _by_key: Dict[str, str] = field(default_factory=dict, repr=False)
    conflicts: Tuple[str, ...] = ()

    def __post_init__(self) -> None:
        self._by_id = {identity.agent_id: identity for identity in self.identities}
        self._by_key = self._build_lookup(self.identities)

    @staticmethod
    def _build_lookup(identities: Sequence[AgentIdentity]) -> Dict[str, str]:
        lookup: Dict[str, str] = {}
        for identity in identities:
            for key in identity.identity_keys():
                lookup.setdefault(key, identity.agent_id)
        # A type is addressable only when it identifies a single instance.
        type_owners: Dict[str, set] = {}
        for identity in identities:
            type_owners.setdefault(identity.agent_type, set()).add(identity.agent_id)
        for agent_type, owners in type_owners.items():
            if len(owners) == 1 and agent_type not in lookup:
                lookup[agent_type] = next(iter(owners))
        return lookup

    @classmethod
    def from_config(
        cls,
        config: Mapping[str, Any],
        agents_dir: Optional[Union[str, Path]] = None,
    ) -> "AgentRegistry":
        """Builds and validates a registry from ``config/agents.json`` data.

        Manifests under ``agents_dir`` (when given) contribute aliases,
        descriptions, routing rules, and fallback capabilities.
        """
        identities = [
            _identity_from_entry(agent_id, entry, agents_dir)
            for agent_id, entry in config.items()
        ]
        if not any(i.agent_id == "manager" for i in identities):
            identities.append(
                AgentIdentity(
                    agent_id="manager",
                    name="Manager",
                    agent_type="manager",
                    description="Layer 2 cognitive planner.",
                )
            )
        identities.sort(key=lambda identity: identity.agent_id)
        _validate_unique_keys(identities)
        return cls(identities=tuple(identities))

    def resolve(self, raw: Any) -> Optional[AgentIdentity]:
        """Resolves an id, name, alias, or unambiguous type to its identity."""
        try:
            key = normalize_agent_name(raw)
        except AgentNameError:
            return None
        agent_id = self._by_key.get(key)
        return self._by_id.get(agent_id) if agent_id else None

    def require(self, raw: Any) -> AgentIdentity:
        """Resolves an identity or raises a descriptive error."""
        identity = self.resolve(raw)
        if identity is None:
            known = ", ".join(sorted(self._by_id)) or "none"
            raise AgentNameError(f"unknown agent {raw!r}; configured agents: {known}")
        return identity

    def get(self, agent_id: str) -> Optional[AgentIdentity]:
        try:
            key = normalize_agent_name(agent_id)
        except AgentNameError:
            return None
        identity = self._by_id.get(key)
        if identity is not None:
            return identity
        resolved = self.resolve(key)
        return resolved

    def active(self) -> List[AgentIdentity]:
        """Returns enabled identities in stable id order."""
        return [identity for identity in self.identities if identity.enabled]

    def manager(self) -> Optional[AgentIdentity]:
        return self._by_id.get("manager")

    def matching_names(self, raw: Any) -> Tuple[str, ...]:
        """Returns every normalized name for an agent, for skills filtering."""
        identity = self.resolve(raw)
        return identity.matching_names() if identity else ()


def _identity_from_entry(
    raw_id: str,
    entry: Any,
    agents_dir: Optional[Union[str, Path]],
) -> AgentIdentity:
    agent_id = normalize_agent_name(raw_id)
    entry_data: Mapping[str, Any] = entry if isinstance(entry, Mapping) else {}
    agent_type = normalize_agent_name(entry_data.get("type") or agent_id)

    manifest = _load_entry_manifest(entry_data, agent_type, agents_dir)
    # Manifest aliases describe the specialist template; they only belong to
    # the primary instance (id == type). Extra instances must declare aliases.
    manifest_aliases = _manifest_aliases(manifest) if agent_id == agent_type else []
    aliases = manifest_aliases + _entry_aliases(entry_data)
    name_raw = str(entry_data.get("name") or default_agent_name(agent_id))
    cleaned_aliases = tuple(dict.fromkeys(a.strip() for a in aliases if a.strip()))
    _validate_identity_keys(agent_id, name_raw, cleaned_aliases)

    return AgentIdentity(
        agent_id=agent_id,
        name=name_raw.strip(),
        agent_type=agent_type,
        aliases=cleaned_aliases,
        enabled=bool(entry_data.get("enabled", True)),
        description=str(entry_data.get("description") or (manifest.description if manifest else "")),
        routing_rules=tuple(
            entry_data.get("routing_rules") or (manifest.routing_rules if manifest else [])
        ),
        fallback=str(
            entry_data.get("fallback_capability") or (manifest.fallback_capability if manifest else "")
        ),
    )


def _load_entry_manifest(
    entry: Mapping[str, Any],
    agent_type: str,
    agents_dir: Optional[Union[str, Path]],
) -> Optional[AgentManifest]:
    explicit_path = entry.get("config_path") or entry.get("manifest_path")
    if explicit_path:
        raw = Path(str(explicit_path))
        candidates = [raw]
        if not raw.is_absolute():
            from src.config_paths import REPO_ROOT

            candidates.extend(
                [
                    Path.cwd() / raw,
                    REPO_ROOT / "backend" / raw,
                    REPO_ROOT / raw,
                ]
            )
        for candidate in candidates:
            if candidate.is_file():
                return load_manifest(candidate)
    if agents_dir:
        found = find_agent_config(Path(agents_dir) / agent_type, agent_type)
        if found:
            return load_manifest(found)
    return None


def _manifest_aliases(manifest: Optional[AgentManifest]) -> List[str]:
    return list(manifest.agent_aliases) if manifest else []


def _validate_identity_keys(agent_id: str, name: str, aliases: Iterable[str]) -> None:
    """Surfaces invalid names with the owning agent in the error message."""
    try:
        normalize_agent_name(name)
    except AgentNameError as exc:
        raise AgentNameError(f"agent {agent_id!r} name {name!r}: {exc}") from exc
    for alias in aliases:
        try:
            normalize_agent_name(alias)
        except AgentNameError as exc:
            raise AgentNameError(f"agent {agent_id!r} alias {alias!r}: {exc}") from exc


def _entry_aliases(entry: Mapping[str, Any]) -> List[str]:
    raw_aliases = entry.get("aliases") or []
    if isinstance(raw_aliases, str):
        raw_aliases = [raw_aliases]
    return [str(alias) for alias in raw_aliases]


def _validate_unique_keys(identities: Sequence[AgentIdentity]) -> None:
    claims: Dict[str, Tuple[str, str]] = {}
    for identity in identities:
        for kind, key in _claimed_keys(identity):
            owner = claims.get(key)
            if owner and owner[0] != identity.agent_id:
                raise AgentNameConflict(
                    f'agent identity key "{key}" is claimed by both '
                    f'"{owner[0]}" (as {owner[1]}) and "{identity.agent_id}" (as {kind})'
                )
            claims[key] = (identity.agent_id, kind)


def _claimed_keys(identity: AgentIdentity) -> Iterable[Tuple[str, str]]:
    yield "id", identity.agent_id
    yield "name", identity.name_key
    for alias in identity.aliases:
        if alias.strip():
            yield "alias", normalize_agent_name(alias)


def load_agent_registry(
    config_path: Union[str, Path] = "config/agents.json",
    agents_dir: Optional[Union[str, Path]] = "src/agents",
) -> AgentRegistry:
    """Loads the registry from disk, resolving ``config/`` against the runtime config dir."""
    from src.config_paths import resolve_config_path

    resolved = resolve_config_path(config_path)
    config: Dict[str, Any] = {}
    if resolved.is_file():
        config = json.loads(resolved.read_text(encoding="utf-8"))
    return AgentRegistry.from_config(config, agents_dir=agents_dir)
