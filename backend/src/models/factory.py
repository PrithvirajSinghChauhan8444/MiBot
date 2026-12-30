"""Multi-provider LLM Factory for Layer 7 Model Engine."""

import os
from typing import Any, Optional

from .base import BaseLLMClient
from .governance_config import build_provider_governance, load_governance_settings
from .governed_client import GovernedLLMClient
from .provider_governance import ProviderGovernance
from .types import ModelNotFoundError


class ModelFactory:
    """Factory instantiating appropriate BaseLLMClient based on model string prefixes or environment."""

    DEFAULT_FALLBACK_MODEL = "google:gemini-2.5-flash"
    _PROVIDER_ALIASES = {
        "google": "google",
        "gemini": "google",
        "openai": "openai",
        "gpt": "openai",
        "anthropic": "anthropic",
        "claude": "anthropic",
        "ollama": "ollama",
        "opencode": "opencode",
        "opencode-go": "opencode",
        "opencode_go": "opencode",
    }

    @classmethod
    def get_client(
        cls,
        model_id: Optional[str] = None,
        temperature: float = 0.0,
        *,
        governance: Optional[ProviderGovernance] = None,
        **kwargs: Any,
    ) -> BaseLLMClient:
        """Instantiates and returns a concrete BaseLLMClient.

        Args:
            model_id: Model identifier (e.g. 'google:gemini-2.5-flash', 'openai:gpt-4o',
                      'anthropic:claude-3-7-sonnet', 'ollama:llama3.2',
                      'opencode:deepseek-v4.1-flash').
            temperature: Sampling temperature.
            governance: Optional shared ProviderGovernance instance. When omitted,
                        system.json models.governance enables wrapping with a new instance.
            **kwargs: Extra parameters passed to the underlying provider client.

        Returns:
            BaseLLMClient: Configured provider client, wrapped in GovernedLLMClient when
            governance is enabled or explicitly supplied.

        Raises:
            ModelNotFoundError: When the prefix or provider cannot be identified.
        """
        raw_id = (model_id or os.environ.get("DEFAULT_MODEL") or os.environ.get("GEMINI_MODEL") or cls.DEFAULT_FALLBACK_MODEL).strip()
        provider, model_name = cls._parse_model_identifier(raw_id)
        client = cls._build_provider_client(provider, model_name, temperature, raw_id, **kwargs)
        return cls._apply_governance(client, provider, governance=governance)

    @staticmethod
    def _build_provider_client(
        provider: str,
        model_name: str,
        temperature: float,
        raw_id: str,
        **kwargs: Any,
    ) -> BaseLLMClient:
        if provider == "google":
            from .providers.google import GoogleClient
            return GoogleClient(model_name=model_name, temperature=temperature, **kwargs)
        if provider == "openai":
            from .providers.openai import OpenAIClient
            return OpenAIClient(model_name=model_name, temperature=temperature, **kwargs)
        if provider == "anthropic":
            from .providers.anthropic import AnthropicClient
            return AnthropicClient(model_name=model_name, temperature=temperature, **kwargs)
        if provider == "ollama":
            from .providers.ollama import OllamaClient
            return OllamaClient(model_name=model_name, temperature=temperature, **kwargs)
        if provider == "opencode":
            from .providers.opencode import OpencodeClient
            return OpencodeClient(model_name=model_name, temperature=temperature, **kwargs)
        raise ModelNotFoundError(f"Unsupported model provider '{provider}' for identifier '{raw_id}'")

    @staticmethod
    def _apply_governance(
        client: BaseLLMClient,
        provider: str,
        *,
        governance: Optional[ProviderGovernance] = None,
    ) -> BaseLLMClient:
        settings = load_governance_settings()
        if governance is None:
            if not settings.enabled:
                return client
            governance = build_provider_governance(settings)
        return GovernedLLMClient(
            client,
            governance,
            provider=provider,
            max_retries=settings.max_retries,
        )

    @classmethod
    def _parse_model_identifier(cls, model_id: str) -> tuple[str, str]:
        """Extracts canonical provider name and stripped model name."""
        if ":" in model_id:
            prefix, name = model_id.split(":", 1)
            provider = cls._PROVIDER_ALIASES.get(prefix.lower().strip(), prefix.lower().strip())
            return provider, name.strip()

        # If no colon prefix, inspect default MODEL_PROVIDER env var
        env_provider = os.environ.get("MODEL_PROVIDER", "google").lower().strip()
        return cls._PROVIDER_ALIASES.get(env_provider, env_provider), model_id
