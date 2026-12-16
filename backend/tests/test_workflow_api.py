"""
IntelliFlow Backend — Workflow REST API Integration Tests
"""

import pytest
from unittest.mock import AsyncMock
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.logging import sanitize_log_detail
from app.main import _safe_database_target, app, create_app


@pytest.fixture
def client():
    """TestClient fixture with application lifespan context."""
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id="00000000-0000-0000-0000-000000000001")
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def test_health_endpoint_still_works(client: TestClient):
    """Verify that the health check endpoint remains functional."""
    resp = client.get("/api/v1/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_create_workflow_empty_prompt_validation(client: TestClient):
    """Verify that empty or whitespace-only goal prompts are rejected with HTTP 422."""
    resp_empty = client.post("/api/v1/workflows", json={"goalPrompt": ""})
    assert resp_empty.status_code == 422

    resp_spaces = client.post("/api/v1/workflows", json={"goalPrompt": "     "})
    assert resp_spaces.status_code == 422
    assert "empty or whitespace" in resp_spaces.json()["detail"].lower()


def test_create_workflow_success(client: TestClient):
    """Verify successful end-to-end workflow creation and execution."""
    payload = {
        "goalPrompt": "Research the impact of artificial intelligence on education and prepare a structured report.",
        "executionMode": "autonomous",
        "model": "gemini-1.5-flash",
    }
    resp = client.post("/api/v1/workflows", json=payload)
    assert resp.status_code == 201
    data = resp.json()

    # Core response fields
    assert "id" in data
    assert data["id"].startswith("wf-")
    assert data["status"] == "completed"
    assert data["activeStage"] == "Mission Completed"
    assert data["totalTokens"] == 0
    assert data["confidenceScore"] < 70.0

    # Draft artifact
    artifact = data["draftArtifact"]
    assert "sections" in artifact
    assert len(artifact["sections"]) >= 1

    # Agents map
    agents = data["agents"]
    assert "planner" in agents
    assert "researcher" in agents
    assert "analyst" in agents
    assert "writer" in agents
    assert "reviewer" in agents

    # Activity events stream
    events = data["activityEvents"]
    assert len(events) >= 6


def test_get_workflow_by_id(client: TestClient):
    """Verify retrieving a persisted workflow execution record by its ID."""
    # Create workflow first
    create_resp = client.post(
        "/api/v1/workflows",
        json={"goalPrompt": "Analyze distributed database consensus protocols"},
    )
    assert create_resp.status_code == 201
    wf_id = create_resp.json()["id"]

    # Query back
    get_resp = client.get(f"/api/v1/workflows/{wf_id}")
    assert get_resp.status_code == 200
    data = get_resp.json()

    assert data["id"] == wf_id
    assert "consensus" in data["objective"].lower()
    assert data["status"] == "completed"
    assert len(data["draftArtifact"]["sections"]) >= 1


def test_get_workflow_not_found(client: TestClient):
    """Verify HTTP 404 is returned when requesting a non-existent workflow ID."""
    resp = client.get("/api/v1/workflows/wf-nonexistent-id-999")
    assert resp.status_code == 404
    assert "not found" in resp.json()["detail"].lower()


def test_get_workflow_artifacts(client: TestClient):
    """Verify retrieving artifacts associated with an executed workflow."""
    create_resp = client.post(
        "/api/v1/workflows",
        json={"goalPrompt": "Benchmark vector database indexing algorithms"},
    )
    wf_id = create_resp.json()["id"]

    # Retrieve artifacts
    art_resp = client.get(f"/api/v1/workflows/{wf_id}/artifacts")
    assert art_resp.status_code == 200
    art_data = art_resp.json()

    assert art_data["workflowId"] == wf_id
    assert art_data["count"] == 1
    artifact = art_data["artifacts"][0]
    assert artifact["workflowId"] == wf_id
    assert len(artifact["sections"]) >= 1
    assert len(artifact["markdownContent"]) > 10


def test_get_artifacts_for_unknown_workflow(client: TestClient):
    """Verify HTTP 404 is returned when retrieving artifacts for a non-existent workflow."""
    resp = client.get("/api/v1/workflows/wf-unknown-artifacts/artifacts")
    assert resp.status_code == 404


def test_synthetic_fallback_never_marked_verified(client: TestClient):
    """Verify synthetic fallback output is NEVER marked 'verified' even with 100% confidence."""
    create_resp = client.post(
        "/api/v1/workflows",
        json={"goalPrompt": "Investigate renewable energy grid load balancing"},
    )
    assert create_resp.status_code == 201
    wf_id = create_resp.json()["id"]

    # Check artifact verifiedStatus
    art_resp = client.get(f"/api/v1/workflows/{wf_id}/artifacts")
    artifact = art_resp.json()["artifacts"][0]

    # In fallback mode, content must remain pending/drafted, NOT verified
    assert artifact["verifiedStatus"] == "pending"
    assert create_resp.json()["confidenceScore"] < 70

    # In draft artifact sections, status must remain drafted
    for section in artifact["sections"]:
        assert section["status"] == "drafted"


def test_provenance_and_reviewer_flags_visible(client: TestClient):
    """Verify provenance notices and reviewer audit notes are preserved in responses."""
    create_resp = client.post(
        "/api/v1/workflows",
        json={"goalPrompt": "Evaluate quantum computing encryption standards"},
    )
    data = create_resp.json()

    # Activity events must capture fallback/provenance notices
    event_messages = [e["message"] for e in data["activityEvents"]]
    assert any("Provenance:" in msg or "Mission completed" in msg for msg in event_messages)
    agent_events = [e for e in data["activityEvents"] if e.get("meta") and "provenance" in e["meta"]]
    assert len(agent_events) == 5
    assert all(e["meta"]["is_fallback"] == 1 for e in agent_events)


def test_list_recent_workflows(client: TestClient):
    """Verify listing recent workflows returns persisted executions."""
    resp = client.get("/api/v1/workflows?limit=5")
    assert resp.status_code == 200
    items = resp.json()
    assert isinstance(items, list)
    assert len(items) >= 1
    assert "goalPrompt" in items[0]


def test_workflow_list_limit_is_bounded(client: TestClient):
    response = client.get("/api/v1/workflows?limit=101")
    assert response.status_code == 422


def test_workflow_overload_returns_safe_retry_response(client: TestClient, monkeypatch):
    limiter = app.state.workflow_limiter
    monkeypatch.setattr(limiter, "try_acquire", AsyncMock(return_value=False))
    response = client.post("/api/v1/workflows", json={"goalPrompt": "Queued task"})
    assert response.status_code == 503
    assert response.headers["retry-after"] == "1"
    assert response.json()["detail"] == "Workflow capacity is currently full. Retry shortly."


def test_invalid_live_model_override_is_rejected_before_execution(client: TestClient, monkeypatch):
    monkeypatch.setattr(settings, "llm_provider", "groq")
    monkeypatch.setattr(settings, "groq_model", "openai/gpt-oss-120b")
    response = client.post(
        "/api/v1/workflows",
        json={"goalPrompt": "Check model validation", "model": "claude-3-5-sonnet"},
    )
    assert response.status_code == 422
    assert "not the configured model" in response.json()["detail"]


def test_workflow_prompt_is_not_written_to_api_logs(client: TestClient, caplog):
    prompt = "prompt-secret-marker-7f9d"
    response = client.post("/api/v1/workflows", json={"goalPrompt": prompt})
    assert response.status_code == 201
    assert prompt not in caplog.text


def test_database_logging_target_omits_credentials_and_database_name():
    target = _safe_database_target(
        "postgresql+asyncpg://pilot-user:top-secret@db.example.test:5432/customer_records"
    )
    assert target == "postgresql://db.example.test"
    assert "top-secret" not in target
    assert "customer_records" not in target


def test_exception_log_sanitizer_removes_database_credentials_and_provider_keys(monkeypatch):
    monkeypatch.setattr(settings, "groq_api_key", "groq-secret-value")
    detail = sanitize_log_detail(
        "connect failed at postgresql://pilot:db-secret@db.example.test/run "
        "with key groq-secret-value and Authorization: Bearer token-value"
    )
    assert "db-secret" not in detail
    assert "groq-secret-value" not in detail
    assert "token-value" not in detail
    assert "[REDACTED_DATABASE_URL]" in detail


def test_cors_is_restricted_to_required_methods_and_headers():
    options = next(middleware.kwargs for middleware in app.user_middleware if middleware.cls.__name__ == "CORSMiddleware")
    assert options["allow_origins"] == settings.cors_origins
    assert options["allow_methods"] == ["GET", "POST"]
    assert options["allow_headers"] == ["Content-Type", "Authorization"]
    assert options["allow_credentials"] is False


def test_production_settings_require_explicit_non_local_cors_origins():
    from pydantic import ValidationError
    from app.core.config import Settings

    with pytest.raises(ValidationError, match="Production requires"):
        Settings(_env_file=None, app_env="production")
    with pytest.raises(ValidationError, match="HTTPS CORS origins"):
        Settings(
            _env_file=None,
            app_env="production",
            cors_origins=["http://pilot.example.test"],
        )
    with pytest.raises(ValidationError, match="PostgreSQL DATABASE_URL"):
        Settings(
            _env_file=None,
            app_env="production",
            cors_origins=["https://pilot.example.test"],
        )
    production = Settings(
        _env_file=None,
        app_env="production",
        cors_origins=["https://pilot.example.test"],
        database_url="postgresql+asyncpg://pilot:encoded-password@pooler.example.test:5432/postgres",
    )
    assert production.cors_origins == ["https://pilot.example.test"]


def test_fastapi_debug_is_disabled_for_production_configuration(monkeypatch):
    monkeypatch.setattr(settings, "app_env", "production")
    monkeypatch.setattr(settings, "app_debug", True)
    assert create_app().debug is False


def test_cors_headers_support_frontend_origins(client: TestClient):
    """Verify CORS middleware allows both localhost and 127.0.0.1 frontend origins."""
    for origin in ["http://localhost:3000", "http://127.0.0.1:3000"]:
        resp = client.options(
            "/api/v1/workflows",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Authorization,Content-Type",
            },
        )
        assert resp.status_code == 200
        assert resp.headers.get("access-control-allow-origin") == origin
        assert "authorization" in resp.headers.get("access-control-allow-headers", "").lower()


