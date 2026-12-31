"""Leg-level token budget, continuation handoff, and stall detection for ReAct workers."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Set

DEFAULT_SUBTASK_TOKEN_BUDGET = 250_000
DEFAULT_SOFT_THRESHOLD_RATIO = 0.8
DEFAULT_EXHAUSTION_MODE = "auto_continue"
DEFAULT_MAX_STALLED_LEGS = 2
EXHAUSTION_MODES = ("auto_continue", "pause")


@dataclass(frozen=True)
class TokenBudgetConfig:
    """Runtime token budget settings loaded from config/system.json."""

    subtask_token_budget: int = DEFAULT_SUBTASK_TOKEN_BUDGET
    soft_threshold_ratio: float = DEFAULT_SOFT_THRESHOLD_RATIO
    exhaustion_mode: str = DEFAULT_EXHAUSTION_MODE
    max_stalled_legs: int = DEFAULT_MAX_STALLED_LEGS


@dataclass
class LegCheckpoint:
    """Structured state handed to the next leg or surfaced on pause."""

    leg: int
    tokens_used: int
    total_tokens: int
    artifacts: List[str]
    progress_made: bool
    stalled_legs: int
    last_notes: str


@dataclass
class LegOutcome:
    """Decision made when a leg exhausts its token budget."""

    action: str
    checkpoint: LegCheckpoint


def _non_negative_int(value: Any, default: int) -> int:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return default
    return max(0, int(value))


def _clamped_ratio(value: Any, default: float) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return default
    return min(0.95, max(0.1, float(value)))


def parse_token_budget_config(raw: Any) -> TokenBudgetConfig:
    """Normalizes the token_budget config block with safe defaults."""
    if not isinstance(raw, dict):
        return TokenBudgetConfig()
    mode = str(raw.get("exhaustion_mode") or DEFAULT_EXHAUSTION_MODE).strip().lower()
    if mode not in EXHAUSTION_MODES:
        mode = DEFAULT_EXHAUSTION_MODE
    max_stalled = _non_negative_int(raw.get("max_stalled_legs"), DEFAULT_MAX_STALLED_LEGS)
    if max_stalled < 1:
        max_stalled = DEFAULT_MAX_STALLED_LEGS
    return TokenBudgetConfig(
        subtask_token_budget=_non_negative_int(
            raw.get("subtask_token_budget"), DEFAULT_SUBTASK_TOKEN_BUDGET
        ),
        soft_threshold_ratio=_clamped_ratio(
            raw.get("soft_threshold_ratio"), DEFAULT_SOFT_THRESHOLD_RATIO
        ),
        exhaustion_mode=mode,
        max_stalled_legs=max_stalled,
    )


def load_token_budget_config() -> TokenBudgetConfig:
    """Loads token budget settings from system config, falling back to defaults."""
    try:
        from src.agents.factory import load_system_config

        system_config = load_system_config()
    except (ImportError, OSError, ValueError):
        return TokenBudgetConfig()
    if not isinstance(system_config, dict):
        return TokenBudgetConfig()
    return parse_token_budget_config(system_config.get("token_budget"))


class TokenBudgetGuard:
    """Tracks billed tokens per worker leg, progress, and continuation decisions."""

    def __init__(self, config: Optional[TokenBudgetConfig] = None) -> None:
        self.config = config or TokenBudgetConfig()
        self.leg_index = 1
        self.leg_tokens = 0
        self.total_tokens = 0
        self.stalled_legs = 0
        self.leg_had_progress = False
        self.artifacts: List[str] = []
        self._soft_notice_sent = False
        self._seen_progress_keys: Set[str] = set()

    @property
    def enabled(self) -> bool:
        return self.config.subtask_token_budget > 0

    def add_tokens(self, prompt_tokens: int, completion_tokens: int) -> None:
        delta = max(0, int(prompt_tokens or 0)) + max(0, int(completion_tokens or 0))
        if delta <= 0:
            return
        self.leg_tokens += delta
        self.total_tokens += delta

    def soft_notice_due(self) -> bool:
        if not self.enabled or self._soft_notice_sent:
            return False
        threshold = self.config.subtask_token_budget * self.config.soft_threshold_ratio
        if self.leg_tokens < threshold:
            return False
        self._soft_notice_sent = True
        return True

    def hard_limit_reached(self) -> bool:
        return self.enabled and self.leg_tokens >= self.config.subtask_token_budget

    def record_tool_result(
        self,
        tool_name: str,
        output: str,
        is_error: bool,
        artifact_path: Optional[str] = None,
    ) -> None:
        """Marks progress when a leg produces a new artifact or novel successful result."""
        if artifact_path and artifact_path not in self.artifacts:
            self.artifacts.append(artifact_path)
            self.leg_had_progress = True
        if is_error:
            return
        digest = hashlib.sha1((output or "").encode("utf-8", "replace")).hexdigest()[:16]
        key = f"{tool_name}:{digest}"
        if key not in self._seen_progress_keys:
            self._seen_progress_keys.add(key)
            self.leg_had_progress = True

    def build_checkpoint(self, last_notes: str = "") -> LegCheckpoint:
        notes = (last_notes or "").strip()
        if len(notes) > 1200:
            notes = notes[-1200:]
        return LegCheckpoint(
            leg=self.leg_index,
            tokens_used=self.leg_tokens,
            total_tokens=self.total_tokens,
            artifacts=list(self.artifacts),
            progress_made=self.leg_had_progress,
            stalled_legs=self.stalled_legs,
            last_notes=notes,
        )

    def complete_leg(self, last_notes: str = "") -> LegOutcome:
        """Decides continue/pause/stalled at a leg boundary and resets for continuation."""
        if self.config.exhaustion_mode == "pause":
            checkpoint = self.build_checkpoint(last_notes)
            return LegOutcome(action="pause", checkpoint=checkpoint)
        if self.leg_had_progress:
            self.stalled_legs = 0
        else:
            self.stalled_legs += 1
        checkpoint = self.build_checkpoint(last_notes)
        if self.stalled_legs >= self.config.max_stalled_legs:
            return LegOutcome(action="stalled", checkpoint=checkpoint)
        self._start_next_leg()
        return LegOutcome(action="continue", checkpoint=checkpoint)

    def _start_next_leg(self) -> None:
        self.leg_index += 1
        self.leg_tokens = 0
        self.leg_had_progress = False
        self._soft_notice_sent = False


def format_checkpoint_json(checkpoint: LegCheckpoint) -> str:
    payload: Dict[str, Any] = {
        "leg": checkpoint.leg,
        "tokens_used": checkpoint.tokens_used,
        "total_tokens": checkpoint.total_tokens,
        "progress_made": checkpoint.progress_made,
        "stalled_legs": checkpoint.stalled_legs,
        "artifacts": checkpoint.artifacts,
        "done": "Work finished in this and earlier legs; artifacts above are on disk.",
        "remaining": "Inspect existing artifacts and continue the unfinished steps of this subtask.",
        "notes": checkpoint.last_notes,
    }
    return json.dumps(payload, indent=2)


def build_soft_budget_notice(leg_tokens: int, budget_tokens: int, ratio: float) -> str:
    percent = int(round(ratio * 100))
    return (
        f"[TOKEN BUDGET] {leg_tokens}/{budget_tokens} tokens used ({percent}% of this leg). "
        "Work continues. Prioritize finishing now: write deliverables, verify them, and "
        "summarize any remaining steps so a continuation can resume cleanly."
    )


def build_handoff_message(outcome: LegOutcome) -> str:
    checkpoint = outcome.checkpoint
    return (
        "[TOKEN BUDGET CHECKPOINT] This leg's budget is exhausted. "
        "You are continuing the SAME subtask with a fresh token budget. "
        "Do not repeat completed work; verify the artifacts below and continue the remaining steps.\n\n"
        f"{format_checkpoint_json(checkpoint)}"
    )


def build_pause_message(outcome: LegOutcome) -> str:
    return (
        "[PAUSED: token_budget_reached] The subtask stopped at a budget checkpoint and can be "
        "resumed from this state.\n\n"
        f"{format_checkpoint_json(outcome.checkpoint)}"
    )


def build_stalled_message(outcome: LegOutcome) -> str:
    checkpoint = outcome.checkpoint
    return (
        f"[STUCK_LOOP: token_budget_no_progress] Stopped after {checkpoint.stalled_legs} "
        "consecutive budget legs produced no new progress.\n\n"
        f"{format_checkpoint_json(checkpoint)}"
    )
