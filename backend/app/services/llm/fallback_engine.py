"""Explicitly labeled offline response mode; it does not produce factual evidence."""
from dataclasses import dataclass
from typing import Optional


@dataclass
class LLMResponse:
    """Standardized response. Token usage is absent unless a provider reports it."""
    text: str
    model: str
    provider: str
    is_fallback: bool
    tokens_used: Optional[int] = None
    raw_error: Optional[str] = None


class DeterministicFallbackEngine:
    """Returns a transparent offline limitation instead of synthetic task findings."""

    def __init__(self, model_name: str = "deterministic-fallback-v1"):
        self.model_name = model_name
        self.provider_name = "mock_fallback"

    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.7,
        max_tokens: int = 2048,
    ) -> LLMResponse:
        output = (
            "OFFLINE FALLBACK: No live model provider executed. No web search is configured, "
            "so no research findings, sources, citations, or numerical metrics can be verified. "
            "Use only evidence explicitly supplied in the input; otherwise report the limitation.\n\n"
            f"Input supplied: {user_prompt.strip()}"
        )
        return LLMResponse(
            text=output,
            model=self.model_name,
            provider=self.provider_name,
            is_fallback=True,
            tokens_used=None,
        )
