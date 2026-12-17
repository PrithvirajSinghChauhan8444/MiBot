"""Data models for the neutral cross-plane context layer.

Mirrors ``context_types.go``. This module must never import
``src.orchestrator`` or ``src.agents`` implementations; persistence and
memory lookup are reached through injected callables/interfaces.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional

# Canonical defaults (spec docs/CONTEXT_LAYER_API.md §2); config/context.json
# overrides them at load time via context_config.load_context_config.
DEFAULT_HISTORY_WINDOW = 50
COMPACT_TRIGGER_THRESHOLD = 16
COMPACT_KEEP_RAW_COUNT = 8
MAX_COMPACTED_LINE_CHARS = 180
MAX_SESSION_SUMMARY_CHARS = 2400
MAX_ACTIVE_GOAL_CHARS = 160
MAX_KEY_DECISIONS = 12
MAX_RECENT_ARTIFACTS = 10
MAX_SESSION_TITLE_RUNES = 60
PLANNER_WINDOW_SIZE = 10
WORKER_HISTORY_TURNS = 6
REACT_MESSAGE_WINDOW = 20
REACT_MIN_MESSAGE_WINDOW = 6
MAX_TOOL_OUTPUT_CHARS = 12_000
SPILLOVER_THRESHOLD_BYTES = 102_400
SPILLOVER_PREVIEW_LINES = 50
FETCH_UNCOMPACTED_LIMIT = 200


@dataclass
class SessionConfig:
    """Mirrors the ``session`` section of config/context.json."""

    default_history_window: int = DEFAULT_HISTORY_WINDOW
    max_title_runes: int = MAX_SESSION_TITLE_RUNES
    deduplicate_current_prompt: bool = True


@dataclass
class CompactionConfig:
    """Mirrors the ``compaction`` section of config/context.json."""

    enabled: bool = True
    trigger_threshold: int = COMPACT_TRIGGER_THRESHOLD
    keep_raw_count: int = COMPACT_KEEP_RAW_COUNT
    fetch_uncompacted_limit: int = FETCH_UNCOMPACTED_LIMIT
    max_line_chars: int = MAX_COMPACTED_LINE_CHARS
    max_summary_chars: int = MAX_SESSION_SUMMARY_CHARS


@dataclass
class WorkingStateConfig:
    """Mirrors the ``working_state`` section of config/context.json."""

    max_active_goal_chars: int = MAX_ACTIVE_GOAL_CHARS
    max_key_decisions: int = MAX_KEY_DECISIONS
    max_recent_artifacts: int = MAX_RECENT_ARTIFACTS
    artifact_path_pattern: str = r"workspace/artifacts/[a-zA-Z0-9_.\-/]+"


@dataclass
class PlannerConfig:
    """Mirrors the ``planner`` section of config/context.json."""

    window_size: int = PLANNER_WINDOW_SIZE
    inject_snapshot: bool = True
    inject_live_terminals: bool = True
    inject_core_profile: bool = True
    inject_runtime_environment: bool = True


@dataclass
class WorkerConfig:
    """Mirrors the ``worker`` section of config/context.json."""

    history_turns: int = WORKER_HISTORY_TURNS
    recent_turn_count: int = 2
    recent_turn_max_chars: int = 1500
    older_turn_max_chars: int = 600
    react_message_window: int = REACT_MESSAGE_WINDOW
    react_min_message_window: int = REACT_MIN_MESSAGE_WINDOW
    max_tool_output_chars: int = MAX_TOOL_OUTPUT_CHARS


@dataclass
class ProfileFileConfig:
    """Cap for one profile markdown file; ``max_chars == 0`` means uncapped."""

    max_chars: int = 0
    rule_priority: bool = False


@dataclass
class ProfileGroundingConfig:
    """Mirrors the ``profile_grounding`` section of config/context.json."""

    memory_search_paths: List[str] = field(
        default_factory=lambda: ["{workspace_dir}/Memory", "~/.config/ai_assistant/Memory"]
    )
    imperative_markers: List[str] = field(
        default_factory=lambda: [
            "never",
            "always",
            "do not",
            "don't",
            "must",
            "without consent",
            "strictly",
        ]
    )
    files: Dict[str, ProfileFileConfig] = field(
        default_factory=lambda: {
            "core_profile.md": ProfileFileConfig(max_chars=3000, rule_priority=True),
            "rules.md": ProfileFileConfig(max_chars=0, rule_priority=False),
            "profile.md": ProfileFileConfig(max_chars=3000, rule_priority=True),
            "system_info.md": ProfileFileConfig(max_chars=2500, rule_priority=False),
            "directories.md": ProfileFileConfig(max_chars=2500, rule_priority=False),
        }
    )


@dataclass
class SpilloverConfig:
    """Mirrors the ``spillover`` section of config/context.json."""

    enabled: bool = True
    artifacts_dir: str = "{workspace_dir}/artifacts"
    fallback_artifacts_dir: str = "~/.config/ai_assistant/artifacts"
    threshold_bytes: int = SPILLOVER_THRESHOLD_BYTES
    preview_lines: int = SPILLOVER_PREVIEW_LINES


@dataclass
class ContextConfig:
    """Fully-typed view of config/context.json."""

    session: SessionConfig = field(default_factory=SessionConfig)
    compaction: CompactionConfig = field(default_factory=CompactionConfig)
    working_state: WorkingStateConfig = field(default_factory=WorkingStateConfig)
    planner: PlannerConfig = field(default_factory=PlannerConfig)
    worker: WorkerConfig = field(default_factory=WorkerConfig)
    profile_grounding: ProfileGroundingConfig = field(default_factory=ProfileGroundingConfig)
    spillover: SpilloverConfig = field(default_factory=SpilloverConfig)


@dataclass
class WorkingState:
    """Structured, compaction-surviving state of a session."""

    working_dir: str = ""
    active_goal: str = ""
    key_decisions: List[str] = field(default_factory=list)
    open_tasks: List[str] = field(default_factory=list)
    recent_artifacts: List[str] = field(default_factory=list)
    metadata: Dict[str, str] = field(default_factory=dict)
    updated_at: Optional[datetime] = None


@dataclass
class SessionContext:
    """Neutral view of a persisted session thread (channel is a plain str)."""

    session_id: str = ""
    user_id: str = ""
    channel: str = ""
    title: str = ""
    status: str = ""
    active_agent: str = ""
    summary: str = ""
    summary_up_to_id: int = 0
    last_turn_id: str = ""
    working_state_json: str = ""
    working_state: WorkingState = field(default_factory=WorkingState)
    message_count: int = 0
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


@dataclass
class ChatMessage:
    """One recorded turn message (neutral twin of session.ChatMessage)."""

    role: str = ""
    content: str = ""
    session_id: str = ""
    turn_id: str = ""
    agent_name: str = ""
    id: int = 0
    tool_calls_json: str = ""
    attachments_json: str = ""
    created_at: Optional[datetime] = None
    extra: Dict[str, Any] = field(default_factory=dict)


@dataclass
class ContextWindow:
    """A hydrated, windowed slice of history ready to package."""

    session: Optional[SessionContext] = None
    messages: List[ChatMessage] = field(default_factory=list)
    snapshot: str = ""
    raw_count: int = 0


@dataclass
class PlannerPromptPayload:
    """Assembled planner prompt (manager.py ``plan`` composition, spec §3.4)."""

    system_prompt: str = ""
    user_prompt: str = ""


@dataclass
class WorkerPromptPayload:
    """Neutral worker turn package; the agents layer adapts it to AgentContext.

    ``user_prompt`` is the assembled subtask prompt (original request +
    dependency inputs); ``initial_messages`` is the history-packaged form
    produced by ``shorten_context`` for the ReAct engine.
    """

    session_id: str = ""
    turn_id: str = ""
    user_prompt: str = ""
    system_prompt: str = ""
    initial_messages: List[Dict[str, Any]] = field(default_factory=list)
    conversation_history: List[Any] = field(default_factory=list)
    attachments: List[Any] = field(default_factory=list)
    metadata: Dict[str, Any] = field(default_factory=dict)


@dataclass
class SpilloverResult:
    """Outcome of spillover: unchanged content, or preview plus disk pointer."""

    content: str = ""
    spilled: bool = False
    path: str = ""
    original_bytes: int = 0
