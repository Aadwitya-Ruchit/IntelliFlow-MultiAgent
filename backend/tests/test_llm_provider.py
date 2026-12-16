"""
IntelliFlow Backend — LLM Provider & Fallback Tests
"""

from unittest.mock import AsyncMock, patch
import httpx
import pytest

from app.services.llm.client import (
    GeminiLLMClient,
    GroqLLMClient,
    LLMConfigurationError,
    LLMAuthenticationError,
    LLMNetworkError,
    LLMRateLimitError,
    LLMStructuredOutputError,
    get_llm_client,
)
from app.services.llm.fallback_engine import DeterministicFallbackEngine


@pytest.mark.asyncio
async def test_fallback_generation_returns_non_empty_output():
    """Verify fallback engine returns structured, non-empty response with metadata."""
    engine = DeterministicFallbackEngine()
    resp = await engine.generate(
        system_prompt="You are an expert researcher.",
        user_prompt="Evaluate quantum key distribution protocols.",
    )
    assert resp.text is not None
    assert len(resp.text) > 100
    assert resp.is_fallback is True
    assert resp.provider == "mock_fallback"
    assert resp.tokens_used is None
    assert "OFFLINE FALLBACK" in resp.text
    assert "no research findings, sources, citations, or numerical metrics can be verified" in resp.text


@pytest.mark.asyncio
async def test_fallback_output_is_deterministic():
    """Verify fallback engine produces 100% identical outputs for identical inputs."""
    engine = DeterministicFallbackEngine()
    prompt = "Assess serverless container cold-start latencies"
    sys_prompt = "You are an analyst comparing architecture trade-offs."

    resp1 = await engine.generate(sys_prompt, prompt)
    resp2 = await engine.generate(sys_prompt, prompt)

    assert resp1.text == resp2.text
    assert resp1.tokens_used == resp2.tokens_used
    assert resp1.model == resp2.model


@pytest.mark.asyncio
async def test_fallback_agent_role_specialization():
    """Verify fallback engine tailors outputs according to agent roles."""
    engine = DeterministicFallbackEngine()
    topic = "Autonomous Microgrid Energy Management"

    for role in ("planner", "analyst synthesizer", "writer", "reviewer validator"):
        result = await engine.generate(f"You are the {role} agent.", topic)
        assert result.is_fallback
        assert "OFFLINE FALLBACK" in result.text
        assert "420 ms" not in result.text
        assert "REF-01" not in result.text


def test_provider_selection_mock_fallback():
    """Verify factory returns DeterministicFallbackEngine when configured."""
    client = get_llm_client(provider="mock_fallback")
    assert isinstance(client, DeterministicFallbackEngine)
    assert client.provider_name == "mock_fallback"


def test_unknown_provider_is_rejected_instead_of_silently_falling_back():
    with pytest.raises(LLMConfigurationError, match="Unsupported LLM provider"):
        get_llm_client(provider="groqq")


def test_invalid_provider_setting_fails_configuration_validation():
    from pydantic import ValidationError
    from app.core.config import Settings

    with pytest.raises(ValidationError, match="LLM_PROVIDER must be"):
        Settings(_env_file=None, llm_provider="groqq")


@pytest.mark.asyncio
async def test_missing_gemini_credentials_controlled_fallback(monkeypatch):
    """Verify missing Gemini credentials trigger controlled fallback without crashing."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "gemini_api_key", None)
    client = GeminiLLMClient(api_key=None, fallback_on_error=True)
    resp = await client.generate(
        system_prompt="You are a researcher.",
        user_prompt="Investigate edge computing.",
    )
    assert resp.is_fallback is True
    assert resp.raw_error == "MISSING_GEMINI_API_KEY"
    assert len(resp.text) > 50


@pytest.mark.asyncio
async def test_missing_gemini_credentials_raises_when_no_fallback(monkeypatch):
    """Verify missing Gemini credentials raise error when fallback is disabled."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "gemini_api_key", None)
    client = GeminiLLMClient(api_key=None, fallback_on_error=False)
    with pytest.raises(LLMConfigurationError, match="Gemini API key is not configured"):
        await client.generate("You are a planner", "Plan task")


