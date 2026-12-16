"""
IntelliFlow Backend — Workflow Orchestration Tests
"""

import asyncio
import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.agents.base import BaseAgent
from app.agents.planner import PlannerAgent
from app.agents.researcher import ResearcherAgent
from app.agents.analyst import AnalystAgent
from app.agents.writer import WriterAgent
from app.agents.reviewer import ReviewerAgent
from app.db.models import ArtifactRecord, WorkflowRecord
from app.db.session import init_db
from app.models.agent import AgentExecutionResult, AgentRole, AgentState
from app.models.workflow import WorkflowStatus
from app.orchestration.engine import WorkflowEngine, _failure_diagnostics
from app.services.llm import DeterministicFallbackEngine, GroqLLMClient
from app.services.llm.fallback_engine import LLMResponse


@pytest.fixture
async def test_session_factory():
    """Create an isolated, in-memory SQLite database sessionmaker for testing."""
    test_engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        echo=False,
        future=True,
    )
    await init_db(target_engine=test_engine)

    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )

    yield session_factory
    await test_engine.dispose()


@pytest.fixture
def sample_goal() -> str:
    return "Research the impact of artificial intelligence on education and prepare a structured report."


@pytest.mark.asyncio
async def test_successful_five_agent_execution_order(sample_goal: str, test_session_factory):
    """Verify that all five agents execute in the exact required order."""
    call_order = []

    class OrderTrackingAgent(BaseAgent):
        def __init__(self, role, name, codename):
            super().__init__(role, name, codename, "Testing", role.value)

        async def _run(self, context):
            call_order.append(self.role.value)
            if self.role == AgentRole.WRITER:
                return AgentExecutionResult(
                    role=self.role,
                    status=AgentState.COMPLETED,
                    summary="Drafted report",
                    output_text="# Report\n## 1. Executive Summary\nContent\n## 2. Findings\nContent\n## 3. Insights\nContent\n## 4. Recommendations\nContent",
                    data={"sections": [{"heading": "1. Executive Summary", "content": "Text", "contributorRole": "writer", "status": "drafted"}]},
                    tokens_used=100,
                )
            if self.role == AgentRole.REVIEWER:
                return AgentExecutionResult(
                    role=self.role,
                    status=AgentState.COMPLETED,
                    summary="Approved",
                    output_text="Audit OK",
                    data={"is_approved": True, "confidence_score": 100.0, "checks": {"goal_alignment": True}},
                    tokens_used=50,
                )
            return AgentExecutionResult(
                role=self.role,
                status=AgentState.COMPLETED,
                summary=f"Done {self.role.value}",
                output_text="Content",
                data={},
                tokens_used=75,
            )

    engine = WorkflowEngine(
        planner=OrderTrackingAgent(AgentRole.PLANNER, "Architect", "PL-01"),
        researcher=OrderTrackingAgent(AgentRole.RESEARCHER, "Scout", "RS-02"),
        analyst=OrderTrackingAgent(AgentRole.ANALYST, "Synthesizer", "AN-03"),
        writer=OrderTrackingAgent(AgentRole.WRITER, "Scribe", "WR-04"),
        reviewer=OrderTrackingAgent(AgentRole.REVIEWER, "Validator", "RV-05"),
        session_factory=test_session_factory,
    )

    resp = await engine.run(sample_goal, workflow_id="wf-order-test", persist=False)

    assert call_order == ["planner", "researcher", "analyst", "writer", "reviewer"]
    assert resp.status == WorkflowStatus.COMPLETED
    assert resp.total_tokens == (75 * 3) + 100 + 50  # 375 tokens exactly


