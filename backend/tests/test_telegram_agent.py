"""Tests for TelegramPersonalAgent registration, manifest, tools, and MCP wiring."""

import json
from pathlib import Path
from unittest.mock import MagicMock

from src.agents.contracts import AgentType, ToolExecutionDomain
from src.agents.engine.dispatcher.router import DomainRouter
from src.agents.factory import _STATIC_AGENT_CLASSES
from src.agents.manifest import load_manifest
from src.agents.telegram_personal import TelegramPersonalAgent
from src.agents.telegram_personal.tools import TELEGRAM_TOOLS, get_telegram_tools

BACKEND_ROOT = Path(__file__).resolve().parent.parent
CONFIG_ROOT = BACKEND_ROOT.parent / "config"

EXPECTED_TOOL_NAMES = {
    "telegram__list_accounts",
    "telegram__get_me",
    "telegram__list_chats",
    "telegram__get_chat",
    "telegram__get_full_chat",
    "telegram__get_history",
    "telegram__get_messages",
    "telegram__list_messages",
    "telegram__search_messages",
    "telegram__search_global",
    "telegram__get_message_context",
    "telegram__get_message_link",
    "telegram__get_pinned_messages",
    "telegram__get_last_interaction",
    "telegram__get_drafts",
    "telegram__search_contacts",
    "telegram__list_folders",
    "telegram__transcribe_voice",
    "telegram__save_draft",
}

DRAFT_TOOL_NAMES = {"telegram__save_draft"}
READ_TOOL_NAMES = EXPECTED_TOOL_NAMES - DRAFT_TOOL_NAMES
SEND_TOOL_NAMES = {"telegram__send_message", "telegram__reply_to_message"}
MARK_READ_TOOL_NAMES = {"telegram__mark_as_read", "telegram__mark_messages_read"}
ALL_TOOL_NAMES = EXPECTED_TOOL_NAMES | SEND_TOOL_NAMES | MARK_READ_TOOL_NAMES


def test_telegram_agent_registered_in_contracts_and_factory():
    assert AgentType.TELEGRAM_PERSONAL == "telegram_personal"
    assert _STATIC_AGENT_CLASSES.get("telegram_personal") is TelegramPersonalAgent


def test_telegram_tools_and_manifest_match():
    tool_names = {tool.name for tool in TELEGRAM_TOOLS}
    assert tool_names == EXPECTED_TOOL_NAMES
    for tool in TELEGRAM_TOOLS:
        assert tool.execution_domain == ToolExecutionDomain.MCP_BRIDGE
        assert tool.required_capability == "mcp:telegram"
        expected_risk = "MEDIUM" if tool.name in DRAFT_TOOL_NAMES else "LOW"
        assert tool.risk == expected_risk
        assert tool.parameters.get("type") == "object"

    manifest = load_manifest(BACKEND_ROOT / "src/agents/telegram_personal/telegram_personal_config.json")
    assert manifest.agent_identifier == "telegram_personal"
    assert {tool.name for tool in manifest.tools} == ALL_TOOL_NAMES
    for tool in manifest.tools:
        assert tool.execution_domain == "mcp_bridge"
        assert tool.required_capability == "mcp:telegram"
        expected_manifest_risk = (
            "HIGH" if tool.name in SEND_TOOL_NAMES
            else "MEDIUM" if tool.name in (DRAFT_TOOL_NAMES | MARK_READ_TOOL_NAMES)
            else "LOW"
        )
        assert tool.risk == expected_manifest_risk


def test_domain_router_routes_telegram_tools_through_mcp_bridge():
    router = DomainRouter()
    for name in EXPECTED_TOOL_NAMES:
        assert router.determine_domain(name, has_pipe_emitter=True) == ToolExecutionDomain.GO_NATIVE
        assert router.determine_domain(name, has_mcp_client=True) == ToolExecutionDomain.MCP_BRIDGE
        assert (
            router.determine_domain(name, has_mcp_client=True, has_pipe_emitter=True)
            == ToolExecutionDomain.MCP_BRIDGE
        )


