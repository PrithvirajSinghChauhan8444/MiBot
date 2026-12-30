"""Factory functions to instantiate and wire Layer 6 Specialist Worker Agents."""

from __future__ import annotations

import importlib
import inspect
import json
import os
import sys
from pathlib import Path
from typing import Any, Dict, Optional, Union

from src.agents.browser.agent import BrowserAgent
from src.agents.computer_use.agent import ComputerUseAgent
from src.agents.config.agent import ConfigAgent
from src.agents.agent_registry import AgentIdentity, AgentRegistry, default_agent_name, normalize_agent_name
from src.agents.contracts import AgentType
from src.agents.curiosity.agent import CuriosityAgent
from src.agents.github.agent import GithubAgent
from src.agents.manifest import find_agent_config, load_manifest, sync_control_registry
from src.agents.memory.agent import MemoryAgent
from src.agents.productivity.agent import ProductivityAgent
from src.agents.research.agent import ResearchAgent
from src.agents.summarizer.agent import SummarizerAgent
from src.agents.system.agent import SystemAgent
from src.agents.telegram_personal.agent import TelegramPersonalAgent
from src.agents.engine.tool_dispatcher import ToolDispatcher
from src.models.base import BaseLLMClient
from src.models.factory import ModelFactory
from src.models.provider_governance import ProviderGovernance
from src.models.runtime_config import load_models_settings

_STATIC_AGENT_CLASSES: Dict[str, type] = {
    "system": SystemAgent,
    "browser": BrowserAgent,
    "research": ResearchAgent,
    "productivity": ProductivityAgent,
    "memory": MemoryAgent,
    "curiosity": CuriosityAgent,
    "config": ConfigAgent,
    "github": GithubAgent,
    "computer_use": ComputerUseAgent,
    "telegram_personal": TelegramPersonalAgent,
    "summarizer": SummarizerAgent,
}


from src.config_paths import (
    default_external_workspace_dir as _default_external_workspace_dir,
    resolve_config_path,
)


def load_agents_config(config_path: str = "config/agents.json") -> Dict[str, Any]:
    """Loads configuration for agents from JSON."""
    resolved = resolve_config_path(config_path)
    if not resolved.is_file():
        return {}
    try:
        content = resolved.read_text(encoding="utf-8").strip()
        if not content:
            return {}
        return json.loads(content)
    except (json.JSONDecodeError, OSError):
        return {}


def default_external_workspace_dir() -> str:
    """Returns the external workspace path from env or ~/.config/ai_assistant."""
    return str(_default_external_workspace_dir())