@pytest.mark.asyncio
async def test_context_and_output_propagation(sample_goal: str, test_session_factory):
    """Verify that actual outputs from prior stages propagate to downstream stages."""
    observed_contexts = {}

    class ContextInspectingAgent(BaseAgent):
        def __init__(self, role, name, codename):
            super().__init__(role, name, codename, "Inspect", role.value)

        async def _run(self, context):
            observed_contexts[self.role.value] = dict(context)
            if self.role == AgentRole.PLANNER:
                return AgentExecutionResult(
                    role=self.role,
                    status=AgentState.COMPLETED,
                    summary="Plan created",
                    output_text="Plan",
                    data={"subtasks": ["task1", "task2"]},
                    tokens_used=50,
                )
            elif self.role == AgentRole.RESEARCHER:
                return AgentExecutionResult(
                    role=self.role,
                    status=AgentState.COMPLETED,
                    summary="Research collected",
                    output_text="Findings",
                    data={"findings": ["finding1"]},
                    tokens_used=60,
                )
            elif self.role == AgentRole.ANALYST:
                return AgentExecutionResult(
                    role=self.role,
                    status=AgentState.COMPLETED,
                    summary="Analysis compiled",
                    output_text="Metrics",
                    data={"metrics": [{"dimension": "latency"}]},
                    tokens_used=70,
                )
            elif self.role == AgentRole.WRITER:
                return AgentExecutionResult(
                    role=self.role,
                    status=AgentState.COMPLETED,
                    summary="Report written",
                    output_text="# Full Report",
                    data={"sections": [], "title": "Report Title"},
                    tokens_used=80,
                )
            else:
                return AgentExecutionResult(
                    role=self.role,
                    status=AgentState.COMPLETED,
                    summary="Audit complete",
                    output_text="Audit OK",
                    data={"is_approved": True, "confidence_score": 90.0},
                    tokens_used=30,
                )

    engine = WorkflowEngine(
        planner=ContextInspectingAgent(AgentRole.PLANNER, "Architect", "PL-01"),
        researcher=ContextInspectingAgent(AgentRole.RESEARCHER, "Scout", "RS-02"),
        analyst=ContextInspectingAgent(AgentRole.ANALYST, "Synthesizer", "AN-03"),
        writer=ContextInspectingAgent(AgentRole.WRITER, "Scribe", "WR-04"),
        reviewer=ContextInspectingAgent(AgentRole.REVIEWER, "Validator", "RV-05"),
        session_factory=test_session_factory,
    )

    await engine.run(sample_goal, persist=False, model_name="gemini-requested-test")

    # 1. Researcher received Planner's subtasks
    assert "plan_data" in observed_contexts["researcher"]
    assert observed_contexts["researcher"]["plan_data"]["subtasks"] == ["task1", "task2"]
    assert "plan_result" in observed_contexts["researcher"]
    assert observed_contexts["planner"]["model_name"] == "gemini-requested-test"
    assert observed_contexts["reviewer"]["model_name"] == "gemini-requested-test"

    # 2. Analyst received Researcher's findings
    assert "research_data" in observed_contexts["analyst"]
    assert observed_contexts["analyst"]["research_data"]["findings"] == ["finding1"]
    assert observed_contexts["analyst"]["research_result"]["data"]["findings"] == ["finding1"]

    # 3. Writer received Plan, Research, and Analysis
    assert "analysis_data" in observed_contexts["writer"]
    assert "research_data" in observed_contexts["writer"]
    assert "analysis_result" in observed_contexts["writer"]

    # 4. Reviewer received compiled report text
    assert observed_contexts["reviewer"]["report_text"] == "# Full Report"
    assert observed_contexts["reviewer"]["writer_result"]["output_text"] == "# Full Report"


def test_workflow_engine_explicit_mock_provider_injects_separate_clients():
    engine = WorkflowEngine(provider="mock_fallback")
    agents = (engine.planner, engine.researcher, engine.analyst, engine.writer, engine.reviewer)
    clients = [agent.llm_client for agent in agents]
    assert all(isinstance(client, DeterministicFallbackEngine) for client in clients)
    assert len({id(client) for client in clients}) == 5


def test_workflow_engine_preserves_custom_agent_when_provider_is_supplied():
    custom_planner = PlannerAgent()
    engine = WorkflowEngine(provider="mock_fallback", planner=custom_planner)
    assert engine.planner is custom_planner
    assert engine.researcher.llm_client.provider_name == "mock_fallback"


