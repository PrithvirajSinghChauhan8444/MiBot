"""Tool definitions for TelegramPersonalAgent backed by the telegram-mcp server.

Curated read-only + save_draft subset matching ``TELEGRAM_EXPOSED_TOOLS=read-only+save_draft``.
Every tool is namespaced ``telegram__*`` and routed through the Go MCP hub.
"""

import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from src.agents.contracts import ToolDefinition, ToolExecutionDomain
from src.config_paths import resolve_config_path

_ACCOUNT: Dict[str, Any] = {
    "type": "string",
    "description": "Account label from telegram__list_accounts; omit for the default account.",
}
_CHAT_ID: Dict[str, Any] = {
    "anyOf": [{"type": "integer"}, {"type": "string"}],
    "description": "Numeric chat ID or @username from telegram__list_chats / telegram__search_contacts.",
}
_TOPIC_ID: Dict[str, Any] = {
    "anyOf": [{"type": "integer"}, {"type": "string"}],
    "description": "Optional forum topic ID (1 is General); from message output.",
}
_MESSAGE_ID: Dict[str, Any] = {
    "type": "integer",
    "description": "Telegram message ID within the chat.",
}

_READ_USAGE_PREFIX = "Read-only Telegram tool."


def _tool(
    name: str,
    description: str,
    properties: Optional[Dict[str, Any]] = None,
    required: Optional[List[str]] = None,
    *,
    risk: str = "LOW",
    tip: str = "",
) -> ToolDefinition:
    parameters: Dict[str, Any] = {"type": "object", "properties": properties or {}}
    if required:
        parameters["required"] = required
    return ToolDefinition(
        name=f"telegram__{name}",
        category="telegram",
        description=description,
        risk=risk,
        execution_domain=ToolExecutionDomain.MCP_BRIDGE,
        required_capability="mcp:telegram",
        prompt_usage_tip=tip or _READ_USAGE_PREFIX,
        parameters=parameters,
    )


