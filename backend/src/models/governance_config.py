"""Loads provider governance budgets from system.json and builds ProviderGovernance instances."""

from __future__ import annotations

from dataclasses import dataclass, field
import logging
from typing import Any, Callable, Dict, Mapping, Optional

from .provider_governance import ProviderBudget, ProviderGovernance
from .runtime_config import load_models_settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class GovernanceSettings:
    """Normalized governance configuration for production model clients."""

    enabled: bool = False
    default_budget: ProviderBudget = field(default_factory=ProviderBudget)
    provider_budgets: Mapping[str, ProviderBudget] = field(default_factory=dict)
    max_retries: int = 0


def load_governance_settings(models_cfg: Optional[Mapping[str, Any]] = None) -> GovernanceSettings:
    """Reads models.governance from system.json; missing config disables governance."""
    cfg = models_cfg if models_cfg is not None else load_models_settings()
    raw = cfg.get("governance") if isinstance(cfg, Mapping) else None
    return parse_governance_settings(raw)


def parse_governance_settings(raw: Any) -> GovernanceSettings:
    """Parses a governance mapping with safe defaults for optional budget fields."""
    if raw is None:
        return GovernanceSettings()
    if isinstance(raw, bool):
        return GovernanceSettings(enabled=raw)
    if not isinstance(raw, Mapping):
        logger.warning("Ignoring invalid models.governance config (expected object): %r", raw)
        return GovernanceSettings()

    enabled = _parse_bool(raw.get("enabled"), default=True)
    default_budget = _parse_default_budget(raw)
    provider_budgets = _parse_provider_budgets(raw, default_budget)
    max_retries = _parse_non_negative_int(raw.get("max_retries"), default=0)
    return GovernanceSettings(
        enabled=enabled,
        default_budget=default_budget,
        provider_budgets=provider_budgets,
        max_retries=max_retries,
    )


def build_provider_governance(
    settings: GovernanceSettings,
    *,
    clock: Optional[Callable[[], float]] = None,
) -> ProviderGovernance:
    """Builds an isolated ProviderGovernance instance from parsed settings."""
    return ProviderGovernance(
        budgets=dict(settings.provider_budgets),
        default_budget=settings.default_budget,
        clock=clock,
    )


def _parse_default_budget(raw: Mapping[str, Any]) -> ProviderBudget:
    fallback = ProviderBudget()
    if raw.get("default_budget") is not None:
        return _parse_budget(raw.get("default_budget"), fallback=fallback)
    if raw.get("default") is not None:
        return _parse_budget(raw.get("default"), fallback=fallback)
    if "max_concurrency" in raw or "requests_per_minute" in raw:
        return _parse_budget(raw, fallback=fallback)
    return fallback


def _parse_provider_budgets(
    raw: Mapping[str, Any],
    default_budget: ProviderBudget,
) -> Dict[str, ProviderBudget]:
    raw_providers = raw.get("providers")
    if raw_providers is None:
        raw_providers = raw.get("budgets")
    if raw_providers is None:
        return {}
    if not isinstance(raw_providers, Mapping):
        logger.warning("Ignoring invalid models.governance.providers config: %r", raw_providers)
        return {}

    budgets: Dict[str, ProviderBudget] = {}
    for name, budget_raw in raw_providers.items():
        key = str(name).strip().lower()
        if not key:
            continue
        budgets[key] = _parse_budget(budget_raw, fallback=default_budget)
    return budgets


def _parse_budget(raw: Any, *, fallback: ProviderBudget) -> ProviderBudget:
    if raw is None:
        return fallback
    if isinstance(raw, ProviderBudget):
        return raw
    if not isinstance(raw, Mapping):
        logger.warning("Ignoring invalid provider budget (expected object): %r", raw)
        return fallback

    max_concurrency = _parse_bounded_int(
        raw.get("max_concurrency", raw.get("concurrency")),
        default=fallback.max_concurrency,
        minimum=1,
        field_name="max_concurrency",
    )
    requests_per_minute = _parse_bounded_int(
        raw.get("requests_per_minute", raw.get("rpm")),
        default=fallback.requests_per_minute,
        minimum=0,
        field_name="requests_per_minute",
    )
    return ProviderBudget(
        max_concurrency=max_concurrency,
        requests_per_minute=requests_per_minute,
    )


def _parse_bool(raw: Any, *, default: bool) -> bool:
    if raw is None:
        return default
    if isinstance(raw, bool):
        return raw
    text = str(raw).strip().lower()
    if text in ("1", "true", "yes", "on"):
        return True
    if text in ("0", "false", "no", "off"):
        return False
    return default


def _parse_non_negative_int(raw: Any, *, default: int) -> int:
    parsed = _parse_bounded_int(raw, default=default, minimum=0, field_name="max_retries")
    return parsed


def _parse_bounded_int(raw: Any, *, default: int, minimum: int, field_name: str) -> int:
    if raw is None or isinstance(raw, bool):
        return default
    try:
        value = int(raw)
    except (TypeError, ValueError):
        logger.warning("Ignoring invalid governance %s value: %r", field_name, raw)
        return default
    if value < minimum:
        logger.warning("Ignoring out-of-range governance %s value: %r", field_name, raw)
        return default
    return value