def test_failed_workflow_retrieval_status_remains_failed(client: TestClient):
    """Verify that a failed workflow maintains its 'failed' status and failure stage when retrieved via API."""
    import asyncio
    import uuid
    from app.db.models import WorkflowRecord
    from app.db.session import async_session_factory

    fail_id = f"wf-failed-{uuid.uuid4().hex[:8]}"

    async def seed_failed():
        async with async_session_factory() as session:
            record = WorkflowRecord(
                id=fail_id,
                user_id="00000000-0000-0000-0000-000000000001",
                title="Failed Workflow Task",
                goal_prompt="Attempting unreachable pipeline task",
                status="failed",
                active_stage="Failed at researcher: Connection timed out",
                elapsed_time="00m 02s",
                total_tokens=150,
                confidence_score=0.0,
            )
            session.add(record)
            await session.commit()

    asyncio.run(seed_failed())

    resp = client.get(f"/api/v1/workflows/{fail_id}")
    assert resp.status_code == 200
    data = resp.json()
    assert data["id"] == fail_id
    assert data["status"] == "failed"
    assert "Failed at researcher" in data["activeStage"]


def test_user_cannot_read_another_users_workflow_or_artifact(client: TestClient):
    user_a = "00000000-0000-0000-0000-000000000001"
    user_b = "00000000-0000-0000-0000-000000000002"
    created = client.post(
        "/api/v1/workflows",
        json={"goalPrompt": "Private ownership regression", "userId": user_b},
    )
    assert created.status_code == 201
    workflow_id = created.json()["id"]

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=user_b)
    assert client.get(f"/api/v1/workflows/{workflow_id}").status_code == 404
    assert client.get(f"/api/v1/workflows/{workflow_id}/artifacts").status_code == 404
    listed_ids = {row["id"] for row in client.get("/api/v1/workflows").json()}
    assert workflow_id not in listed_ids

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=user_a)
    async def load_owner():
        from sqlalchemy import select
        from app.db.models import ArtifactRecord, WorkflowRecord
        from app.db.session import async_session_factory
        async with async_session_factory() as session:
            record = await session.scalar(select(WorkflowRecord).where(WorkflowRecord.id == workflow_id))
            artifact = await session.scalar(select(ArtifactRecord).where(ArtifactRecord.workflow_id == workflow_id))
            return record.user_id, artifact.user_id
    import asyncio
    assert asyncio.run(load_owner()) == (user_a, user_a)


