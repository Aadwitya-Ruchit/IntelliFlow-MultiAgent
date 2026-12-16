"""
IntelliFlow Backend — LLM Provider Client & Factory

Implements dual-mode model execution supporting Google Gemini API with seamless,
observable failover to the local DeterministicFallbackEngine.
"""

from abc import ABC, abstractmethod
from typing import Any, Optional
import httpx

from app.core.config import settings
from app.core.logging import logger
from app.services.llm.fallback_engine import (
    DeterministicFallbackEngine,
    LLMResponse,
)


class LLMError(Exception):
    """Base exception for all LLM client failures."""
    pass


class LLMConfigurationError(LLMError):
    """Raised when provider configuration or credentials are missing."""
    pass


class LLMAuthenticationError(LLMError):
    """Raised when API credentials are rejected."""
    pass


class LLMRateLimitError(LLMError):
    """Raised when API quota or rate limits are exceeded."""
    pass


class LLMNetworkError(LLMError):
    """Raised on connection timeout or network level failure."""
    pass


class LLMStructuredOutputError(LLMError):
    """Raised when a provider cannot honor a requested structured-output contract."""
    pass


class BaseLLMClient(ABC):
    """Abstract interface for LLM text generation."""

    @abstractmethod
    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.7,
        max_tokens: int = 2048,
        response_format: Optional[dict[str, Any]] = None,
    ) -> LLMResponse:
        """Asynchronously generate text from system and user prompts."""
        pass


SUPPORTED_PROVIDERS = ("mock_fallback", "gemini", "groq")


def validate_model_selection(provider: str, model_name: Optional[str]) -> None:
    """Reject a live-provider model override that conflicts with configured settings."""
    if provider not in SUPPORTED_PROVIDERS:
        raise LLMConfigurationError(
            "Unsupported LLM provider. Supported providers are mock_fallback, gemini, and groq."
        )
    if not model_name or provider == "mock_fallback":
        return
    configured_model = settings.groq_model if provider == "groq" else settings.gemini_model
    if model_name.strip() != configured_model:
        raise LLMConfigurationError(
            f"Requested model is not the configured model for provider '{provider}'."
        )


class GeminiLLMClient(BaseLLMClient):
    """
    Direct asynchronous HTTP client for Google Gemini REST API.
    Zero binary dependencies; utilizes installed httpx.
    """

    GEMINI_API_ENDPOINT = (
        "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    )
    provider_name = "gemini"

    def __init__(
        self,
        api_key: Optional[str] = None,
        model_name: Optional[str] = None,
        timeout_seconds: float = 30.0,
        fallback_on_error: bool = True,
    ):
        self.api_key = api_key or settings.gemini_api_key
        self.model_name = model_name or settings.gemini_model
        self.timeout_seconds = timeout_seconds
        self.fallback_on_error = fallback_on_error
        self.fallback_engine = DeterministicFallbackEngine(model_name=f"{self.model_name}-fallback")

    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.7,
        max_tokens: int = 2048,
        response_format: Optional[dict[str, Any]] = None,
    ) -> LLMResponse:
        """Execute request against Gemini API with graceful error handling and observable fallback."""
        if response_format is not None:
            raise LLMStructuredOutputError(
                "Gemini client does not support the requested OpenAI response_format."
            )
        if not self.api_key or not self.api_key.strip():
            msg = "Gemini API key is not configured in settings or environment."
            logger.warning("%s Triggering deterministic fallback.", msg)
            if self.fallback_on_error:
                resp = await self.fallback_engine.generate(
                    system_prompt, user_prompt, temperature, max_tokens
                )
                resp.raw_error = "MISSING_GEMINI_API_KEY"
                return resp
            raise LLMConfigurationError(msg)

        endpoint = self.GEMINI_API_ENDPOINT.format(model=self.model_name)
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        }

        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self.api_key,
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                res = await client.post(
                    endpoint,
                    json=payload,
                    headers=headers,
                )

            if res.status_code == 200:
                data = res.json()
                candidates = data.get("candidates", [])
                if not candidates:
                    raise LLMError("Gemini returned empty candidate list.")

                content_parts = candidates[0].get("content", {}).get("parts", [])
                text = "".join(part.get("text", "") for part in content_parts)
                tokens_used = data.get("usageMetadata", {}).get("totalTokenCount")

                return LLMResponse(
                    text=text,
                    model=self.model_name,
                    provider="gemini",
                    is_fallback=False,
                    tokens_used=tokens_used,
                )

            if res.status_code in (401, 403):
                raise LLMAuthenticationError(f"Gemini authentication failed (HTTP {res.status_code})")
            elif res.status_code == 429:
                raise LLMRateLimitError("Gemini rate limit or quota exceeded (HTTP 429)")
            else:
                raise LLMError(f"Gemini API returned HTTP {res.status_code}")

        except (LLMAuthenticationError, LLMRateLimitError, LLMError, httpx.RequestError) as err:
            err_msg = str(err)
            if self.api_key and self.api_key in err_msg:
                err_msg = err_msg.replace(self.api_key, "[REDACTED_API_KEY]")
            logger.warning("Gemini API call failed (%s: %s).", type(err).__name__, err_msg)
            if self.fallback_on_error:
                logger.info("Executing graceful failover to DeterministicFallbackEngine.")
                fallback_res = await self.fallback_engine.generate(
                    system_prompt, user_prompt, temperature, max_tokens
                )
                fallback_res.raw_error = f"{type(err).__name__}: {err_msg}"
                return fallback_res
            if isinstance(err, httpx.RequestError):
                raise LLMNetworkError(f"Gemini network failure: {err_msg}") from None
            raise