def test_workflow_engine_omitted_provider_uses_settings_provider(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "llm_provider", "groq")
    monkeypatch.setattr(settings, "groq_api_key", "test-only-key")
    engine = WorkflowEngine()
    assert engine.provider is None
    assert isinstance(engine.planner.llm_client, GroqLLMClient)


@pytest.mark.asyncio
async def test_five_agent_pipeline_completes_with_valid_mocked_outputs_and_tracks_provenance():
    class StaticLLM:
        def __init__(self, text, provider="groq"):
            self.text = text
            self.provider = provider

        async def generate(self, *args, **kwargs):
            return LLMResponse(self.text, "test-model", self.provider, False, 5)

    planner = PlannerAgent(StaticLLM(
        '{"subtasks":[{"phase":1,"title":"Research","target_agent":"researcher","objective":"Review supplied evidence"}]}'
    ))
    researcher = ResearcherAgent()
    analyst = AnalystAgent(StaticLLM(
        '{"insights":[{"text":"No findings were supplied.","kind":"limitation","finding_ids":[]}],"metrics":[]}'
    ))
    writer = WriterAgent(StaticLLM(
        '{"title":"Limited report","sections":['
        '{"heading":"Summary","content":"No evidence was supplied.","evidence_ids":[],"source_ids":[],"is_limitation":true},'
        '{"heading":"Findings","content":"No findings are available.","evidence_ids":[],"source_ids":[],"is_limitation":true},'
        '{"heading":"Analysis","content":"No analysis can be supported.","evidence_ids":[],"source_ids":[],"is_limitation":true},'
        '{"heading":"Limitations","content":"No search provider is configured. No external research was performed.","evidence_ids":[],"source_ids":[],"is_limitation":true}]}'
    ))
    reviewer = ReviewerAgent(StaticLLM('{"flags":[],"potential_unsupported_claims":[]}'))
    engine = WorkflowEngine(planner=planner, researcher=researcher, analyst=analyst, writer=writer, reviewer=reviewer)

    result = await engine.run("Investigate a topic", persist=False)

    assert result.status == WorkflowStatus.COMPLETED
    assert all(member.state == AgentState.COMPLETED for member in result.agents.values())
    assert len(result.draft_artifact.sections) == 4
    assert "No external research was performed" in result.draft_artifact.sections[-1].content
    assert result.agents["reviewer"].state == AgentState.COMPLETED
    stage_metadata = {
        event.agent_role.value: event.meta
        for event in result.activity_events
        if event.meta and "provider" in event.meta
    }
    assert stage_metadata["planner"]["provider"] == "groq"
    assert stage_metadata["researcher"]["provider"] == "unknown"
    assert stage_metadata["analyst"]["provider"] == "groq"
    assert result.activity_events[-1].type.value == "system"


@pytest.mark.asyncio
async def test_invalid_planner_output_propagates_failure_and_stops_pipeline():
    class InvalidLLM:
        async def generate(self, *args, **kwargs):
            return LLMResponse("not valid JSON", "test-model", "gemini", False, None)

    engine = WorkflowEngine(planner=PlannerAgent(InvalidLLM()))
    result = await engine.run("Plan a task", persist=False)

    assert result.status == WorkflowStatus.FAILED
    assert result.active_stage == "Failed at planner"
    assert result.agents["planner"].state == AgentState.FAILED
    assert result.agents["researcher"].state == AgentState.WAITING
    failed_event = result.activity_events[-1]
    assert failed_event.meta["provider"] == "gemini"
    assert failed_event.meta["is_fallback"] == 0
    assert failed_event.diagnostics["error_code"] == "INVALID_JSON"
    assert "line" in failed_event.diagnostics["validation_details"]
    assert result.agents["planner"].output_snippet is None