def test_intent_router_and_chat_endpoint_routing(client: TestClient):
    """Verify simple queries route directly while comparisons and proposals invoke the 5-agent workflow."""
    from app.services.intent_router import classify_chat_intent

    # Direct routes
    assert classify_chat_intent("hii").route == "direct_chat"
    assert classify_chat_intent("Explain what IntelliFlow is in 5 simple bullet points.").route == "direct_chat"
    assert classify_chat_intent("Explain RAG in simple words.").route == "direct_chat"

    # Complex / workflow routes
    assert classify_chat_intent(
        "Compare RAG and fine-tuning in terms of architecture, cost, latency, and suitable use cases."
    ).route == "workflow"
    assert classify_chat_intent(
        "Create a professional project proposal for an AI productivity platform."
    ).route == "workflow"
    assert classify_chat_intent("Explain RAG in simple words.", execution_mode="step-by-step").route == "workflow"

    # Live FastAPI endpoint: simple query -> direct_chat (no 5-agent workflow created)
    direct_resp = client.post(
        "/api/v1/chat",
        json={"message": "Explain what IntelliFlow is in 5 simple bullet points.", "executionMode": "autonomous"},
    )
    assert direct_resp.status_code == 200
    direct_data = direct_resp.json()
    assert direct_data["mode"] == "direct_chat"
    assert direct_data["workflow"] is None
    assert len(direct_data["reply"]) > 20
    assert "Explain what IntelliFlow is in 5 simple bullet points." in direct_data["reply"]

    # Live FastAPI endpoint: complex comparison -> workflow + persisted artifact
    wf_resp = client.post(
        "/api/v1/chat",
        json={
            "message": "Compare RAG and fine-tuning in terms of architecture, cost, latency, and suitable use cases.",
            "executionMode": "autonomous",
        },
    )
    assert wf_resp.status_code == 200
    wf_data = wf_resp.json()
    assert wf_data["mode"] == "workflow"
    assert wf_data["workflow"] is not None
    assert wf_data["workflow"]["status"] == "completed"
    assert len(wf_data["artifacts"]) == 1