TELEGRAM_TOOLS: List[ToolDefinition] = [
    _tool(
        "list_accounts",
        "Lists configured Telegram accounts with profile info so you know which account labels are available.",
    ),
    _tool(
        "get_me",
        "Gets the signed-in Telegram account's own user profile.",
        {"account": _ACCOUNT},
    ),
    _tool(
        "list_chats",
        "Lists available Telegram chats with metadata, including unread-only, unmuted-only, archived, and chat-type filters.",
        {
            "chat_type": {
                "type": "string",
                "enum": ["user", "group", "channel"],
                "description": "Optional chat type filter (user, group, or channel).",
            },
            "limit": {"type": "integer", "description": "Maximum chats to retrieve.", "default": 20},
            "unread_only": {"type": "boolean", "description": "Only chats with unread messages.", "default": False},
            "unmuted_only": {"type": "boolean", "description": "Only unmuted chats.", "default": False},
            "archived": {"type": "boolean", "description": "Filter archived (true) or non-archived (false) chats."},
            "with_about": {"type": "boolean", "description": "Include chat descriptions.", "default": False},
            "include_last_message": {
                "type": "boolean",
                "description": "Include the latest message snapshot per chat.",
            },
            "account": _ACCOUNT,
        },
        tip="Use with unread_only=true and include_last_message=true as the first step for unread-chat triage.",
    ),
    _tool(
        "get_chat",
        "Gets detailed information about one Telegram chat, group, or channel.",
        {"chat_id": _CHAT_ID, "account": _ACCOUNT},
        ["chat_id"],
    ),
    _tool(
        "get_full_chat",
        "Gets full info for a channel or group including its description/about text.",
        {"chat_id": _CHAT_ID, "account": _ACCOUNT},
        ["chat_id"],
    ),
    _tool(
        "get_history",
        "Gets recent/full message history of a chat up to a limit, optionally scoped to a forum topic or since a timestamp/date.",
        {
            "chat_id": _CHAT_ID,
            "limit": {"type": "integer", "description": "Maximum messages to return.", "default": 100},
            "topic_id": _TOPIC_ID,
            "since": {"type": "string", "description": "Optional lower bound timestamp/date accepted by Telegram."},
            "account": _ACCOUNT,
        },
        ["chat_id"],
        tip="Use for reading a chat's recent messages; prefer list_messages when you need date filters.",
    ),
    _tool(
        "get_messages",
        "Gets paginated messages from a chat, or exact messages by message ID list.",
        {
            "chat_id": _CHAT_ID,
            "page": {"type": "integer", "description": "Page number (default 1).", "default": 1},
            "page_size": {"type": "integer", "description": "Messages per page.", "default": 20},
            "topic_id": _TOPIC_ID,
            "message_ids": {
                "type": "array",
                "items": {"type": "integer"},
                "description": "Optional exact message IDs to fetch instead of a page.",
            },
            "account": _ACCOUNT,
        },
        ["chat_id"],
    ),
    _tool(
        "list_messages",
        "Lists messages in a chat with optional text search, date range, and forum-topic filters.",
        {
            "chat_id": _CHAT_ID,
            "limit": {"type": "integer", "description": "Maximum messages to return.", "default": 20},
            "search_query": {"type": "string", "description": "Optional text filter within the chat."},
            "from_date": {"type": "string", "description": "Optional start date/timestamp (ISO format)."},
            "to_date": {"type": "string", "description": "Optional end date/timestamp (ISO format)."},
            "topic_id": _TOPIC_ID,
            "account": _ACCOUNT,
        },
        ["chat_id"],
    ),
    _tool(
        "search_messages",
        "Searches messages inside one chat by text query.",
        {
            "chat_id": _CHAT_ID,
            "query": {"type": "string", "description": "Search text."},
            "limit": {"type": "integer", "description": "Maximum results.", "default": 20},
            "topic_id": _TOPIC_ID,
            "account": _ACCOUNT,
        },
        ["chat_id", "query"],
    ),
    _tool(
        "search_global",
        "Searches messages across all chats of the account by text content, with cursor pagination.",
        {
            "query": {"type": "string", "description": "Search text."},
            "page": {"type": "integer", "description": "Page number (keep 1 when using cursor).", "default": 1},
            "page_size": {"type": "integer", "description": "Results per page (default 20).", "default": 20},
            "cursor": {"type": "string", "description": "next_cursor from a previous search_global response."},
            "account": _ACCOUNT,
        },
        ["query"],
        tip="Use when the user does not know which chat contains a message.",
    ),
    _tool(
        "get_message_context",
        "Retrieves messages surrounding a specific message in a chat.",
        {
            "chat_id": _CHAT_ID,
            "message_id": _MESSAGE_ID,
            "context_size": {"type": "integer", "description": "Messages before/after to include.", "default": 3},
            "account": _ACCOUNT,
        },
        ["chat_id", "message_id"],
    ),
    _tool(
        "get_message_link",
        "Exports a t.me message link for a message in a channel or supergroup.",
        {
            "chat_id": _CHAT_ID,
            "message_id": _MESSAGE_ID,
            "thread": {"type": "boolean", "description": "Link inside the discussion thread.", "default": False},
            "account": _ACCOUNT,
        },
        ["chat_id", "message_id"],
    ),
    _tool(
        "get_pinned_messages",
        "Gets all pinned messages in a chat.",
        {"chat_id": _CHAT_ID, "account": _ACCOUNT},
        ["chat_id"],
    ),
    _tool(
        "get_last_interaction",
        "Gets the most recent message exchanged with a contact.",
        {
            "contact_id": {
                "anyOf": [{"type": "integer"}, {"type": "string"}],
                "description": "Contact ID, username, or alias.",
            },
            "account": _ACCOUNT,
        },
        ["contact_id"],
    ),
    _tool(
        "get_drafts",
        "Gets saved draft messages across all chats.",
        {"account": _ACCOUNT},
    ),
    _tool(
        "search_contacts",
        "Searches Telegram contacts by name, username, or phone number and returns saved favorite aliases.",
        {"query": {"type": "string", "description": "Contact name, username, phone number, or alias."}, "account": _ACCOUNT},
        ["query"],
        tip="Use to resolve a person's name into a chat/contact ID before reading or drafting to them.",
    ),
    _tool(
        "list_folders",
        "Lists dialog folders (filters) with their IDs, names, and emoji.",
        {"account": _ACCOUNT},
        tip="Use to discover folder IDs so the user can scope TELEGRAM_ALLOWED_FOLDERS if access is restricted.",
    ),
    _tool(
        "transcribe_voice",
        "Transcribes a Telegram voice message or video note to text.",
        {
            "chat_id": _CHAT_ID,
            "message_id": _MESSAGE_ID,
            "engine": {
                "type": "string",
                "description": "Transcription engine override: 'groq' (cloud) or 'telegram' (Telegram Premium native). Omit for server default.",
            },
            "account": _ACCOUNT,
        },
        ["chat_id", "message_id"],
        tip="Use for voice notes in a chat after locating the message ID.",
    ),
    _tool(
        "save_draft",
        "Saves a draft message into a Telegram chat's input field without sending it, so the user can review and send manually.",
        {
            "chat_id": _CHAT_ID,
            "message": {"type": "string", "description": "Draft message text."},
            "reply_to_msg_id": {"type": "integer", "description": "Optional message ID to reply to."},
            "no_webpage": {"type": "boolean", "description": "Disable link preview.", "default": False},
            "parse_mode": {"type": "string", "description": "Optional Telegram parse mode (e.g. html, markdown)."},
            "topic_id": _TOPIC_ID,
            "account": _ACCOUNT,
        },
        ["chat_id", "message"],
        risk="MEDIUM",
        tip="Draft-first action: use this instead of sending; never claim a message was sent.",
    ),
]