@pytest.mark.asyncio
async def test_schema_validation_details_survive_failure_event():
    class InvalidSchemaLLM:
        async def generate(self, *args, **kwargs):
            return LLMResponse('{"subtasks":[]}', "test-model", "groq", False, 2)

    result = await WorkflowEngine(planner=PlannerAgent(InvalidSchemaLLM())).run(
        "Plan a task", persist=False,
    )
    failed_event = result.activity_events[-1]
    assert result.status == WorkflowStatus.FAILED
    assert failed_event.diagnostics["error_code"] == "SCHEMA_VALIDATION_ERROR"
    assert "subtasks" in failed_event.diagnostics["validation_details"]


@pytest.mark.asyncio
async def test_invalid_writer_references_are_visible_as_sanitized_diagnostics():
    class StaticLLM:
        def __init__(self, text):
            self.text = text

        async def generate(self, *args, **kwargs):
            return LLMResponse(self.text, "test-model", "groq", False, 3)

    source = {"id": "S1", "text": "The response time was 99ms."}
    engine = WorkflowEngine(
        planner=PlannerAgent(StaticLLM(
            '{"subtasks":[{"phase":1,"title":"Research","target_agent":"researcher","objective":"Review source"}]}'
        )),
        researcher=ResearcherAgent(StaticLLM(
            '{"findings":[{"claim":"The response time was 99ms.","source_id":"S1"}]}'
        )),
        analyst=AnalystAgent(StaticLLM('{"insights":[],"metrics":[]}')),
        writer=WriterAgent(StaticLLM(
            '{"title":"Report","sections":[{"heading":"Authorization: Bearer test-secret",'
            '"content":"Unknown reference claim",'
            '"evidence_ids":["F404"],"source_ids":["S404"]}]}'
        )),
        reviewer=ReviewerAgent(StaticLLM('{"flags":[],"potential_unsupported_claims":[]}')),
    )
    result = await engine.run("Summarize a source", persist=False, sources=[source])

    assert result.status == WorkflowStatus.FAILED
    failed_event = result.activity_events[-1]
    assert failed_event.diagnostics["error_code"] == "UNSUPPORTED_REPORT_REFERENCE"
    assert failed_event.diagnostics["invalid_sections"][0]["reason"] == (
        "one or more evidence references have no linked source_id"
    )
    assert "test-secret" not in str(failed_event.diagnostics)
    assert "[REDACTED]" in failed_event.diagnostics["invalid_sections"][0]["heading"]
    assert "Unknown reference claim" not in str(failed_event.diagnostics)


def test_writer_claim_diagnostics_preserve_specific_terms_and_redact_credentials():
    failed = AgentExecutionResult(
        role=AgentRole.WRITER,
        status=AgentState.FAILED,
        summary="Unsupported report reference",
        output_text="full raw model response must not be copied",
        data={"invalid_sections": [{
            "heading": "Analysis",
            "reason": "unreferenced section contains unsupported concrete claims",
            "unsupported_claims": ["name:Groq", "api_key=test-secret", "quantity:2024"],
        }]},
    )

    diagnostics = _failure_diagnostics(failed)

    assert diagnostics["invalid_sections"][0]["unsupported_claims"] == [
        "name:Groq", "api_key=[REDACTED]", "quantity:2024",
    ]
    assert "full raw model response" not in str(diagnostics)


