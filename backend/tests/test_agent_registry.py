"""Tests for the canonical agent identity registry."""

import json
from pathlib import Path

import pytest

from src.agents.agent_registry import (
    AgentNameConflict,
    AgentNameError,
    AgentRegistry,
    default_agent_name,
    normalize_agent_name,
)


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("Scout", "scout"),
        ("  aAA   b ", "aaa b"),
        ("my_agent", "my_agent"),
        ("Browser-2", "browser-2"),
    ],
)
def test_normalize_agent_name_valid(raw, expected):
    assert normalize_agent_name(raw) == expected


@pytest.mark.parametrize(
    "raw",
    ["", "   ", "héllo", "bad!name", "auto", "all", "-leading", "x" * 65],
)
def test_normalize_agent_name_invalid(raw):
    with pytest.raises(AgentNameError):
        normalize_agent_name(raw)


def test_default_agent_name():
    assert default_agent_name("research") == "Research"
    assert default_agent_name("my_agent") == "My Agent"
    assert default_agent_name("github") == "Github"


def _write_manifest(root: Path) -> Path:
    agent_dir = root / "agents" / "research"
    agent_dir.mkdir(parents=True)
    manifest_path = agent_dir / "research_config.json"
    manifest_path.write_text(
        json.dumps(
            {
                "agent_identifier": "research",
                "agent_aliases": ["search"],
                "description": "Research worker.",
                "routing_rules": ["Assign for research."],
                "fallback_capability": "system",
            }
        ),
        encoding="utf-8",
    )
    return root / "agents"


def test_registry_resolves_names_aliases_and_types(tmp_path):
    agents_dir = _write_manifest(tmp_path)
    registry = AgentRegistry.from_config(
        {"research": {"enabled": True, "name": "Scout"}, "browser": {"enabled": True}},
        agents_dir=agents_dir,
    )

    for raw, expected_id in {
        "SCoUT": "research",
        "search": "research",
        "research": "research",
        "Browser": "browser",
        "manager": "manager",
    }.items():
        identity = registry.resolve(raw)
        assert identity is not None and identity.agent_id == expected_id

    # Display spelling is preserved while matching stays case-insensitive.
    assert registry.resolve("Scout").name == "Scout"


def test_registry_rejects_duplicate_names(tmp_path):
    agents_dir = _write_manifest(tmp_path)
    with pytest.raises(AgentNameConflict):
        AgentRegistry.from_config(
            {
                "research": {"enabled": True, "name": "Scout"},
                "browser": {"enabled": True, "name": "scout"},
            },
            agents_dir=agents_dir,
        )


def test_type_resolvable_only_when_unambiguous(tmp_path):
    agents_dir = _write_manifest(tmp_path)
    registry = AgentRegistry.from_config(
        {
            "scout": {"enabled": True, "type": "research", "name": "Scout"},
            "atlas": {"enabled": True, "type": "research", "name": "Atlas"},
        },
        agents_dir=agents_dir,
    )
    assert registry.resolve("research") is None
    assert registry.resolve("scout").agent_id == "scout"
    assert registry.resolve("ATLAS").agent_id == "atlas"


def test_manifest_aliases_belong_to_primary_instance_only(tmp_path):
    agents_dir = _write_manifest(tmp_path)
    registry = AgentRegistry.from_config(
        {
            "research": {"enabled": True},
            "atlas": {"enabled": True, "type": "research", "name": "Atlas"},
        },
        agents_dir=agents_dir,
    )
    assert registry.resolve("search").agent_id == "research"
    assert "search" not in registry.resolve("atlas").aliases


def test_disabled_agent_keeps_its_name(tmp_path):
    agents_dir = _write_manifest(tmp_path)
    registry = AgentRegistry.from_config(
        {"research": {"enabled": False, "name": "Scout"}},
        agents_dir=agents_dir,
    )
    identity = registry.resolve("Scout")
    assert identity is not None and identity.enabled is False
    assert all(i.agent_id != "research" for i in registry.active())


def test_matching_names_include_type_and_aliases(tmp_path):
    agents_dir = _write_manifest(tmp_path)
    registry = AgentRegistry.from_config(
        {"research": {"enabled": True, "name": "Scout"}},
        agents_dir=agents_dir,
    )
    matches = set(registry.matching_names("Scout"))
    assert {"research", "scout", "search"} <= matches