@pytest.mark.asyncio
async def test_gemini_mocked_network_success():
    """Verify Gemini client correctly parses successful API JSON responses."""
    client = GeminiLLMClient(api_key="test-api-key-123", fallback_on_error=False)

    mock_gemini_payload = {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": "Synthetic Gemini analysis content."}],
                    "role": "model",
                },
                "finishReason": "STOP",
            }
        ],
        "usageMetadata": {
            "promptTokenCount": 25,
            "candidatesTokenCount": 40,
            "totalTokenCount": 65,
        },
    }

    mock_response = AsyncMock(spec=httpx.Response)
    mock_response.status_code = 200
    mock_response.json = lambda: mock_gemini_payload

    with patch("httpx.AsyncClient.post", return_value=mock_response) as post:
        resp = await client.generate("System instruction", "User query")

    assert resp.text == "Synthetic Gemini analysis content."
    assert resp.provider == "gemini"
    assert resp.is_fallback is False
    assert resp.tokens_used == 65
    assert "response_format" not in post.call_args.kwargs["json"]


@pytest.mark.asyncio
async def test_gemini_mocked_network_failure_failover():
    """Verify Gemini client fails over gracefully to fallback engine on network error."""
    client = GeminiLLMClient(api_key="test-api-key-123", fallback_on_error=True)

    with patch("httpx.AsyncClient.post", side_effect=httpx.ConnectTimeout("Network timed out")):
        resp = await client.generate("You are a researcher", "Analyze cloud databases")

    assert resp.is_fallback is True
    assert "ConnectTimeout" in resp.raw_error
    assert len(resp.text) > 50
    assert "Analyze cloud databases" in resp.text


def test_requested_gemini_model_is_used(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "gemini_model", "gemini-configured")
    client = get_llm_client(provider="gemini")
    assert isinstance(client, GeminiLLMClient)
    assert client.model_name == "gemini-configured"


def test_invalid_live_model_override_is_rejected(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "groq_model", "openai/gpt-oss-120b")
    with pytest.raises(LLMConfigurationError, match="not the configured model"):
        get_llm_client(provider="groq", model_name="claude-3-5-sonnet")


@pytest.mark.asyncio
async def test_gemini_missing_usage_metadata_is_not_estimated():
    client = GeminiLLMClient(api_key="test-api-key-123", fallback_on_error=False)
    response = AsyncMock(spec=httpx.Response)
    response.status_code = 200
    response.json = lambda: {"candidates": [{"content": {"parts": [{"text": "hello"}]}}]}
    with patch("httpx.AsyncClient.post", return_value=response):
        result = await client.generate("system", "user")
    assert result.tokens_used is None


@pytest.mark.asyncio
async def test_groq_success_parses_completion_and_reported_usage():
    client = GroqLLMClient(api_key="test-groq-key", fallback_on_error=False)
    response = AsyncMock(spec=httpx.Response)
    response.status_code = 200
    response.json = lambda: {
        "choices": [{"message": {"role": "assistant", "content": "Groq answer"}}],
        "usage": {"prompt_tokens": 12, "completion_tokens": 8, "total_tokens": 20},
    }
    with patch("httpx.AsyncClient.post", return_value=response) as post:
        result = await client.generate("system prompt", "user prompt", 0.2, 300)

    assert result.text == "Groq answer"
    assert result.provider == "groq"
    assert result.model == "openai/gpt-oss-120b"
    assert result.is_fallback is False
    assert result.tokens_used == 20
    args, kwargs = post.call_args
    assert args[0] == GroqLLMClient.GROQ_API_ENDPOINT
    assert kwargs["json"] == {
        "model": "openai/gpt-oss-120b",
        "messages": [
            {"role": "system", "content": "system prompt"},
            {"role": "user", "content": "user prompt"},
        ],
        "temperature": 0.2,
        "max_tokens": 300,
    }
    assert kwargs["headers"]["Authorization"] == "Bearer test-groq-key"