@pytest.mark.asyncio
async def test_supplied_sources_flow_through_all_agents_with_traceable_references():
    class StaticLLM:
        def __init__(self, text):
            self.text = text

        async def generate(self, *args, **kwargs):
            return LLMResponse(self.text, "test-model", "groq", False, 6)

    source = {
        "id": "S-01",
        "title": "Latency study",
        "url": "https://example.test/latency",
        "text": "The measured response time was 99ms.",
        "publisher": "Example Lab",
    }
    engine = WorkflowEngine(
        planner=PlannerAgent(StaticLLM(
            '{"subtasks":[{"phase":1,"title":"Review source","target_agent":"researcher","objective":"Extract supported response time"}]}'
        )),
        researcher=ResearcherAgent(StaticLLM(
            '{"findings":[{"claim":"The measured response time was 99ms.","source_id":"S-01"}],"sources":[]}'
        )),
        analyst=AnalystAgent(StaticLLM(
            '{"insights":[{"text":"Response time was 99ms.","kind":"evidence_based","finding_ids":["F001"]}],'
            '"metrics":[{"dimension":"response time","value":"99ms","finding_id":"F001"}]}'
        )),
        writer=WriterAgent(StaticLLM(
            '{"title":"Latency report","sections":['
            '{"heading":"Summary","content":"Response time was 99ms.","evidence_ids":["F001"],"source_ids":["S-01"],"is_limitation":false},'
            '{"heading":"Findings","content":"The measured response time was 99ms.","evidence_ids":["F001"],"source_ids":["S-01"],"is_limitation":false},'
            '{"heading":"Analysis","content":"Response time was 99ms.","evidence_ids":["F001"],"source_ids":["S-01"],"is_limitation":false},'
            '{"heading":"Limitations","content":"Only the supplied source was considered. No external research was performed.","evidence_ids":[],"source_ids":[],"is_limitation":true}]}'
        )),
        reviewer=ReviewerAgent(StaticLLM('{"flags":[],"potential_unsupported_claims":[]}')),
    )

    result = await engine.run("Summarize the response time", persist=False, sources=[source])

    assert result.status == WorkflowStatus.COMPLETED
    assert result.draft_artifact.sections[0].content.endswith("Sources: S-01.")
    stage_metadata = {
        event.agent_role.value: event.meta
        for event in result.activity_events
        if event.meta and "provider" in event.meta
    }
    assert {meta["provider"] for meta in stage_metadata.values()} == {"groq"}
    assert all(meta["is_fallback"] == 0 for meta in stage_metadata.values())
    assert result.agents["reviewer"].state == AgentState.COMPLETED


@pytest.mark.asyncio
async def test_pipeline_writer_completes_when_researcher_returns_no_search_fallback():
    class StaticLLM:
        def __init__(self, text, provider="groq", fallback=False):
            self.text = text
            self.provider = provider
            self.fallback = fallback

        async def generate(self, *args, **kwargs):
            return LLMResponse(self.text, "test-model", self.provider, self.fallback, 4)

    writer_payload = ('{"title":"Conceptual workflow outline","sections":['
        '{"heading":"Summary","content":"Conceptual overview: proposed phases coordinate agents analyzing and reviewing tasks, strengths, and dependencies without external verification.","is_limitation":false},'
        '{"heading":"Research Availability","content":"No source-linked findings are available; no external research was performed.","is_limitation":true},'
        '{"heading":"Analysis","content":"Proposed analysis: conceptual phases help agents review tasks and identify strengths and gaps without claiming verified results.","is_limitation":false},'
        '{"heading":"Limitations","content":"No external research was performed, so no verified findings or factual conclusions are available.","is_limitation":true}]}')
    engine = WorkflowEngine(
        planner=PlannerAgent(StaticLLM(
            '{"subtasks":[{"phase":1,"title":"Research","target_agent":"researcher","objective":"Review available sources"}]}'
        )),
        researcher=ResearcherAgent(),
        analyst=AnalystAgent(StaticLLM('{"insights":[],"metrics":[]}')),
        writer=WriterAgent(StaticLLM(writer_payload)),
        reviewer=ReviewerAgent(StaticLLM('{"flags":[],"potential_unsupported_claims":[]}')),
    )

    result = await engine.run(
        "Outline a workflow for coordinating agents across phases and tasks.", persist=False,
    )

    assert result.status == WorkflowStatus.COMPLETED
    assert result.agents["researcher"].state == AgentState.COMPLETED
    assert result.agents["writer"].state == AgentState.COMPLETED
    assert result.agents["reviewer"].state == AgentState.COMPLETED
    assert len(result.draft_artifact.sections) == 4
    assert result.draft_artifact.sections[0].heading == "Summary"
    assert result.draft_artifact.sections[1].heading == "Research Availability"
    assert "No external research was performed" in result.draft_artifact.sections[-1].content
    researcher_event = next(
        event for event in result.activity_events
        if event.agent_role.value == "researcher" and event.meta
    )
    assert researcher_event.meta["is_fallback"] == 1
    assert researcher_event.meta["provider"] == "unknown"