def test_create_agent_propagates_nickname_across_all_workers() -> None:
    from unittest.mock import MagicMock
    from src.agents.factory import create_agent

    nicknames = {
        "browser": "Tabby",
        "computer_use": "Clicky",
        "config": "Tweak",
        "curiosity": "Nosy",
        "github": "Hubby",
        "memory": "Brain",
        "productivity": "Busy",
        "research": "Sniff",
        "summarizer": "Shorty",
        "system": "Gremlin",
        "telegram_personal": "Chatty",
    }
    config = {
        agent_id: {"enabled": True, "name": nickname}
        for agent_id, nickname in nicknames.items()
    }
    mock_client = MagicMock()
    mock_client.model_name = "test-model"

    for agent_id, nickname in nicknames.items():
        worker = create_agent(agent_id, model_client=mock_client, config=config)
        assert worker is not None, f"failed to create {agent_id}"
        assert worker.agent_name == nickname
        expected_type = "summarizer" if agent_id == "summarizer" else agent_id
        actual_type = worker.agent_type.value if hasattr(worker.agent_type, "value") else worker.agent_type
        assert actual_type == expected_type


@pytest.mark.asyncio
async def test_workers_inject_nickname_into_prompt_and_context(monkeypatch: pytest.MonkeyPatch) -> None:
    from unittest.mock import AsyncMock, MagicMock
    from src.agents.contracts import AgentTurnResult
    from src.agents.factory import create_agent

    nicknames = {
        "browser": "Tabby",
        "computer_use": "Clicky",
        "config": "Tweak",
        "curiosity": "Nosy",
        "github": "Hubby",
        "memory": "Brain",
        "productivity": "Busy",
        "research": "Sniff",
        "summarizer": "Shorty",
        "system": "Gremlin",
        "telegram_personal": "Chatty",
    }
    config = {
        agent_id: {"enabled": True, "name": nickname}
        for agent_id, nickname in nicknames.items()
    }
    mock_client = MagicMock()
    mock_client.model_name = "test-model"
    captured = {}

    async def fake_run_worker_agent(*, ctx, **kwargs):
        captured[ctx.agent_name] = ctx
        return AgentTurnResult(status="success", final_response="ok")

    for mod in (
        "src.agents.browser.agent.run_worker_agent",
        "src.agents.computer_use.agent.run_worker_agent",
        "src.agents.config.agent.run_worker_agent",
        "src.agents.github.agent.run_worker_agent",
        "src.agents.memory.agent.run_worker_agent",
        "src.agents.productivity.agent.run_worker_agent",
        "src.agents.summarizer.agent.run_worker_agent",
        "src.agents.system.agent.run_worker_agent",
        "src.agents.telegram_personal.agent.run_worker_agent",
        "src.agents.Base.base.run_worker_agent",
    ):
        monkeypatch.setattr(mod, AsyncMock(side_effect=fake_run_worker_agent))

    for agent_id, nickname in nicknames.items():
        worker = create_agent(agent_id, model_client=mock_client, config=config)
        assert worker is not None
        await worker.execute_turn(session_id="sess-1", turn_id="turn-1", prompt="hello")
        assert nickname in captured
        assert f"- **Agent**: `{nickname}`" in captured[nickname].system_prompt


def test_sync_control_registry_picks_unique_name_on_collision(tmp_path) -> None:
    from src.agents.manifest import sync_control_registry

    agents_dir = tmp_path / "agents"
    (agents_dir / "research").mkdir(parents=True)
    (agents_dir / "research" / "research_config.json").write_text(
        json.dumps({"agent_identifier": "research", "agent_aliases": ["search"]}),
        encoding="utf-8",
    )
    (agents_dir / "extra").mkdir(parents=True)
    (agents_dir / "extra" / "extra_config.json").write_text(
        json.dumps({"agent_identifier": "extra", "display_name": "Extra Agent"}),
        encoding="utf-8",
    )

    cfg_path = tmp_path / "agents.json"
    cfg_path.write_text(
        json.dumps({"research": {"enabled": True, "name": "Scout", "aliases": ["extra"]}}),
        encoding="utf-8",
    )

    changed = sync_control_registry(cfg_path, agents_dir)
    assert changed is True
    registry = AgentRegistry.from_config(json.loads(cfg_path.read_text(encoding="utf-8")), agents_dir=agents_dir)
    extra = registry.get("extra_2")
    assert extra is not None
    assert extra.name == "Extra 2"
    assert extra.agent_type == "extra"
    assert sync_control_registry(cfg_path, agents_dir) is False
