"""Neutral cross-plane context layer (config, contracts, packaging).

Planner prompt assembly, history packaging, ReAct trimming, runtime
grounding, and MemoryEngine lookup live in this package so Layer 2
(orchestrator) and Layer 6 (agents) share one implementation. This
package never imports orchestrator controllers or worker implementations:
persona sections and memory engines are injected by callers.
"""

from src.context.context_config import (
    DEFAULT_CONTEXT_CONFIG_PATH,
    load_context_config,
    resolve_template_path,
)
from src.context.context_finder import find_context, find_context_text, format_retrieved_facts
from src.context.context_grounding import (
    build_memory_grounding,
    build_runtime_environment,
    compose_system_prompt,
    get_current_turn_channel,
    load_active_terminals,
    load_core_profile,
    load_runtime_paths,
    turn_channel_scope,
)
from src.context.context_models import (
    ChatMessage,
    CompactionConfig,
    ContextConfig,
    ContextWindow,
    PlannerConfig,
    PlannerPromptPayload,
    ProfileFileConfig,
    ProfileGroundingConfig,
    SessionConfig,
    SessionContext,
    SpilloverConfig,
    SpilloverResult,
    WorkerConfig,
    WorkerPromptPayload,
    WorkingState,
    WorkingStateConfig,
)
from src.context.context_packer import (
    build_planner_context,
    build_summarizer_prompt,
    build_turn_metadata,
    build_worker_context,
    format_history_attachments,
    validate_identifiers,
)
from src.context.context_trimmer import (
    build_user_turn_message,
    resolve_message_window,
    shorten_context,
    trim_message_window,
    truncate_tool_output,
)
from src.context.history_compression import (
    HistoryCompressionResult,
    compress_history,
    format_compressed_history,
)
from src.context.token_budget import (
    count_tokens,
    message_tokens,
    truncate_to_tokens,
)

__all__ = [
    "DEFAULT_CONTEXT_CONFIG_PATH",
    "ChatMessage",
    "CompactionConfig",
    "ContextConfig",
    "ContextWindow",
    "PlannerConfig",
    "PlannerPromptPayload",
    "ProfileFileConfig",
    "ProfileGroundingConfig",
    "SessionConfig",
    "SessionContext",
    "SpilloverConfig",
    "SpilloverResult",
    "WorkerConfig",
    "WorkerPromptPayload",
    "WorkingState",
    "WorkingStateConfig",
    "build_memory_grounding",
    "build_planner_context",
    "build_runtime_environment",
    "build_summarizer_prompt",
    "build_turn_metadata",
    "build_user_turn_message",
    "build_worker_context",
    "compress_history",
    "compose_system_prompt",
    "count_tokens",
    "format_compressed_history",
    "message_tokens",
    "truncate_to_tokens",
    "HistoryCompressionResult",
    "find_context",
    "find_context_text",
    "format_history_attachments",
    "format_retrieved_facts",
    "get_current_turn_channel",
    "load_active_terminals",
    "load_context_config",
    "load_core_profile",
    "load_runtime_paths",
    "resolve_message_window",
    "resolve_template_path",
    "shorten_context",
    "trim_message_window",
    "truncate_tool_output",
    "turn_channel_scope",
    "validate_identifiers",
]