@pytest.mark.asyncio
async def test_full_pipeline_with_real_agents_and_persistence(sample_goal: str, test_session_factory):
    """Verify end-to-end execution with real agents, deterministic fallback, and SQLite persistence."""
    engine = WorkflowEngine(
        planner=PlannerAgent(),
        researcher=ResearcherAgent(),
        analyst=AnalystAgent(),
        writer=WriterAgent(),
        reviewer=ReviewerAgent(),
        session_factory=test_session_factory,
    )

    wf_id = "wf-persistence-e2e"
    resp = await engine.run(sample_goal, workflow_id=wf_id, persist=True)

    # 1. Assert response structure
    assert resp.id == wf_id
    assert resp.status == WorkflowStatus.COMPLETED
    assert resp.confidence_score < 70.0
    assert resp.total_tokens == 0
    assert len(resp.draft_artifact.sections) >= 1
    assert len(resp.activity_events) >= 6

    # 2. Assert all 5 agents are completed
    for role in ("planner", "researcher", "analyst", "writer", "reviewer"):
        assert resp.agents[role].state == AgentState.COMPLETED
        assert resp.agents[role].tokens_processed == 0

    # 3. Assert database records were persisted
    async with test_session_factory() as session:
        stmt = select(WorkflowRecord).where(WorkflowRecord.id == wf_id)
        db_res = await session.execute(stmt)
        record = db_res.scalar_one_or_none()

        assert record is not None
        assert record.id == wf_id
        assert record.status == "completed"
        assert record.total_tokens == resp.total_tokens
        assert record.confidence_score == resp.confidence_score

        # Query linked artifact
        stmt_art = select(ArtifactRecord).where(ArtifactRecord.workflow_id == wf_id)
        art_res = await session.execute(stmt_art)
        art_record = art_res.scalar_one_or_none()

        assert art_record is not None
        assert art_record.workflow_id == wf_id
        assert len(art_record.sections_json) >= 1
        assert art_record.verified_status == "pending"


@pytest.mark.asyncio
async def test_reviewer_flagged_status_remains_visible(sample_goal: str, test_session_factory):
    """Verify that a reviewer flag or non-approved status remains visible in output."""
    class FlaggingReviewer(BaseAgent):
        def __init__(self):
            super().__init__(AgentRole.REVIEWER, "Validator", "RV-05", "Audit", "reviewer")

        async def _run(self, context):
            return AgentExecutionResult(
                role=self.role,
                status=AgentState.COMPLETED,
                summary="Audit FLAGGED (2/4 checks passed)",
                output_text="Audit notes: Missing citations",
                data={
                    "is_approved": False,
                    "confidence_score": 50.0,
                    "flags": ["Missing citations", "Unsupported quantitative claims"],
                },
                tokens_used=40,
            )

    engine = WorkflowEngine(
        planner=PlannerAgent(),
        researcher=ResearcherAgent(),
        analyst=AnalystAgent(),
        writer=WriterAgent(),
        reviewer=FlaggingReviewer(),
        session_factory=test_session_factory,
    )

    resp = await engine.run(sample_goal, persist=False)

    assert resp.status == WorkflowStatus.COMPLETED
    assert resp.confidence_score == 50.0
    # The flag event is recorded in the activity stream
    assert any("Flagged" in e.message for e in resp.activity_events)