def test_direct_chat_slow_response_and_provider_error_handling(client: TestClient, monkeypatch):
    """Verify slow valid direct responses succeed, while 429, timeout, and network errors surface cleanly."""
    import asyncio
    from app.api.v1 import chat as chat_api
    from app.services.llm.fallback_engine import LLMResponse

    class SlowSuccessLLM:
        async def generate(self, *args, **kwargs):
            await asyncio.sleep(0.05)
            return LLMResponse(
                text="- RAG retrieves relevant context before generating.\n- This reduces hallucinations.",
                model="test-groq",
                provider="groq",
                is_fallback=False,
                tokens_used=42,
            )

    monkeypatch.setattr(chat_api, "get_llm_client", lambda model_name=None: SlowSuccessLLM())
    slow_resp = client.post(
        "/api/v1/chat",
        json={"message": "Explain RAG in simple words.", "executionMode": "autonomous"},
    )
    assert slow_resp.status_code == 200
    slow_data = slow_resp.json()
    assert slow_data["mode"] == "direct_chat"
    assert slow_data["workflow"] is None
    assert "RAG retrieves relevant context" in slow_data["reply"]
    assert slow_data["tokensUsed"] == 42

    # HTTP 429 from provider
    class RateLimitedLLM:
        async def generate(self, *args, **kwargs):
            return LLMResponse(
                text="OFFLINE FALLBACK",
                model="test-groq",
                provider="mock_fallback",
                is_fallback=True,
                raw_error="LLMRateLimitError: Groq rate limit exceeded (HTTP 429)",
            )

    monkeypatch.setattr(chat_api, "get_llm_client", lambda model_name=None: RateLimitedLLM())
    rate_resp = client.post("/api/v1/chat", json={"message": "Explain RAG in simple words."})
    assert rate_resp.status_code == 429
    assert "rate limit" in rate_resp.json()["detail"].lower()

    # Timeout from provider -> HTTP 504
    class TimedOutLLM:
        async def generate(self, *args, **kwargs):
            return LLMResponse(
                text="OFFLINE FALLBACK",
                model="test-groq",
                provider="mock_fallback",
                is_fallback=True,
                raw_error="ReadTimeout: Request timed out",
            )

    monkeypatch.setattr(chat_api, "get_llm_client", lambda model_name=None: TimedOutLLM())
    timeout_resp = client.post("/api/v1/chat", json={"message": "Explain RAG in simple words."})
    assert timeout_resp.status_code == 504
    assert "timed out" in timeout_resp.json()["detail"].lower()

    # Connection error from provider -> HTTP 503
    class DisconnectedLLM:
        async def generate(self, *args, **kwargs):
            return LLMResponse(
                text="OFFLINE FALLBACK",
                model="test-groq",
                provider="mock_fallback",
                is_fallback=True,
                raw_error="ConnectError: Connection refused",
            )

    monkeypatch.setattr(chat_api, "get_llm_client", lambda model_name=None: DisconnectedLLM())
    conn_resp = client.post("/api/v1/chat", json={"message": "Explain RAG in simple words."})
    assert conn_resp.status_code == 503
    assert "connection" in conn_resp.json()["detail"].lower()


