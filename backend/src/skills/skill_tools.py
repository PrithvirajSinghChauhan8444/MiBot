"""Local Python tools for progressive-disclosure skill discovery and loading."""

from __future__ import annotations

import json
from typing import Any, Dict, List

from src.agents.contracts import ToolDefinition, ToolExecutionDomain
from src.skills.skill_loader import get_skill_loader


def handle_skill_list(query: str = "", worker: str = "") -> str:
    """Lists available skills matching optional keyword query or worker filter."""
    loader = get_skill_loader()
    matches = loader.list_skills(agent_name=_resolve_worker_names(worker), query=query)
    if not matches:
        return json.dumps({"skills": [], "message": "No matching skills found."})

    items: List[Dict[str, Any]] = [
        {
            "name": m.name,
            "description": m.description,
            "source": m.source,
            "tags": m.tags,
            "workers": m.workers,
        }
        for m in matches
    ]
    return json.dumps({"skills": items, "count": len(items)}, ensure_ascii=False)


def handle_skill_load(name: str) -> str:
    """Loads full SKILL.md instructions, base directory, and tool-mapping shim."""
    if not name or not str(name).strip():
        return "Error: 'name' parameter is required."
    loader = get_skill_loader()
    clean_name = str(name).strip().lower()
    if not loader.get_metadata(clean_name):
        available = [m.name for m in loader.list_skills()]
        return (
            f"Error: Skill '{clean_name}' not found. "
            f"Available skills: {', '.join(available) if available else 'none'}."
        )
    return loader.format_skill_for_prompt(clean_name)


SKILL_TOOLS: List[ToolDefinition] = [
    ToolDefinition(
        name="skill_list",
        description=(
            "List or search available SKILL.md agent skills (custom local skills and "
            "external Claude Code / cross-platform skills)."
        ),
        parameters={
            "type": "object",
            "properties": {
                "query": {
                    "type": "string",
                    "description": "Optional keyword to filter skills by name, description, or tags.",
                },
                "worker": {
                    "type": "string",
                    "description": "Optional worker name filter (e.g. 'system', 'research', 'browser').",
                },
            },
            "required": [],
        },
        category="skills",
        risk="LOW",
        execution_domain=ToolExecutionDomain.PYTHON_LOCAL,
    ),
    ToolDefinition(
        name="skill_load",
        description=(
            "Load the full SKILL.md instructions, skill directory path, scripts/references list, "
            "and cross-platform tool mapping for a specific skill."
        ),
        parameters={
            "type": "object",
            "properties": {
                "name": {
                    "type": "string",
                    "description": "Exact skill name from the Available Skills index or skill_list.",
                },
            },
            "required": ["name"],
        },
        category="skills",
        risk="LOW",
        execution_domain=ToolExecutionDomain.PYTHON_LOCAL,
    ),
]

SKILL_LOCAL_HANDLERS: Dict[str, Any] = {
    "skill_list": handle_skill_list,
    "skill_load": handle_skill_load,
}


def _resolve_worker_names(worker: str) -> Any:
    """Expands a worker id/name/alias into every matching key, when resolvable."""
    if not worker:
        return None
    try:
        from src.agents.agent_registry import AgentNameError, AgentRegistry
        from src.agents.factory import load_agents_config

        identity = AgentRegistry.from_config(load_agents_config()).resolve(worker)
    except AgentNameError:
        identity = None
    return identity.matching_names() if identity else worker