@pytest.mark.asyncio
async def test_agent_failure_stops_pipeline(sample_goal: str, test_session_factory):
    """Verify that an agent failure halts execution and records the failed stage."""
    class FailingResearcher(BaseAgent):
        def __init__(self):
            super().__init__(AgentRole.RESEARCHER, "Scout", "RS-02", "Crawler", "researcher")

        async def _run(self, context):
            return AgentExecutionResult(
                role=self.role,
                status=AgentState.FAILED,
                summary="Remote context unreachable",
                output_text="Connection refused",
                provenance="error",
                tokens_used=10,
            )

    engine = WorkflowEngine(
        planner=PlannerAgent(),
        researcher=FailingResearcher(),
        analyst=AnalystAgent(),
        writer=WriterAgent(),
        reviewer=ReviewerAgent(),
        session_factory=test_session_factory,
    )

    resp = await engine.run(sample_goal, workflow_id="wf-fail-test", persist=True)

    assert resp.status == WorkflowStatus.FAILED
    assert "Failed at researcher" in resp.active_stage
    assert resp.agents["researcher"].state == AgentState.FAILED
    # Downstream agents were NOT executed
    assert resp.agents["analyst"].state == AgentState.WAITING
    assert resp.agents["writer"].state == AgentState.WAITING
    assert resp.agents["reviewer"].state == AgentState.WAITING


@pytest.mark.asyncio
async def test_workflow_execution_timeout(sample_goal: str, test_session_factory):
    """Verify workflow enforces timeout without unhandled crashes."""
    class HangingPlanner(BaseAgent):
        def __init__(self):
            super().__init__(AgentRole.PLANNER, "Architect", "PL-01", "Plan", "planner")

        async def _run(self, context):
            await asyncio.sleep(2.0)
            return AgentExecutionResult(
                role=self.role,
                status=AgentState.COMPLETED,
                summary="Done",
                output_text="Done",
            )

    engine = WorkflowEngine(
        planner=HangingPlanner(),
        researcher=ResearcherAgent(),
        analyst=AnalystAgent(),
        writer=WriterAgent(),
        reviewer=ReviewerAgent(),
        session_factory=test_session_factory,
        timeout_seconds=0.1,  # 100ms timeout
    )

    resp = await engine.run(sample_goal, persist=False)

    assert resp.status == WorkflowStatus.FAILED
    assert "Timed Out" in resp.active_stage
    assert any("timed out" in e.message.lower() for e in resp.activity_events)


@pytest.mark.asyncio
async def test_empty_goal_prompt_rejected(test_session_factory):
    """Verify empty goal prompt is rejected with FAILED status and 0 tokens."""
    engine = WorkflowEngine(session_factory=test_session_factory)
    resp = await engine.run("", persist=False)

    assert resp.status == WorkflowStatus.FAILED
    assert resp.total_tokens == 0
    assert "empty" in resp.objective.lower()