class GroqLLMClient(BaseLLMClient):
    """Direct asynchronous client for Groq's OpenAI-compatible Chat Completions API."""

    GROQ_API_ENDPOINT = "https://api.groq.com/openai/v1/chat/completions"
    STRICT_JSON_SCHEMA_MODELS = {"openai/gpt-oss-120b"}
    provider_name = "groq"

    def __init__(
        self,
        api_key: Optional[str] = None,
        model_name: Optional[str] = None,
        timeout_seconds: float = 30.0,
        fallback_on_error: bool = True,
    ):
        self.api_key = api_key if api_key is not None else settings.groq_api_key
        self.model_name = model_name or settings.groq_model
        self.timeout_seconds = timeout_seconds
        self.fallback_on_error = fallback_on_error
        self.fallback_engine = DeterministicFallbackEngine(
            model_name=f"{self.model_name}-fallback"
        )

    @property
    def supports_strict_json_schema(self) -> bool:
        return self.model_name in self.STRICT_JSON_SCHEMA_MODELS

    async def generate(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.7,
        max_tokens: int = 2048,
        response_format: Optional[dict[str, Any]] = None,
    ) -> LLMResponse:
        """Generate from Groq or return the existing deterministic fallback."""
        if response_format is not None and not self.supports_strict_json_schema:
            raise LLMStructuredOutputError(
                f"Groq model '{self.model_name}' does not support the requested strict JSON schema."
            )
        if not self.api_key or not self.api_key.strip():
            msg = "Groq API key is not configured in settings or environment."
            logger.warning("%s Triggering deterministic fallback.", msg)
            if self.fallback_on_error:
                response = await self.fallback_engine.generate(
                    system_prompt, user_prompt, temperature, max_tokens
                )
                response.raw_error = "MISSING_GROQ_API_KEY"
                return response
            raise LLMConfigurationError(msg)

        payload = {
            "model": self.model_name,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if response_format is not None:
            payload["response_format"] = response_format
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.api_key}",
        }

        try:
            async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
                res = await client.post(
                    self.GROQ_API_ENDPOINT, json=payload, headers=headers
                )

            if response_format is not None and res.status_code in (400, 404, 422):
                raise LLMStructuredOutputError(
                    f"Groq rejected the structured-output request (HTTP {res.status_code})."
                )
            if res.status_code in (401, 403):
                raise LLMAuthenticationError(
                    f"Groq authentication failed (HTTP {res.status_code})"
                )
            if res.status_code == 429:
                raise LLMRateLimitError("Groq rate limit exceeded (HTTP 429)")
            if res.status_code != 200:
                raise LLMError(f"Groq API returned HTTP {res.status_code}")

            try:
                data = res.json()
                text = data["choices"][0]["message"]["content"]
            except (ValueError, KeyError, IndexError, TypeError) as err:
                raise LLMError("Groq returned an invalid chat completion response") from err
            if not isinstance(text, str):
                raise LLMError("Groq returned an invalid chat completion response")

            usage = data.get("usage") or {}
            return LLMResponse(
                text=text,
                model=self.model_name,
                provider="groq",
                is_fallback=False,
                tokens_used=usage.get("total_tokens"),
            )
        except LLMStructuredOutputError:
            # A structured request must never silently degrade to unstructured fallback text.
            raise
        except (LLMAuthenticationError, LLMRateLimitError, LLMError, httpx.RequestError) as err:
            err_msg = str(err)
            if self.api_key in err_msg:
                err_msg = err_msg.replace(self.api_key, "[REDACTED_API_KEY]")
            logger.warning("Groq API call failed (%s: %s).", type(err).__name__, err_msg)
            if self.fallback_on_error:
                fallback_response = await self.fallback_engine.generate(
                    system_prompt, user_prompt, temperature, max_tokens
                )
                fallback_response.raw_error = f"{type(err).__name__}: {err_msg}"
                return fallback_response
            if isinstance(err, httpx.RequestError):
                raise LLMNetworkError(f"Groq network failure: {err_msg}") from None
            raise


def get_llm_client(
    provider: Optional[str] = None,
    fallback_on_error: bool = True,
    model_name: Optional[str] = None,
) -> BaseLLMClient:
    """
    Factory function to obtain the configured LLM client.
    Defaults to settings.llm_provider ('mock_fallback', 'gemini', or 'groq').
    """
    configured_provider = settings.llm_provider if provider is None else provider
    active_provider = configured_provider.strip().casefold() if isinstance(configured_provider, str) else ""

    if active_provider not in SUPPORTED_PROVIDERS:
        raise LLMConfigurationError(
            "Unsupported LLM provider. Supported providers are mock_fallback, gemini, and groq."
        )

    validate_model_selection(active_provider, model_name)

    if active_provider == "gemini":
        return GeminiLLMClient(
            api_key=settings.gemini_api_key,
            model_name=model_name or settings.gemini_model,
            fallback_on_error=fallback_on_error,
        )

    if active_provider == "groq":
        return GroqLLMClient(
            api_key=settings.groq_api_key,
            model_name=model_name or settings.groq_model,
            fallback_on_error=fallback_on_error,
        )

    return DeterministicFallbackEngine()
