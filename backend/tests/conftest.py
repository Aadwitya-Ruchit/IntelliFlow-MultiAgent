"""Keep tests offline by default regardless of a developer's local .env provider."""

import os
import tempfile

import pytest
from sqlalchemy.engine import URL

_test_database_dir = tempfile.TemporaryDirectory(prefix="intelliflow-test-db-")
_test_database_path = os.path.join(_test_database_dir.name, "test.db")
os.environ["APP_ENV"] = "test"
os.environ["APP_DEBUG"] = "true"
os.environ["CORS_ORIGINS"] = '["http://localhost:3000", "http://127.0.0.1:3000"]'
os.environ["DATABASE_URL"] = URL.create(
    "sqlite+aiosqlite", database=_test_database_path
).render_as_string(hide_password=False)
os.environ["SUPABASE_URL"] = ""
os.environ["LLM_PROVIDER"] = "mock_fallback"

from app.core.config import settings  # noqa: E402
from app.services.llm.fallback_engine import LLMResponse  # noqa: E402


@pytest.fixture(autouse=True)
def default_tests_to_mock_provider(monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "mock_fallback")

    class StructuredOfflineLLM:
        """Valid, conservative agent payloads for workflow tests; never performs HTTP calls."""

        provider_name = "mock_fallback"

        async def generate(self, system_prompt, user_prompt, **kwargs):
            if '"subtasks" array' in system_prompt:
                text = '{"subtasks":[{"phase":1,"title":"Review supplied context","target_agent":"researcher","objective":"Use only available evidence"}]}'
            elif '"insights" and "metrics"' in system_prompt:
                text = '{"insights":[],"metrics":[]}'
            elif "Write a coherent JSON report" in system_prompt:
                text = '{"title":"Evidence limited report","sections":['
                text += '{"heading":"Summary","content":"No evidence was supplied.","evidence_ids":[],"source_ids":[],"is_limitation":true},'
                text += '{"heading":"Findings","content":"No source-linked findings are available.","evidence_ids":[],"source_ids":[],"is_limitation":true},'
                text += '{"heading":"Analysis","content":"No evidence-based analysis is available.","evidence_ids":[],"source_ids":[],"is_limitation":true},'
                text += '{"heading":"Limitations","content":"No search provider is configured. No external research was performed.","evidence_ids":[],"source_ids":[],"is_limitation":true}]}'
            elif '"potential_unsupported_claims"' in system_prompt:
                text = '{"flags":[],"potential_unsupported_claims":[]}'
            elif "IntelliFlow AI Assistant" in system_prompt:
                text = f"Offline direct response for: {user_prompt.strip()}"
            else:
                text = ""
            return LLMResponse(text, "test-offline", self.provider_name, True, None)

    from app.agents import base as agent_base

    configured_client_factory = agent_base.get_llm_client

    def offline_client_factory(provider=None, **kwargs):
        if (provider or settings.llm_provider) == "mock_fallback":
            return StructuredOfflineLLM()
        return configured_client_factory(provider=provider, **kwargs)

    monkeypatch.setattr(agent_base, "get_llm_client", offline_client_factory)