@pytest.mark.asyncio
async def test_subtask_routing_and_data_transfer_across_all_five_agents(test_session_factory):
    """Verify Planner routes assigned_subtasks to each specialist and data flows across all 5 stages."""
    from app.agents.structured import LLMResponse as _Unused  # noqa: F401
    from app.services.llm import BaseLLMClient

    seen_prompts: dict[str, str] = {}

    class InspectingLLM(BaseLLMClient):
        provider_name = "groq"
        model_name = "openai/gpt-oss-120b"
        supports_strict_json_schema = True

        async def generate(self, system_prompt, user_prompt, temperature=0.7, max_tokens=2048, response_format=None):
            if '"subtasks" array' in system_prompt:
                seen_prompts["planner"] = user_prompt
                return LLMResponse(
                    '{"subtasks":['
                    '{"phase":1,"title":"Gather sources","target_agent":"researcher","objective":"Inspect supplied evidence"},'
                    '{"phase":2,"title":"Synthesize metrics","target_agent":"analyst","objective":"Extract verified metrics"},'
                    '{"phase":3,"title":"Draft deliverable","target_agent":"writer","objective":"Compose cited brief"},'
                    '{"phase":4,"title":"Verify consistency","target_agent":"reviewer","objective":"Audit claims"}'
                    ']}',
                    "test-model",
                    "groq",
                    False,
                    20,
                )
            if "Use only the supplied source records" in system_prompt:
                seen_prompts["researcher"] = user_prompt
                return LLMResponse(
                    '{"findings":[{"claim":"Latency measured at 42ms under load","source_id":"SRC-1"}]}',
                    "test-model",
                    "groq",
                    False,
                    25,
                )
            if '"insights" and "metrics"' in system_prompt:
                seen_prompts["analyst"] = user_prompt
                return LLMResponse(
                    '{"insights":[{"text":"Latency measured at 42ms under load","kind":"evidence_based","finding_ids":["F001"]}],'
                    '"metrics":[{"dimension":"latency","value":"42ms","finding_id":"F001"}]}',
                    "test-model",
                    "groq",
                    False,
                    25,
                )
            if "Write a coherent JSON report" in system_prompt:
                seen_prompts["writer"] = user_prompt
                return LLMResponse(
                    '{"title":"System Latency Report","sections":['
                    '{"heading":"Summary","content":"Latency measured at 42ms under load.","contributor_role":"writer","evidence_ids":["F001"],"source_ids":["SRC-1"],"is_limitation":false},'
                    '{"heading":"Findings","content":"Latency measured at 42ms under load.","contributor_role":"researcher","evidence_ids":["F001"],"source_ids":["SRC-1"],"is_limitation":false},'
                    '{"heading":"Analysis","content":"Latency measured at 42ms under load.","contributor_role":"analyst","evidence_ids":["F001"],"source_ids":["SRC-1"],"is_limitation":false},'
                    '{"heading":"Limitations","content":"No external research was performed; only the supplied source record is available.","contributor_role":"writer","evidence_ids":[],"source_ids":[],"is_limitation":true}'
                    ']}',
                    "test-model",
                    "groq",
                    False,
                    30,
                )
            seen_prompts["reviewer"] = user_prompt
            return LLMResponse(
                '{"flags":[],"potential_unsupported_claims":[]}',
                "test-model",
                "groq",
                False,
                15,
            )

    llm = InspectingLLM()
    engine = WorkflowEngine(
        planner=PlannerAgent(llm),
        researcher=ResearcherAgent(llm),
        analyst=AnalystAgent(llm),
        writer=WriterAgent(llm),
        reviewer=ReviewerAgent(llm),
        session_factory=test_session_factory,
    )

    resp = await engine.run(
        "Evaluate backend latency",
        persist=True,
        sources=[{"id": "SRC-1", "title": "Bench", "text": "Latency measured at 42ms under load"}],
    )

    assert resp.status == WorkflowStatus.COMPLETED
    assert resp.total_tokens == 115
    assert "Gather sources" in seen_prompts["researcher"]
    assert "F001" in seen_prompts["analyst"]
    assert "Synthesize metrics" in seen_prompts["analyst"]
    assert "Latency measured at 42ms" in seen_prompts["writer"]
    assert "Draft deliverable" in seen_prompts["writer"]
    assert "Verify consistency" in seen_prompts["reviewer"]
    assert len(resp.draft_artifact.sections) == 4


@pytest.mark.asyncio
async def test_planner_malformed_or_invalid_target_agent_halts_workflow(test_session_factory):
    """Verify Planner schema failure stops the pipeline before downstream agents run."""
    class BadPlannerLLM:
        async def generate(self, *args, **kwargs):
            return LLMResponse(
                '{"subtasks":[{"phase":1,"title":"Self-assign","target_agent":"planner","objective":"Invalid"}]}',
                "test-model",
                "groq",
                False,
                10,
            )

    engine = WorkflowEngine(
        planner=PlannerAgent(BadPlannerLLM()),
        researcher=ResearcherAgent(),
        analyst=AnalystAgent(),
        writer=WriterAgent(),
        reviewer=ReviewerAgent(),
        session_factory=test_session_factory,
    )

    resp = await engine.run("Study architecture", persist=True)
    assert resp.status == WorkflowStatus.FAILED
    assert resp.active_stage == "Failed at planner"
    assert resp.agents["planner"].state == AgentState.FAILED
    assert "SCHEMA_VALIDATION_ERROR" in resp.agents["planner"].state_description
    assert "target_agent" in resp.agents["planner"].state_description
    assert resp.agents["researcher"].state == AgentState.WAITING
    assert resp.agents["writer"].state == AgentState.WAITING