_TELEGRAM_SEND_TOOLS: List[ToolDefinition] = [
    _tool(
        "send_message",
        "Sends a message to a Telegram chat. Only available when the user enables Telegram sending permissions.",
        {
            "chat_id": _CHAT_ID,
            "message": {"type": "string", "description": "Message text to send."},
            "reply_to": {"type": "integer", "description": "Optional message ID to reply to."},
            "parse_mode": {"type": "string", "description": "Optional Telegram parse mode (e.g. html, markdown)."},
            "silent": {"type": "boolean", "description": "Send without notification.", "default": False},
            "account": _ACCOUNT,
        },
        ["chat_id", "message"],
        risk="HIGH",
        tip="Sending action: only use when the user explicitly asks to send this message.",
    ),
    _tool(
        "reply_to_message",
        "Replies to a specific Telegram message. Only available when the user enables Telegram sending permissions.",
        {
            "chat_id": _CHAT_ID,
            "message_id": _MESSAGE_ID,
            "text": {"type": "string", "description": "Reply text."},
            "parse_mode": {"type": "string", "description": "Optional Telegram parse mode (e.g. html, markdown)."},
            "silent": {"type": "boolean", "description": "Send without notification.", "default": False},
            "account": _ACCOUNT,
        },
        ["chat_id", "message_id", "text"],
        risk="HIGH",
        tip="Sending action: only use when the user explicitly asks to reply to this message.",
    ),
]

_TELEGRAM_MARK_READ_TOOLS: List[ToolDefinition] = [
    _tool(
        "mark_as_read",
        "Marks all messages in a Telegram chat as read. Only available when the user enables mark-read permissions.",
        {"chat_id": _CHAT_ID, "account": _ACCOUNT},
        ["chat_id"],
        risk="MEDIUM",
        tip="Mark-read action: only use when the user explicitly asks to mark this chat read.",
    ),
    _tool(
        "mark_messages_read",
        "Marks specific processed messages in a Telegram chat as read. Only available when the user enables mark-read permissions.",
        {
            "chat_id": {"type": "integer", "description": "Numeric Telegram chat ID."},
            "message_ids": {
                "type": "array",
                "items": {"type": "integer"},
                "description": "Message IDs to mark as read.",
            },
            "dry_run": {"type": "boolean", "description": "Preview without changing read state.", "default": False},
            "account": _ACCOUNT,
        },
        ["chat_id", "message_ids"],
        risk="MEDIUM",
        tip="Mark-read action: only use when the user explicitly asks to mark these messages read.",
    ),
]

TELEGRAM_WRITE_TOOLS: List[ToolDefinition] = _TELEGRAM_SEND_TOOLS + _TELEGRAM_MARK_READ_TOOLS


def _exposed_tools_value() -> str:
    try:
        config_path = resolve_config_path("config/mcp_servers.json")
        if config_path.is_file():
            data = json.loads(Path(config_path).read_text(encoding="utf-8"))
            servers = data.get("mcpServers") if isinstance(data, dict) else None
            entry = servers.get("telegram") if isinstance(servers, dict) else None
            env = entry.get("env") if isinstance(entry, dict) else None
            value = env.get("TELEGRAM_EXPOSED_TOOLS") if isinstance(env, dict) else None
            if isinstance(value, str) and value.strip():
                return value.strip().lower()
    except (OSError, json.JSONDecodeError, AttributeError, TypeError):
        pass
    return os.getenv("TELEGRAM_EXPOSED_TOOLS", "read-only+save_draft").strip().lower()


def _parse_exposed_tools(raw: str) -> Tuple[str, Set[str]]:
    base = raw.strip().lower() or "read-only+save_draft"
    allowlist = ""
    if "+" in base:
        base, allowlist = base.split("+", 1)
    tokens = {token.strip() for token in allowlist.split(",") if token.strip()}
    return base, tokens


def get_telegram_tools() -> List[ToolDefinition]:
    """Returns Telegram tools allowed by the current TELEGRAM_EXPOSED_TOOLS config."""
    base, allowed = _parse_exposed_tools(_exposed_tools_value())
    all_tools = TELEGRAM_TOOLS + TELEGRAM_WRITE_TOOLS
    if base == "all":
        return list(all_tools)
    if base == "none":
        return [tool for tool in all_tools if tool.name.removeprefix("telegram__") in allowed]
    tools = [
        tool
        for tool in TELEGRAM_TOOLS
        if tool.name != "telegram__save_draft" or "save_draft" in allowed
    ]
    if allowed & {"send_message", "reply_to_message"}:
        tools.extend(_TELEGRAM_SEND_TOOLS)
    if allowed & {"mark_as_read", "mark_messages_read"}:
        tools.extend(_TELEGRAM_MARK_READ_TOOLS)
    return tools