def test_telegram_agent_instantiation_and_agents_json():
    mock_client = MagicMock()
    agent = TelegramPersonalAgent(model_client=mock_client)
    assert agent.agent_type == AgentType.TELEGRAM_PERSONAL
    assert EXPECTED_TOOL_NAMES <= {t.name for t in agent.tools} <= ALL_TOOL_NAMES
    assert "TelegramPersonalAgent" in agent.system_prompt
    assert "telegram__save_draft" in agent.system_prompt

    agents_cfg = json.loads((CONFIG_ROOT / "agents.json").read_text(encoding="utf-8"))
    assert "telegram_personal" in agents_cfg
    assert agents_cfg["telegram_personal"]["enabled"] is True
    assert agents_cfg["telegram_personal"]["config_path"] == "src/agents/telegram_personal/telegram_personal_config.json"
    assert agents_cfg["telegram_personal"]["name"] == "Chatty"


def test_telegram_tools_follow_exposed_permissions(monkeypatch):
    import src.agents.telegram_personal.tools as telegram_tools

    monkeypatch.setattr(telegram_tools, "_exposed_tools_value", lambda: "read-only+save_draft")
    assert {t.name for t in get_telegram_tools()} == EXPECTED_TOOL_NAMES

    monkeypatch.setattr(
        telegram_tools,
        "_exposed_tools_value",
        lambda: "read-only+save_draft,send_message,reply_to_message,mark_as_read,mark_messages_read",
    )
    assert {t.name for t in get_telegram_tools()} == ALL_TOOL_NAMES

    monkeypatch.setattr(telegram_tools, "_exposed_tools_value", lambda: "all")
    assert {t.name for t in get_telegram_tools()} == ALL_TOOL_NAMES


def test_telegram_mcp_server_config_is_read_only_draft_safe():
    for filename in ("mcp_servers.json", "mcp_servers.json.example"):
        cfg = json.loads((CONFIG_ROOT / filename).read_text(encoding="utf-8"))
        server = cfg["mcpServers"]["telegram"]
        assert server["command"] == "uv"
        assert server["args"] == ["--directory", "${TELEGRAM_MCP_DIR}", "run", "telegram-mcp"]
        assert server["env"]["TELEGRAM_EXPOSED_TOOLS"].startswith("read-only+save_draft")
        assert server["env"]["TELEGRAM_API_ID"] == "${TELEGRAM_API_ID}"
        assert server["env"]["TELEGRAM_API_HASH"] == "${TELEGRAM_API_HASH}"
        assert server["env"]["TELEGRAM_SESSION_STRING"] == "${TELEGRAM_SESSION_STRING}"
        assert isinstance(server.get("enabled"), bool)


def test_telegram_tool_toggles_and_safety_policies():
    toggles = json.loads((CONFIG_ROOT / "tools.json").read_text(encoding="utf-8"))
    for name in ALL_TOOL_NAMES:
        assert toggles.get(name) is True, f"{name} must be enabled in config/tools.json"

    policy_cfg = json.loads((CONFIG_ROOT / "safety_policies.json").read_text(encoding="utf-8"))
    policies = {entry["name"]: entry for entry in policy_cfg["tools"]}
    assert policies["telegram_personal"]["required_capability"] == "telegram_personal"
    for name in READ_TOOL_NAMES:
        assert policies[name]["required_capability"] == "mcp:telegram"
        assert policies[name]["risk"] == "LOW"
        assert policies[name]["requires_interactive"] is False
    for name in DRAFT_TOOL_NAMES | MARK_READ_TOOL_NAMES:
        assert policies[name]["required_capability"] == "mcp:telegram"
        assert policies[name]["risk"] == "MEDIUM"
        assert policies[name]["requires_interactive"] is True
    for name in SEND_TOOL_NAMES:
        assert policies[name]["required_capability"] == "mcp:telegram"
        assert policies[name]["risk"] == "HIGH"
        assert policies[name]["requires_interactive"] is True