def test_direct_chat_and_workflow_history_persistence_activity_and_user_isolation(client: TestClient, monkeypatch):
    """End-to-end test of Direct Chat persistence, Activity Log deduplication, cancel/fail history, and user isolation."""
    from app.api.v1 import chat as chat_api
    from app.services.llm.fallback_engine import LLMResponse

    user_a = "00000000-0000-0000-0000-000000000001"
    user_b = "00000000-0000-0000-0000-000000000002"
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=user_a)

    # Seed a legacy pre-existing workflow directly via POST /api/v1/workflows
    legacy_wf = client.post("/api/v1/workflows", json={"goalPrompt": "Legacy research task"})
    assert legacy_wf.status_code == 201
    legacy_wf_id = legacy_wf.json()["id"]

    class DirectReplyLLM:
        async def generate(self, *args, **kwargs):
            return LLMResponse(
                text="I can help answer questions, explain concepts, and run 5-agent workflows.",
                model="test-groq",
                provider="groq",
                is_fallback=False,
                tokens_used=28,
            )

    monkeypatch.setattr(chat_api, "get_llm_client", lambda model_name=None: DirectReplyLLM())

    wf_count_before = len(client.get("/api/v1/workflows").json())

    # 1. Direct Chat prompt creates persisted conversation + user & assistant messages + activity record (NO fake workflow)
    dc_resp = client.post(
        "/api/v1/chat",
        json={"message": "Hi, what can you do?", "executionMode": "autonomous"},
    )
    assert dc_resp.status_code == 200
    dc_data = dc_resp.json()
    conv_id = dc_data["conversationId"]
    assert dc_data["mode"] == "direct_chat"
    assert dc_data["workflow"] is None
    assert len(client.get("/api/v1/workflows").json()) == wf_count_before

    # 2. Restoring conversation returns exact user prompt & assistant response
    conv_detail = client.get(f"/api/v1/chat/conversations/{conv_id}")
    assert conv_detail.status_code == 200
    msgs = conv_detail.json()["messages"]
    assert [m["role"] for m in msgs] == ["user", "assistant"]
    assert msgs[0]["content"] == "Hi, what can you do?"
    assert "5-agent workflows" in msgs[1]["content"]
    assert msgs[1]["executionMode"] == "direct_chat"

    # 3. Workflow request inside same conversation creates WorkflowRecord + ArtifactRecord + linked message
    wf_chat_resp = client.post(
        "/api/v1/chat",
        json={
            "message": "Compare RAG and fine-tuning in terms of architecture, cost, latency, and suitable use cases.",
            "executionMode": "autonomous",
            "conversationId": conv_id,
        },
    )
    assert wf_chat_resp.status_code == 200
    wf_id = wf_chat_resp.json()["workflow"]["id"]
    assert len(wf_chat_resp.json()["artifacts"]) == 1

    # 4. Cancelled request records status='cancelled' (never 'completed')
    cancel_resp = client.post(
        "/api/v1/chat/cancelled",
        json={
            "message": "Explain OAuth2 PKCE",
            "executionMode": "autonomous",
            "conversationId": conv_id,
        },
    )
    assert cancel_resp.status_code == 201

    # 5. Failed Direct Chat (provider 429) persists failed assistant message & failed activity
    class FailingLLM:
        async def generate(self, *args, **kwargs):
            return LLMResponse(
                text="OFFLINE",
                model="test-groq",
                provider="mock_fallback",
                is_fallback=True,
                raw_error="LLMRateLimitError: Groq rate limit exceeded (HTTP 429)",
            )

    monkeypatch.setattr(chat_api, "get_llm_client", lambda model_name=None: FailingLLM())
    fail_resp = client.post(
        "/api/v1/chat",
        json={"message": "Explain WebSockets", "conversationId": conv_id},
    )
    assert fail_resp.status_code == 429

    # 6. Activity Log contains Direct Chat, Workflow, Cancelled, Failed, and Legacy workflow with ZERO duplicates
    act_resp = client.get("/api/v1/activity")
    assert act_resp.status_code == 200
    activities = act_resp.json()
    act_ids = [a["id"] for a in activities]
    assert len(act_ids) == len(set(act_ids))
    wf_entries = [a for a in activities if a.get("workflowId") == wf_id]
    assert len(wf_entries) == 1
    assert any(a["workflowId"] == legacy_wf_id for a in activities)
    assert any(a["executionType"] == "direct_chat" and a["status"] == "completed" for a in activities)
    assert any(a["status"] == "cancelled" for a in activities)
    assert any(a["status"] == "failed" and a["executionType"] == "direct_chat" for a in activities)

    # 7. User B cannot see User A's conversations, activity feed, or workflows
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(id=user_b)
    assert client.get("/api/v1/chat/conversations").json() == []
    assert client.get(f"/api/v1/chat/conversations/{conv_id}").status_code == 404
    assert client.post("/api/v1/chat", json={"message": "hi", "conversationId": conv_id}).status_code == 404
    assert client.get("/api/v1/activity").json() == []
    assert client.get(f"/api/v1/workflows/{wf_id}").status_code == 404