@pytest.mark.asyncio
async def test_groq_strict_structured_output_is_sent_and_rejection_does_not_fallback():
    client = GroqLLMClient(api_key="test-groq-key", fallback_on_error=True)
    response_format = {
        "type": "json_schema",
        "json_schema": {
            "name": "example",
            "strict": True,
            "schema": {
                "type": "object",
                "properties": {"answer": {"type": "string"}},
                "required": ["answer"],
                "additionalProperties": False,
            },
        },
    }
    response = AsyncMock(spec=httpx.Response)
    response.status_code = 400

    with patch("httpx.AsyncClient.post", return_value=response) as post:
        with pytest.raises(LLMStructuredOutputError, match="rejected the structured-output request"):
            await client.generate("system", "user", response_format=response_format)

    assert post.call_args.kwargs["json"]["response_format"] == response_format


@pytest.mark.asyncio
async def test_groq_unsupported_model_rejects_strict_schema_before_api_call():
    client = GroqLLMClient(
        api_key="test-groq-key", model_name="some-unsupported-model", fallback_on_error=True,
    )
    with patch("httpx.AsyncClient.post") as post:
        with pytest.raises(LLMStructuredOutputError, match="does not support"):
            await client.generate(
                "system", "user", response_format={"type": "json_schema"}
            )
    post.assert_not_called()


def test_groq_settings_read_environment_variables(monkeypatch):
    from app.core.config import Settings

    monkeypatch.setenv("GROQ_API_KEY", "environment-groq-key")
    monkeypatch.setenv("GROQ_MODEL", "environment-model")
    config = Settings(_env_file=None)
    assert config.groq_api_key == "environment-groq-key"
    assert config.groq_model == "environment-model"


@pytest.mark.asyncio
async def test_groq_missing_api_key_fallback_and_disabled(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "groq_api_key", None)
    client = GroqLLMClient(fallback_on_error=True)
    result = await client.generate("system", "user")
    assert result.is_fallback is True
    assert result.raw_error == "MISSING_GROQ_API_KEY"
    assert result.tokens_used is None

    client = GroqLLMClient(fallback_on_error=False)
    with pytest.raises(LLMConfigurationError, match="Groq API key is not configured"):
        await client.generate("system", "user")


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("status_code", "expected_error"),
    [(401, LLMAuthenticationError), (429, LLMRateLimitError)],
)
async def test_groq_api_errors_fallback_or_raise(status_code, expected_error):
    client = GroqLLMClient(api_key="test-groq-key", fallback_on_error=True)
    response = AsyncMock(spec=httpx.Response)
    response.status_code = status_code
    with patch("httpx.AsyncClient.post", return_value=response):
        result = await client.generate("system", "user")
    assert result.is_fallback is True
    assert expected_error.__name__ in result.raw_error

    client = GroqLLMClient(api_key="test-groq-key", fallback_on_error=False)
    with patch("httpx.AsyncClient.post", return_value=response):
        with pytest.raises(expected_error):
            await client.generate("system", "user")


@pytest.mark.asyncio
async def test_groq_network_failure_fallback_or_raise_without_key_exposure():
    api_key = "test-groq-secret"
    client = GroqLLMClient(api_key=api_key, fallback_on_error=True)
    with patch("httpx.AsyncClient.post", side_effect=httpx.ConnectTimeout("timed out")):
        result = await client.generate("system", "user")
    assert result.is_fallback is True
    assert "ConnectTimeout" in result.raw_error
    assert api_key not in result.raw_error

    client = GroqLLMClient(api_key=api_key, fallback_on_error=False)
    with patch("httpx.AsyncClient.post", side_effect=httpx.ConnectTimeout("timed out")):
        with pytest.raises(LLMNetworkError):
            await client.generate("system", "user")


def test_groq_provider_factory_selection(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "groq_api_key", "factory-key")
    monkeypatch.setattr(settings, "groq_model", "configured-groq-model")
    client = get_llm_client(provider="groq")
    assert isinstance(client, GroqLLMClient)
    assert client.api_key == "factory-key"
    assert client.model_name == "configured-groq-model"
    assert isinstance(get_llm_client(provider="mock_fallback"), DeterministicFallbackEngine)