def load_system_config(config_path: str = "config/system.json") -> Dict[str, Any]:
    """Loads system configuration (workspace paths, limits, etc.) from JSON."""
    resolved = resolve_config_path(config_path)
    if not resolved.is_file():
        ws = default_external_workspace_dir()
        return {
            "workspace_dir": ws,
            "artifacts_dir": os.path.join(ws, "artifacts"),
            "database_path": os.path.join(ws, "data", "sessions.db"),
            "notes_dir": os.path.join(ws, "obsidian_vault"),
            "allowed_access_roots": [ws],
        }
    try:
        return json.loads(resolved.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {}


def _resolve_agent_name(agent_type: Union[AgentType, str]) -> str:
    """Normalizes an AgentType enum or string to a lowercase canonical name."""
    if hasattr(agent_type, "value"):
        return str(agent_type.value).lower().strip()
    return str(agent_type).lower().strip()


def _worker_thinking_defaults() -> Dict[str, Any]:
    """Reads optional worker-role thinking defaults from system.json models.thinking.worker."""
    try:
        models_cfg = load_models_settings()
    except Exception:
        return {}
    thinking = models_cfg.get("thinking") if isinstance(models_cfg, dict) else None
    worker = thinking.get("worker") if isinstance(thinking, dict) else None
    if not isinstance(worker, dict):
        return {}
    defaults: Dict[str, Any] = {}
    for source_key, target_key in (
        ("enabled", "thinking_enabled"),
        ("budget", "thinking_budget"),
        ("level", "thinking_level"),
        ("include_thoughts", "include_thoughts"),
    ):
        if worker.get(source_key) is not None:
            defaults[target_key] = worker[source_key]
    return defaults


def _extract_thinking_kwargs(agent_cfg: Dict[str, Any], override_dict: Dict[str, Any]) -> Dict[str, Any]:
    """Collects explicit per-agent thinking overrides over the worker-role defaults."""
    keys = ("thinking", "thinking_budget", "thinking_level", "thinking_enabled", "include_thoughts")
    explicit: Dict[str, Any] = {}
    for source in (override_dict, agent_cfg):
        found = {key: source[key] for key in keys if key in source}
        if found:
            explicit = found
            break
    if "thinking" in explicit:
        return explicit
    merged = _worker_thinking_defaults()
    merged.update(explicit)
    return merged


def _resolve_model_client(
    identity: AgentIdentity,
    config: Optional[Dict[str, Any]] = None,
    manifest_path: Optional[str] = None,
    governance: Optional[ProviderGovernance] = None,
) -> BaseLLMClient:
    """Resolves and constructs the LLM client from manifest or config overrides."""
    manifest_file: Optional[Path] = None
    if manifest_path:
        cand = Path(manifest_path)
        if cand.is_file():
            manifest_file = cand

    if not manifest_file:
        manifest_file = find_agent_config(f"src/agents/{identity.agent_type}", identity.agent_type)

    manifest = load_manifest(manifest_file) if manifest_file else None

    default_model = manifest.model.default if manifest else "google:gemini-3.5-flash-lite"
    default_temp = manifest.model.temperature if manifest else 0.0

    agent_cfg = (config or {}).get(identity.agent_id, {})
    raw_override = agent_cfg.get("model_override")
    override_dict = raw_override if isinstance(raw_override, dict) else {}
    override_model = raw_override if isinstance(raw_override, str) else override_dict.get("model")

    model_name = override_model or agent_cfg.get("model") or default_model
    temp_val = override_dict.get("temperature") or agent_cfg.get("temperature")
    temperature = float(temp_val) if temp_val is not None else default_temp
    thinking_kwargs = _extract_thinking_kwargs(agent_cfg, override_dict)

    if governance is not None:
        return ModelFactory.get_client(
            model_id=model_name,
            temperature=temperature,
            governance=governance,
            **thinking_kwargs,
        )
    return ModelFactory.get_client(model_id=model_name, temperature=temperature, **thinking_kwargs)


def _load_agent_class(agent_name: str) -> Optional[type]:
    """Dynamically loads the agent class from src.agents.<name>.agent."""
    module_name = f"src.agents.{agent_name}.agent"
    try:
        module = importlib.import_module(module_name)

        expected_class_name = "".join(part.capitalize() for part in agent_name.split("_")) + "Agent"
        if hasattr(module, expected_class_name):
            return getattr(module, expected_class_name)

        for _, obj in inspect.getmembers(module, inspect.isclass):
            if hasattr(obj, "execute_turn") and obj.__module__ == module_name:
                return obj
    except ModuleNotFoundError as err:
        # Re-raise if the error is caused by a missing dependency INSIDE agent.py
        if err.name != module_name and not module_name.startswith(f"{err.name}."):
            raise
    except AttributeError:
        pass

    return _STATIC_AGENT_CLASSES.get(agent_name)


def _resolve_identity(
    agent_type: Union[AgentType, str],
    config: Optional[Dict[str, Any]],
) -> AgentIdentity:
    """Resolves a configured id/name/alias, or synthesizes a template identity."""
    registry = AgentRegistry.from_config(config or {})
    identity = registry.resolve(agent_type)
    if identity is not None:
        return identity
    key = normalize_agent_name(_resolve_agent_name(agent_type))
    return AgentIdentity(agent_id=key, name=default_agent_name(key), agent_type=key)


def create_agent(
    agent_type: Union[AgentType, str],
    model_client: Optional[BaseLLMClient] = None,
    config: Optional[Dict[str, Any]] = None,
    tool_dispatcher: Optional[ToolDispatcher] = None,
    governance: Optional[ProviderGovernance] = None,
) -> Any:
    """Instantiates a specialist worker agent dynamically with configured LLM client and optional tool dispatcher."""
    identity = _resolve_identity(agent_type, config)
    if not identity.enabled:
        raise ValueError(
            f"Cannot instantiate worker '{identity.name}': agent is disabled in config/agents.json."
        )

    agent_cfg = (config or {}).get(identity.agent_id, {})
    if not model_client:
        manifest_path = (
            agent_cfg.get("config_path") or agent_cfg.get("manifest_path")
            if isinstance(agent_cfg, dict)
            else None
        )
        model_client = _resolve_model_client(identity, config, manifest_path, governance=governance)

    agent_cls = _load_agent_class(identity.agent_type)
    if not agent_cls:
        raise ValueError(
            f"Unknown or unresolvable worker agent type: {identity.agent_type} (agent '{identity.name}')"
        )

    sig = inspect.signature(agent_cls)
    accepts_kwargs = any(p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values())
    kwargs: Dict[str, Any] = {"model_client": model_client}
    if tool_dispatcher is not None and "tool_dispatcher" in sig.parameters:
        kwargs["tool_dispatcher"] = tool_dispatcher
    # BaseAgent subclasses fix their own specialist type and forward **kwargs;
    # passing agent_type there would collide with their explicit argument.
    if "agent_type" in sig.parameters:
        kwargs["agent_type"] = identity.agent_type
    if "agent_name" in sig.parameters or accepts_kwargs:
        kwargs["agent_name"] = identity.name
    raw_max_iter = agent_cfg.get("max_iterations") if isinstance(agent_cfg, dict) else None
    if isinstance(raw_max_iter, int) and raw_max_iter > 0 and ("max_iterations" in sig.parameters or accepts_kwargs):
        kwargs["max_iterations"] = raw_max_iter

    raw_search_provider = agent_cfg.get("search_provider") if isinstance(agent_cfg, dict) else None
    if raw_search_provider and "search_provider" in sig.parameters:
        kwargs["search_provider"] = raw_search_provider

    return agent_cls(**kwargs)


def create_all_agents(
    model_client: Optional[BaseLLMClient] = None,
    config_path: str = "config/agents.json",
    tool_dispatcher: Optional[ToolDispatcher] = None,
    governance: Optional[ProviderGovernance] = None,
) -> Dict[Any, Any]:
    """Instantiates all active Layer 6 specialist worker agents with optional shared tool dispatcher."""
    agents_dir = Path("src/agents")
    sync_control_registry(config_path, agents_dir)
    config = load_agents_config(config_path)
    registry = AgentRegistry.from_config(config, agents_dir=agents_dir)

    instantiated: Dict[Any, Any] = {}

    for identity in registry.active():
        if identity.agent_id == "manager" or identity.agent_type == "manager":
            continue
        try:
            create_kwargs: Dict[str, Any] = {}
            if tool_dispatcher is not None:
                create_kwargs["tool_dispatcher"] = tool_dispatcher
            if governance is not None:
                create_kwargs["governance"] = governance
            worker = create_agent(identity.agent_id, model_client, config, **create_kwargs)
            instantiated[identity.agent_id] = worker
            try:
                instantiated.setdefault(AgentType(identity.agent_type), worker)
            except ValueError:
                pass
        except Exception as exc:
            sys.stderr.write(f"[factory] Warning: failed to initialize worker '{identity.name}': {exc}\n")

    return instantiated
