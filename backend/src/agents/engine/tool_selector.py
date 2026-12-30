"""Task-aware worker tool shortlisting to keep ReAct prompts lean.

High-fanout workers expose dozens of tool schemas that are irrelevant to most
turns. Sending every schema on every ReAct step inflates prompt tokens and
latency. This module keeps a safe core plus keyword-matched optional tool
groups, and falls back to all tools when no policy applies or nothing matches.
"""

from __future__ import annotations

import re
from typing import Dict, FrozenSet, List, Sequence, Set, Tuple

from src.agents.contracts import ToolDefinition

_ALWAYS_KEEP: FrozenSet[str] = frozenset({"ask_manager", "skill_list", "skill_load"})

_SYSTEM_CORE: FrozenSet[str] = frozenset(
    {
        "memory_read",
        "consult_memory",
        "sys_exec",
        "sys_exec_python",
        "fs_read",
        "fs_write",
        "fs_delete",
        "fs_list",
        "fs_ripgrep",
        "media_read",
    }
)

_SYSTEM_GROUPS: Tuple[Tuple[Tuple[str, ...], Tuple[str, ...]], ...] = (
    (
        ("git_",),
        ("git", "commit", "branch", "branches", "diff", "merge", "rebase", "stash", "repo", "repository", "stage", "staged"),
    ),
    (
        ("tmux__",),
        ("tmux", "pane", "panes", "terminal", "terminals", "ssh", "repl", "tty", "interactive shell"),
    ),
    (
        ("hypr_",),
        ("hypr", "hyprland", "window", "windows", "monitor", "monitors", "desktop", "tiling", "floating", "focus window", "move window", "resize window"),
    ),
    (
        ("sys_process", "sys_ps", "sys_kill"),
        ("process", "processes", "pid", "pids", "ps", "kill", "background job", "daemon", "daemons", "running apps"),
    ),
    (("audio_speak",), ("speak", "speech", "tts", "text to speech", "read aloud", "audio")),
    (("fs_share_file",), ("telegram", "share", "send file", "deliver file", "upload to telegram")),
    (
        ("schedule_", "sys_notify", "sys_alarm_ring"),
        ("schedule", "schedules", "alarm", "alarms", "remind", "reminder", "reminders", "timer", "timers", "routine", "routines", "recurring", "cron", "notify", "notification", "notifications", "ring"),
    ),
    (
        ("signal_",),
        ("signal", "signals", "startup", "shutdown", "screen_unlock", "unlock", "event trigger", "custom event"),
    ),
    (
        ("logs_",),
        ("log", "logs", "diagnose", "diagnostic", "diagnostics", "debug", "transcript", "session log", "failure log", "error history"),
    ),
)

_PRODUCTIVITY_CORE: FrozenSet[str] = frozenset(
    {"sys_get_time", "consult_memory", "google_auth_login"}
)

_PRODUCTIVITY_GROUPS: Tuple[Tuple[Tuple[str, ...], Tuple[str, ...]], ...] = (
    (
        ("gmail_",),
        ("gmail", "email", "emails", "mail", "inbox", "unread", "draft", "drafts", "reply", "label", "labels", "sender", "recipient", "attachment", "attachments"),
    ),
    (
        ("calendar_",),
        ("calendar", "event", "events", "meeting", "meetings", "appointment", "appointments", "agenda", "upcoming", "schedule", "schedules"),
    ),
    (
        ("tasks_",),
        ("task", "tasks", "todo", "todos", "to-do", "checklist", "reminder", "reminders"),
    ),
    (
        ("drive_",),
        ("drive", "google drive", "upload", "download", "storage", "folder", "folders", "files in drive"),
    ),
    (
        ("classroom_",),
        ("classroom", "course", "courses", "assignment", "assignments", "coursework", "student", "submission", "submissions", "material", "materials"),
    ),
    (
        ("excalidraw__",),
        ("excalidraw", "diagram", "diagrams", "flowchart", "flowcharts", "flow chart", "mindmap", "mindmaps", "architecture diagram"),
    ),
    (
        ("schedule_", "sys_notify", "sys_alarm_ring"),
        ("alarm", "alarms", "remind", "reminder", "reminders", "timer", "timers", "routine", "routines", "recurring", "cron", "notify", "notification", "notifications"),
    ),
    (
        ("signal_",),
        ("signal", "signals", "startup", "shutdown", "screen_unlock", "unlock", "event trigger", "custom event"),
    ),
    (
        ("logs_",),
        ("log", "logs", "diagnose", "diagnostic", "diagnostics", "debug", "transcript", "session log", "failure log", "error history"),
    ),
)

_POLICIES: Dict[str, Tuple[FrozenSet[str], Tuple[Tuple[Tuple[str, ...], Tuple[str, ...]], ...]]] = {
    "system": (_SYSTEM_CORE, _SYSTEM_GROUPS),
    "productivity": (_PRODUCTIVITY_CORE, _PRODUCTIVITY_GROUPS),
}


def select_tools_for_task(
    worker_id: str,
    task_text: str,
    tools: Sequence[ToolDefinition],
) -> List[ToolDefinition]:
    """Returns core plus task-relevant tool definitions for high-fanout workers."""
    policy = _POLICIES.get((worker_id or "").strip().lower())
    if policy is None or not tools:
        return list(tools)

    clean_text = (task_text or "").strip().lower()
    if not clean_text:
        return list(tools)

    core_names, groups = policy
    allowed: Set[str] = set(core_names) | set(_ALWAYS_KEEP)
    text_tokens = set(re.findall(r"[a-z0-9_]+", clean_text))
    for prefixes, keywords in groups:
        if not any(_matches_keyword(clean_text, text_tokens, keyword) for keyword in keywords):
            continue
        allowed.update(_matching_names(tools, prefixes))

    selected = [tool for tool in tools if tool.name in allowed]
    return selected or list(tools)


def _matching_names(tools: Sequence[ToolDefinition], prefixes: Sequence[str]) -> Set[str]:
    return {
        tool.name
        for tool in tools
        if any(tool.name.startswith(prefix) for prefix in prefixes)
    }


def _matches_keyword(text: str, tokens: Set[str], keyword: str) -> bool:
    if " " in keyword or "-" in keyword:
        return keyword in text
    return keyword in tokens
