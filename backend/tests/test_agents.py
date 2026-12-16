"""
IntelliFlow Backend — Agent Implementation & Validation Tests
"""

import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from app.agents.structured import writer_response_format
from app.services.llm.fallback_engine import LLMResponse

from app.agents import (
    PlannerAgent,
    ResearcherAgent,
    AnalystAgent,
    WriterAgent,
    ReviewerAgent,
)
from app.models.agent import AgentRole, AgentState
from app.services.llm.client import GroqLLMClient


class StaticLLM:
    def __init__(self, text, is_fallback=False, provider="groq"):
        self.text = text
        self.is_fallback = is_fallback
        self.provider = provider

    async def generate(self, *args, **kwargs):
        return LLMResponse(self.text, "test-model", self.provider, self.is_fallback, 7)


@pytest.fixture
def sample_goal() -> str:
    return "Research the impact of artificial intelligence on education and prepare a structured report."


@pytest.mark.asyncio
async def test_agent_instantiation():
    """Verify that all five specialized agents instantiate with their correct roles and metadata."""
    planner = PlannerAgent()
    researcher = ResearcherAgent()
    analyst = AnalystAgent()
    writer = WriterAgent()
    reviewer = ReviewerAgent()

    assert planner.role == AgentRole.PLANNER
    assert planner.name == "Architect"
    assert planner.codename == "PL-01"

    assert researcher.role == AgentRole.RESEARCHER
    assert researcher.name == "Scout"
    assert researcher.codename == "RS-02"

    assert analyst.role == AgentRole.ANALYST
    assert analyst.name == "Synthesizer"
    assert analyst.codename == "AN-03"

    assert writer.role == AgentRole.WRITER
    assert writer.name == "Scribe"
    assert writer.codename == "WR-04"

    assert reviewer.role == AgentRole.REVIEWER
    assert reviewer.name == "Validator"
    assert reviewer.codename == "RV-05"


@pytest.mark.asyncio
async def test_planner_agent_execution(sample_goal: str):
    """Verify PlannerAgent breaks down the user goal into structured subtasks."""
    planner = PlannerAgent(StaticLLM('{"subtasks":[{"phase":1,"title":"Research","target_agent":"researcher","objective":"Review supplied sources"}]}'))
    res = await planner.execute({"goal_prompt": sample_goal})

    assert res.role == AgentRole.PLANNER
    assert res.status == AgentState.COMPLETED
    assert len(res.output_text) > 50
    assert res.latency_ms >= 0
    assert "subtasks" in res.data
    assert res.data["subtasks"][0]["phase"] == 1
    assert res.data["structured_output_valid"] is True
    assert res.provider == "groq"
    assert res.provenance == "groq_api"


@pytest.mark.asyncio
async def test_researcher_agent_execution(sample_goal: str):
    """Verify ResearcherAgent produces findings with clearly labeled provenance."""
    researcher = ResearcherAgent()
    res = await researcher.execute({"goal_prompt": sample_goal})

    assert res.role == AgentRole.RESEARCHER
    assert res.status == AgentState.COMPLETED
    assert len(res.output_text) > 50
    assert "findings" in res.data
    assert res.data["findings_count"] == 0
    assert res.provenance == "no_search_provider_configured"
    assert res.data["search_configured"] is False
    assert res.data["external_research_performed"] is False
    assert "No external research was performed" in res.data["limitation"]


@pytest.mark.asyncio
async def test_analyst_agent_execution(sample_goal: str):
    """Verify AnalystAgent constructs comparative matrix without crashing."""
    analyst = AnalystAgent(StaticLLM('{"insights":[],"metrics":[]}'))
    res = await analyst.execute({
        "goal_prompt": sample_goal,
        "research_data": {"findings_count": 4},
    })

    assert res.role == AgentRole.ANALYST
    assert res.status == AgentState.COMPLETED
    assert len(res.output_text) > 50
    assert "metrics" in res.data
    assert res.data["dimensions_evaluated"] == 0
    assert res.data["metrics"] == []
    assert res.data["insights"] == []


@pytest.mark.asyncio
async def test_writer_agent_execution(sample_goal: str):
    """Verify WriterAgent compiles structured Markdown with typed TaskSections."""
    writer = WriterAgent(StaticLLM(
        '{"title":"Limited report","sections":['
        '{"heading":"Summary","content":"No evidence was provided.","contributor_role":"writer","evidence_ids":[],"source_ids":[],"is_limitation":true},'
        '{"heading":"Findings","content":"No findings are available.","contributor_role":"researcher","evidence_ids":[],"source_ids":[],"is_limitation":true},'
        '{"heading":"Analysis","content":"No evidence-bound analysis is possible.","contributor_role":"analyst","evidence_ids":[],"source_ids":[],"is_limitation":true},'
        '{"heading":"Limitations","content":"External research is not configured.","contributor_role":"writer","evidence_ids":[],"source_ids":[],"is_limitation":true}]}', is_fallback=True))
    res = await writer.execute({
        "goal_prompt": sample_goal,
        "research_data": {"findings_count": 4},
        "analysis_data": {"dimensions_evaluated": 4},
    })

    assert res.role == AgentRole.WRITER
    assert res.status == AgentState.COMPLETED
    assert len(res.output_text) > 10
    assert "sections" in res.data
    assert len(res.data["sections"]) >= 1
    assert "markdown_full" in res.data

    assert all(section["content"] for section in res.data["sections"])


@pytest.mark.asyncio
async def test_reviewer_never_verifies_fallback_report(sample_goal: str):
    """Fallback output cannot be certified, regardless of report appearance."""
    writer = WriterAgent(StaticLLM(
        '{"title":"Limited report","sections":['
        '{"heading":"Summary","content":"No evidence was provided.","evidence_ids":[],"source_ids":[],"is_limitation":true},'
        '{"heading":"Findings","content":"No findings are available.","evidence_ids":[],"source_ids":[],"is_limitation":true},'
        '{"heading":"Analysis","content":"No evidence is available.","evidence_ids":[],"source_ids":[],"is_limitation":true},'
        '{"heading":"Limitations","content":"External research is not configured.","evidence_ids":[],"source_ids":[],"is_limitation":true}]}',
        is_fallback=True,
    ))
    writer_res = await writer.execute({"goal_prompt": sample_goal})

    reviewer = ReviewerAgent(StaticLLM('{"checks":{"sources_available":true,"independent_verification_available":true},"flags":[],"is_approved":true}'))
    res = await reviewer.execute({
        "goal_prompt": sample_goal,
        "report_text": writer_res.output_text,
        "writer_data": writer_res.data,
        "writer_result": writer_res.model_dump(),
    })

    assert res.role == AgentRole.REVIEWER
    assert res.status == AgentState.COMPLETED
    assert res.data["is_approved"] is False
    assert res.data["confidence_score"] < 70.0
    assert res.data["checks"]["fallback_absent"] is False
    assert res.data["checks"]["independent_verification_available"] is False


@pytest.mark.asyncio
async def test_reviewer_agent_detects_incomplete_report():
    """Verify ReviewerAgent detects and flags missing sections in flawed input."""
    flawed_report = "# Short Note\nThis is just a quick unformatted comment."

    reviewer = ReviewerAgent(StaticLLM('{"flags":[],"potential_unsupported_claims":[]}'))
    res = await reviewer.execute({
        "goal_prompt": "Research quantum cryptography",
        "report_text": flawed_report,
    })

    assert res.role == AgentRole.REVIEWER
    assert res.status == AgentState.COMPLETED
    assert res.data["is_approved"] is False
    assert res.data["checks"]["required_sections"] is False
    assert len(res.data["flags"]) > 0
    assert any("Missing required report sections" in f for f in res.data["flags"])


@pytest.mark.asyncio
async def test_agent_empty_goal_error_handling():
    """Verify agents handle empty goal inputs gracefully with FAILED status."""
    planner = PlannerAgent()
    res = await planner.execute({"goal_prompt": ""})

    assert res.role == AgentRole.PLANNER
    assert res.status == AgentState.FAILED
    assert "empty" in res.summary.lower()


@pytest.mark.asyncio
async def test_structured_output_parser_accepts_fenced_json_and_rejects_invalid_schema():
    valid = PlannerAgent(StaticLLM('Result:\n```json\n{"subtasks":[{"phase":1,"title":"Research","target_agent":"researcher","objective":"Gather evidence"}]}\n```'))
    result = await valid.execute({"goal_prompt": "Explore topic"})
    assert result.data["structured_output_valid"] is True
    assert result.data["subtasks"][0]["target_agent"] == "researcher"

    invalid = PlannerAgent(StaticLLM('{"subtasks":"not a list"}'))
    result = await invalid.execute({"goal_prompt": "Explore topic"})
    assert result.status == AgentState.FAILED
    assert result.data["structured_output_valid"] is False
    assert result.data["error_code"] == "SCHEMA_VALIDATION_ERROR"
    assert result.data["subtasks"] == []


@pytest.mark.parametrize("payload", [
    '{"subtasks":[]}',
    '{"subtasks":[{"phase":2,"title":"Research","target_agent":"researcher","objective":"Gather evidence"}]}',
    '{"subtasks":[{"phase":1,"title":"Research","target_agent":"planner","objective":"Gather evidence"}]}',
    '{"subtasks":[{"phase":1,"title":"Research","target_agent":"researcher","objective":"Gather evidence"},{"phase":2,"title":"Research","target_agent":"researcher","objective":"Gather evidence"},{"phase":3,"title":"Research","target_agent":"researcher","objective":"Gather evidence"}]}',
])
@pytest.mark.asyncio
async def test_planner_rejects_empty_malformed_or_duplicate_tasks(payload):
    result = await PlannerAgent(StaticLLM(payload)).execute({"goal_prompt": "Plan work"})
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "SCHEMA_VALIDATION_ERROR"
    assert result.data["validation_details"]


@pytest.mark.asyncio
async def test_invalid_json_is_a_failed_agent_result_with_details():
    result = await AnalystAgent(StaticLLM("not json")).execute({"goal_prompt": "Analyze"})
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "INVALID_JSON"
    assert "line" in result.data["validation_details"]


@pytest.mark.asyncio
async def test_analyst_discards_metrics_not_present_in_evidence():
    analyst = AnalystAgent(StaticLLM('{"insights":[{"text":"Finding f1 suggests X","kind":"evidence_based","finding_ids":["f1"]}],"metrics":[{"dimension":"latency","value":"99ms","finding_id":"f1"},{"dimension":"precision","value":"100%","finding_id":"f1"}]}'))
    result = await analyst.execute({"goal_prompt": "Analyze", "research_result": {"data": {"findings": [{"id": "f1", "claim": "latency measured at 99ms"}]}}})
    assert result.status == AgentState.FAILED
    assert result.data["metrics"] == [{"dimension": "latency", "value": "99ms", "finding_id": "f1"}]
    assert result.data["invalid_insights"][0]["text"] == "Finding f1 suggests X"
    assert len(result.data["invalid_metrics"]) == 1


@pytest.mark.asyncio
async def test_writer_discards_sections_not_quoted_from_upstream():
    writer = WriterAgent(StaticLLM('{"title":"Report","sections":[{"heading":"Finding","content":"invented claim with a source","contributor_role":"analyst","evidence_ids":[],"source_ids":[],"is_limitation":false}]}'))
    result = await writer.execute({"goal_prompt": "Analyze", "analysis_result": {"data": {"insights": ["Only supplied evidence"]}}})
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "UNSUPPORTED_REPORT_REFERENCE"
    assert result.data["sections"] == []


@pytest.mark.asyncio
async def test_writer_no_findings_or_sources_requests_honest_limitation_draft(sample_goal):
    class PromptLLM(StaticLLM):
        async def generate(self, system_prompt, user_prompt, **kwargs):
            assert "No verified findings with source records are available" in system_prompt
            assert "Do not invent research findings, metrics, sources, citations" in system_prompt
            assert "No external research was performed" in system_prompt
            return await super().generate(system_prompt, user_prompt, **kwargs)

    payload = ('{"title":"Evidence-limited draft","sections":['
        '{"heading":"Summary","content":"No evidence was supplied for the requested task.","is_limitation":true},'
        '{"heading":"Approach","content":"Proposed approach: a source review would be needed to evaluate the topic.","is_limitation":false},'
        '{"heading":"Findings","content":"No source-linked findings are available.","is_limitation":true},'
        '{"heading":"Limitations","content":"No external research was performed.","is_limitation":true}]}')
    result = await WriterAgent(PromptLLM(payload)).execute({
        "goal_prompt": sample_goal,
        "research_result": {"data": {
            "findings": [], "sources": [], "external_research_performed": False,
            "limitation": "No external research was performed.",
        }},
    })
    assert result.status == AgentState.COMPLETED, result.data
    assert result.data["evidence_available"] is False
    assert result.data["external_research_performed"] is False
    assert "No external research was performed" in result.output_text


@pytest.mark.asyncio
async def test_writer_marks_research_availability_as_limitation_and_discloses_no_search():
    payload = ('{"title":"Evidence-limited report","sections":[{"heading":"Research Availability",'
               '"content":"No external research was performed; no source-linked findings are available.",'
               '"contributor_role":"writer","evidence_ids":[],"source_ids":[],"is_limitation":true}]}')
    result = await WriterAgent(StaticLLM(payload)).execute({
        "goal_prompt": "Prepare a report",
        "research_result": {"data": {
            "findings": [], "sources": [], "external_research_performed": False,
        }},
    })
    assert result.status == AgentState.COMPLETED, result.data
    assert result.data["sections"][0]["is_limitation"] is True
    assert "No external research was performed" in result.output_text


@pytest.mark.asyncio
async def test_writer_rejects_missing_no_external_research_disclosure():
    payload = ('{"title":"Evidence-limited report","sections":[{"heading":"Limitations",'
               '"content":"No source-linked findings are available.","is_limitation":true}]}')
    result = await WriterAgent(StaticLLM(payload)).execute({
        "goal_prompt": "Prepare a report",
        "research_result": {"data": {
            "findings": [], "sources": [], "external_research_performed": False,
        }},
    })
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "MISSING_RESEARCH_DISCLOSURE"


@pytest.mark.asyncio
async def test_writer_rejects_ungrounded_one_user_quantity():
    payload = ('{"title":"Draft","sections":[{"heading":"Database Persistence (Draft)",'
               '"content":"No external research was performed. Proposed persistence design supports one user.",'
               '"is_limitation":false}]}')
    result = await WriterAgent(StaticLLM(payload)).execute({
        "goal_prompt": "Describe a draft persistence approach",
        "research_result": {"data": {
            "findings": [], "sources": [], "external_research_performed": False,
        }},
    })
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "UNSUPPORTED_REPORT_REFERENCE"
    assert "quantity:one user" in result.data["invalid_sections"][0]["unsupported_claims"]


@pytest.mark.asyncio
async def test_writer_accepts_proposed_quantity_only_when_grounded_in_validated_plan():
    payload = ('{"title":"Draft","sections":[{"heading":"Database Persistence (Draft)",'
               '"content":"No external research was performed. Proposed persistence design supports one user.",'
               '"is_limitation":false}]}')
    result = await WriterAgent(StaticLLM(payload)).execute({
        "goal_prompt": "Describe a draft persistence approach",
        "plan_result": {"data": {"subtasks": [{
            "phase": 1,
            "title": "Plan storage for one user",
            "target_agent": "writer",
            "objective": "Describe one user persistence scope as a proposal",
        }]}},
        "research_result": {"data": {
            "findings": [], "sources": [], "external_research_performed": False,
        }},
    })
    assert result.status == AgentState.COMPLETED, result.data


@pytest.mark.asyncio
async def test_writer_groq_request_uses_strict_schema_and_validates_generated_payload():
    content = ('{"title":"Evidence-limited report","sections":[{"heading":"Research Availability",'
               '"content":"No external research was performed; no source-linked findings are available.",'
               '"contributor_role":"writer","evidence_ids":[],"source_ids":[],"is_limitation":true}]}')
    mock_response = AsyncMock(spec=httpx.Response)
    mock_response.status_code = 200
    mock_response.json = lambda: {
        "choices": [{"message": {"content": content}}],
        "usage": {"total_tokens": 21},
    }
    client = GroqLLMClient(
        api_key="test-groq-key", model_name="openai/gpt-oss-120b", fallback_on_error=False,
    )
    with patch("httpx.AsyncClient.post", return_value=mock_response) as post:
        result = await WriterAgent(client).execute({
            "goal_prompt": "Prepare a report",
            "research_result": {"data": {
                "findings": [], "sources": [], "external_research_performed": False,
            }},
        })

    assert result.status == AgentState.COMPLETED, result.data
    assert result.data["structured_output_valid"] is True
    assert result.tokens_used == 21
    request_json = post.call_args.kwargs["json"]
    response_format = request_json["response_format"]
    assert response_format["type"] == "json_schema"
    assert response_format["json_schema"]["strict"] is True
    schema = response_format["json_schema"]["schema"]
    assert schema["additionalProperties"] is False
    assert schema["required"] == list(schema["properties"])
    section_schema = schema["properties"]["sections"]["items"]
    assert section_schema["additionalProperties"] is False
    assert section_schema["required"] == list(section_schema["properties"])
    assert section_schema["properties"]["contributor_role"]["enum"] == [
        "writer", "researcher", "analyst",
    ]
    assert section_schema["required"] == [
        "heading", "content", "contributor_role", "evidence_ids", "source_ids", "is_limitation",
    ]


@pytest.mark.asyncio
async def test_writer_reports_groq_structured_output_rejection_without_fallback():
    mock_response = AsyncMock(spec=httpx.Response)
    mock_response.status_code = 400
    client = GroqLLMClient(
        api_key="test-groq-key", model_name="openai/gpt-oss-120b", fallback_on_error=True,
    )
    with patch("httpx.AsyncClient.post", return_value=mock_response):
        result = await WriterAgent(client).execute({
            "goal_prompt": "Prepare a report",
            "research_result": {"data": {
                "findings": [], "sources": [], "external_research_performed": False,
            }},
        })

    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "STRUCTURED_OUTPUT_REJECTED"
    assert "HTTP 400" in result.data["validation_details"]
    assert result.is_fallback is False


@pytest.mark.asyncio
async def test_writer_research_availability_cannot_be_misclassified_as_conceptual():
    payload = ('{"title":"Availability","sections":[{"heading":"Research Availability",'
               '"content":"No external research was performed.","is_limitation":false}]}')
    result = await WriterAgent(StaticLLM(payload)).execute({
        "goal_prompt": "Prepare a report",
        "research_result": {"data": {
            "findings": [], "sources": [], "external_research_performed": False,
        }},
    })
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "UNSUPPORTED_REPORT_REFERENCE"
    assert "is_limitation=true" in result.data["invalid_sections"][0]["reason"]


def test_writer_response_format_explicitly_requires_defaulted_pydantic_fields():
    response_format = writer_response_format()
    section = response_format["json_schema"]["schema"]["properties"]["sections"]["items"]
    assert set(section["required"]) == {
        "heading", "content", "contributor_role", "evidence_ids", "source_ids", "is_limitation",
    }
    assert "default" not in str(response_format)


@pytest.mark.asyncio
async def test_writer_accepts_limitation_only_sections_without_reference_arrays():
    payload = ('{"title":"Limited","sections":[{"heading":"Limitations",'
               '"content":"No external research was performed and no findings are available.",'
               '"is_limitation":true}]}')
    result = await WriterAgent(StaticLLM(payload)).execute({
        "goal_prompt": "Write a report", "research_result": {"data": {"findings": [], "sources": []}},
    })
    assert result.status == AgentState.COMPLETED
    assert result.data["sections"][0]["evidence_ids"] == []
    assert result.data["sections"][0]["source_ids"] == []


@pytest.mark.asyncio
async def test_writer_rejects_factual_claim_disguised_as_unreferenced_limitation():
    payload = ('{"title":"Report","sections":[{"heading":"Limitations",'
               '"content":"No external research was performed. The treatment reduced mortality by 40 percent.",'
               '"is_limitation":true}]}')
    result = await WriterAgent(StaticLLM(payload)).execute({"goal_prompt": "Write"})
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "UNSUPPORTED_REPORT_REFERENCE"
    assert "unsupported concrete claims" in result.data["invalid_sections"][0]["reason"]


@pytest.mark.asyncio
async def test_writer_accepts_four_generic_limitation_and_conceptual_sections():
    payload = ('{"title":"Conceptual workflow outline","sections":['
        '{"heading":"Summary","content":"Conceptual overview: proposed phases coordinate agents analyzing and reviewing tasks, strengths, and dependencies without external verification.","is_limitation":false},'
        '{"heading":"Research Availability","content":"No source-linked findings are available; no external research was performed.","is_limitation":true},'
        '{"heading":"Analysis","content":"Analysis: Proposed phases help agents review tasks and identify strengths and gaps without claiming verified results.","is_limitation":false},'
        '{"heading":"Limitations","content":"No external research was performed, so no verified findings or factual conclusions are available.","is_limitation":true}]}')
    result = await WriterAgent(StaticLLM(payload)).execute({
        "goal_prompt": "Outline a workflow for coordinating agents across phases and tasks.",
        "plan_data": {"subtasks": [
            {"phase": 1, "title": "Analyze tasks", "objective": "Review strengths"},
            {"phase": 2, "title": "Draft approach", "objective": "Propose workflow"},
        ]},
        "research_result": {"data": {
            "findings": [], "sources": [], "external_research_performed": False,
            "limitation": "No external research was performed.",
        }},
    })
    assert result.status == AgentState.COMPLETED, result.data
    assert [section["heading"] for section in result.data["sections"]] == [
        "Summary", "Research Availability", "Analysis", "Limitations",
    ]
    assert all(not section["evidence_ids"] for section in result.data["sections"])


@pytest.mark.parametrize("claim", [
    "This proposed scenario describes a 92% increase.",
    "This proposed scenario describes results from OpenAI.",
    "This proposed scenario describes results from Groq.",
    "This proposed scenario describes events in January 2024.",
    "This proposed scenario summarizes a study that found an improvement.",
])
@pytest.mark.asyncio
async def test_writer_rejects_unsupported_concrete_or_completed_research_claims(claim):
    payload = ('{"title":"Conceptual draft","sections":[{"heading":"Proposed analysis",'
               '"content":' + json.dumps(claim) + ',"is_limitation":false}]}')
    result = await WriterAgent(StaticLLM(payload)).execute({"goal_prompt": "Propose a workflow"})
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "UNSUPPORTED_REPORT_REFERENCE"
    assert result.data["invalid_sections"][0]["unsupported_claims"]


def _writer_role_payload(role: str) -> str:
    return (
        '{"title":"Role test","sections":[{"heading":"Limitations",'
        '"content":"No evidence was supplied.","contributor_role":"'
        + role
        + '","is_limitation":true}]}'
    )


@pytest.mark.parametrize("role", ["writer", "researcher", "analyst"])
@pytest.mark.asyncio
async def test_writer_accepts_each_valid_lowercase_contributor_role(role):
    result = await WriterAgent(StaticLLM(_writer_role_payload(role))).execute({
        "goal_prompt": "Write a report",
    })
    assert result.status == AgentState.COMPLETED
    assert result.data["sections"][0]["contributor_role"] == role


@pytest.mark.parametrize("role", ["WRITER", " Researcher ", " ANALYST "])
@pytest.mark.asyncio
async def test_writer_normalizes_contributor_role_case_and_whitespace(role):
    result = await WriterAgent(StaticLLM(_writer_role_payload(role))).execute({
        "goal_prompt": "Write a report",
    })
    assert result.status == AgentState.COMPLETED
    assert result.data["sections"][0]["contributor_role"] == role.strip().lower()


@pytest.mark.asyncio
async def test_writer_rejects_unknown_contributor_role():
    result = await WriterAgent(StaticLLM(_writer_role_payload("reviewer"))).execute({
        "goal_prompt": "Write a report",
    })
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "SCHEMA_VALIDATION_ERROR"
    assert "sections.0.contributor_role" in result.data["validation_details"]


@pytest.mark.asyncio
async def test_writer_prompt_lists_exact_contributor_role_values():
    class PromptLLM(StaticLLM):
        async def generate(self, system_prompt, user_prompt, **kwargs):
            assert "writer, researcher, analyst" in system_prompt
            assert "Use only one of those three values" in system_prompt
            return await super().generate(system_prompt, user_prompt, **kwargs)

    result = await WriterAgent(PromptLLM(_writer_role_payload("writer"))).execute({
        "goal_prompt": "Write a report",
    })
    assert result.status == AgentState.COMPLETED


@pytest.mark.asyncio
async def test_researcher_rejects_claim_not_present_in_supplied_source():
    researcher = ResearcherAgent(StaticLLM('{"findings":[{"claim":"fabricated claim","source_id":"s1"}],"sources":[]}'))
    result = await researcher.execute({"goal_prompt": "Research", "sources": [{"id": "s1", "text": "Actual supplied source text."}]})
    assert result.status == AgentState.FAILED
    assert result.data["findings"] == []
    assert result.data["error_code"] == "UNSUPPORTED_FINDING"


@pytest.mark.asyncio
async def test_researcher_accepts_exact_supplied_excerpt_and_preserves_source_metadata():
    source = {"id": "s1", "url": "https://example.test/report", "title": "Study", "text": "Observed response time was 99ms."}
    researcher = ResearcherAgent(StaticLLM('{"findings":[{"claim":"Observed response time was 99ms.","source_id":"s1"}],"sources":[]}'))
    result = await researcher.execute({"goal_prompt": "Research", "sources": [source]})
    assert result.status == AgentState.COMPLETED
    assert result.data["findings"] == [{"id": "F001", "claim": "Observed response time was 99ms.", "source_id": "s1"}]
    assert result.data["sources"] == [source]
    assert result.data["research_scope"] == "supplied_context_only"
    assert result.data["external_research_performed"] is False


@pytest.mark.asyncio
async def test_researcher_invalid_json_does_not_complete():
    result = await ResearcherAgent(StaticLLM("{broken", provider="gemini")).execute({
        "goal_prompt": "Research", "sources": [{"id": "s1", "text": "A source."}],
    })
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "INVALID_JSON"
    assert result.provider == "gemini"
    assert result.provenance == "gemini_api"


@pytest.mark.asyncio
async def test_writer_invalid_json_does_not_complete():
    result = await WriterAgent(StaticLLM("{broken")).execute({"goal_prompt": "Write"})
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "INVALID_JSON"
    assert "line" in result.data["validation_details"]


@pytest.mark.asyncio
async def test_reviewer_invalid_schema_does_not_complete():
    result = await ReviewerAgent(StaticLLM('{"flags":"expected a list"}')).execute({
        "report_text": "# Summary\nText",
    })
    assert result.status == AgentState.FAILED
    assert result.data["error_code"] == "SCHEMA_VALIDATION_ERROR"


@pytest.mark.asyncio
async def test_writer_accepts_evidence_referenced_paraphrase_not_exact_quote():
    source = {"id": "s1", "url": "https://example.test/report", "text": "The measured response time was 99ms."}
    researcher_data = {
        "sources": [source],
        "findings": [{"id": "F001", "claim": "The measured response time was 99ms.", "source_id": "s1"}],
    }
    payload = '{"title":"Report","sections":[{"heading":"Analysis","content":"The source indicates response time was about 99ms.","contributor_role":"analyst","evidence_ids":["F001"],"source_ids":["s1"],"is_limitation":false}]}'
    result = await WriterAgent(StaticLLM(payload)).execute({
        "goal_prompt": "Analyze", "research_result": {"data": researcher_data},
    })
    assert result.status == AgentState.COMPLETED
    assert "about 99ms" in result.output_text
    assert "Sources: s1" in result.output_text


@pytest.mark.asyncio
async def test_reviewer_ignores_model_approval_booleans_and_blocks_unverified_report():
    payload = '{"checks":{"report_present":true,"sources_available":true,"independent_verification_available":true},"flags":[],"is_approved":true}'
    review = await ReviewerAgent(StaticLLM(payload)).execute({
        "report_text": "# Summary\nContent\n## Findings\nNo data\n## Analysis\nNone\n## Limitations\nNo verification.",
        "writer_data": {"sections": [
            {"heading": "Summary", "content": "Content", "is_limitation": True},
            {"heading": "Findings", "content": "No data", "is_limitation": True},
            {"heading": "Analysis", "content": "None", "is_limitation": True},
            {"heading": "Limitations", "content": "No verification", "is_limitation": True},
        ]},
        "research_result": {"data": {"sources": [], "findings": []}},
    })
    assert review.status == AgentState.COMPLETED
    assert review.data["is_approved"] is False
    assert review.data["checks"]["sources_available"] is False
    assert review.data["checks"]["independent_verification_available"] is False
    assert review.data["approval_reasons"]


@pytest.mark.asyncio
async def test_reviewer_rejects_unresolved_finding_and_source_references():
    report_sections = [
        {"heading": "Summary", "content": "99ms", "evidence_ids": ["F404"], "source_ids": ["S404"]},
        {"heading": "Findings", "content": "99ms", "evidence_ids": ["F404"], "source_ids": ["S404"]},
        {"heading": "Analysis", "content": "99ms", "evidence_ids": ["F404"], "source_ids": ["S404"]},
        {"heading": "Limitations", "content": "No independent verification.", "is_limitation": True},
    ]
    result = await ReviewerAgent(StaticLLM('{"flags":[],"potential_unsupported_claims":[]}')).execute({
        "report_text": "# Summary\n99ms\n## Findings\n99ms\n## Analysis\n99ms\n## Limitations\nNo independent verification.",
        "writer_data": {"sections": report_sections},
        "research_result": {"data": {"sources": [{"id": "S1"}], "findings": [{"id": "F1", "claim": "99ms", "source_id": "S1"}]}},
    })
    assert result.status == AgentState.COMPLETED
    assert result.data["checks"]["evidence_references_valid"] is False
    assert result.data["is_approved"] is False


@pytest.mark.asyncio
async def test_workforce_member_snapshot_generation():
    """Verify BaseAgent to_workforce_member generates accurate frontend representation."""
    planner = PlannerAgent()
    member = planner.to_workforce_member(
        state=AgentState.WORKING,
        state_description="Deconstructing goal into DAG",
        progress_percent=45,
        tokens_processed=320,
        latency_ms=150,
        current_thought="Evaluating sub-objectives",
    )

    assert member.id == "agent-planner"
    assert member.role == AgentRole.PLANNER
    assert member.state == AgentState.WORKING
    assert member.state_description == "Deconstructing goal into DAG"
    assert member.progress_percent == 45
    assert member.tokens_processed == 320


@pytest.mark.parametrize(
    ("raw_agent", "expected_role"),
    [
        ("Researcher", "researcher"),
        ("  RESEARCHER  ", "researcher"),
        ("Researcher Agent", "researcher"),
        ("Scout", "researcher"),
        ("RS-02", "researcher"),
        ("Analyst", "analyst"),
        ("Synthesizer", "analyst"),
        ("AN-03", "analyst"),
        ("Writer", "writer"),
        ("Scribe", "writer"),
        ("WR-04", "writer"),
        ("Reviewer", "reviewer"),
        ("Validator", "reviewer"),
        ("RV-05", "reviewer"),
    ],
)
@pytest.mark.asyncio
async def test_planner_normalizes_valid_downstream_agent_aliases(raw_agent, expected_role):
    """Explicit alias/casing normalization succeeds without coercing invalid roles."""
    payload = json.dumps({
        "subtasks": [
            {
                "phase": 1,
                "title": "Execute assigned stage",
                "target_agent": raw_agent,
                "objective": "Complete stage objective cleanly",
            }
        ]
    })
    res = await PlannerAgent(StaticLLM(payload)).execute({"goal_prompt": "Test agent alias normalization"})
    assert res.status == AgentState.COMPLETED
    assert res.data["subtasks"][0]["target_agent"] == expected_role


@pytest.mark.parametrize("bad_agent", ["planner", "Planner Agent", "coder", "unknown", "", 42])
@pytest.mark.asyncio
async def test_planner_rejects_invalid_or_coordinator_target_agent(bad_agent):
    """Invalid or self-assigned 'planner' roles fail schema validation rather than silently dropping."""
    payload = json.dumps({
        "subtasks": [
            {
                "phase": 1,
                "title": "Invalid assignment",
                "target_agent": bad_agent,
                "objective": "Should raise validation error",
            }
        ]
    })
    res = await PlannerAgent(StaticLLM(payload)).execute({"goal_prompt": "Test invalid agent assignment"})
    assert res.status == AgentState.FAILED
    assert res.data["error_code"] == "SCHEMA_VALIDATION_ERROR"
    assert "target_agent" in res.data["validation_details"]
    assert res.data["subtasks"] == []


@pytest.mark.asyncio
async def test_planner_groq_request_uses_strict_schema_and_rate_limit_surfaces_cleanly():
    """Verify Planner sends strict JSON schema on Groq and surfaces 429 cleanly instead of INVALID_JSON."""
    valid_json = json.dumps({
        "subtasks": [
            {"phase": 1, "title": "Research", "target_agent": "researcher", "objective": "Gather context"},
            {"phase": 2, "title": "Analyze", "target_agent": "analyst", "objective": "Evaluate tradeoffs"},
            {"phase": 3, "title": "Draft", "target_agent": "writer", "objective": "Write summary"},
            {"phase": 4, "title": "Audit", "target_agent": "reviewer", "objective": "Verify consistency"},
        ]
    })
    ok_response = AsyncMock(spec=httpx.Response)
    ok_response.status_code = 200
    ok_response.json = lambda: {
        "choices": [{"message": {"content": valid_json}}],
        "usage": {"total_tokens": 33},
    }
    client = GroqLLMClient(api_key="test-groq-key", model_name="openai/gpt-oss-120b", fallback_on_error=True)
    with patch("httpx.AsyncClient.post", return_value=ok_response) as post:
        res = await PlannerAgent(client).execute({"goal_prompt": "Compare architectures"})

    assert res.status == AgentState.COMPLETED
    assert len(res.data["subtasks"]) == 4
    req_json = post.call_args.kwargs["json"]
    assert req_json["response_format"]["type"] == "json_schema"
    assert req_json["response_format"]["json_schema"]["strict"] is True
    enum_roles = req_json["response_format"]["json_schema"]["schema"]["properties"]["subtasks"]["items"]["properties"]["target_agent"]["enum"]
    assert enum_roles == ["researcher", "analyst", "writer", "reviewer"]

    # Rate limit failover text must report PROVIDER_RATE_LIMIT instead of masking as INVALID_JSON
    rate_limit_resp = AsyncMock(spec=httpx.Response)
    rate_limit_resp.status_code = 429
    with patch("httpx.AsyncClient.post", return_value=rate_limit_resp):
        fail_res = await PlannerAgent(client).execute({"goal_prompt": "Compare architectures"})

    assert fail_res.status == AgentState.FAILED
    assert fail_res.data["error_code"] == "PROVIDER_RATE_LIMIT"
    assert "429" in fail_res.data["validation_details"]


@pytest.mark.asyncio
async def test_writer_source_backed_vs_invalid_reference_and_conceptual_handling():
    """Verify strict source-backed reference validation alongside conceptual source-free handling."""
    research_with_source = {
        "data": {
            "findings": [{"id": "F001", "claim": "Caching reduced p95 latency by 35ms.", "source_id": "S001"}],
            "sources": [{"id": "S001", "title": "Perf Benchmark"}],
            "external_research_performed": False,
        }
    }

    # 1. Valid source-backed references across multiple sections + Reviewer compatibility
    valid_multi_payload = json.dumps({
        "title": "Latency Caching Report",
        "sections": [
            {
                "heading": "Summary",
                "content": "Caching reduced p95 latency by 35ms.",
                "contributor_role": "writer",
                "evidence_ids": ["F001"],
                "source_ids": ["S001"],
                "is_limitation": False,
            },
            {
                "heading": "Findings",
                "content": "Observed 35ms latency drop.",
                "contributor_role": "researcher",
                "evidence_ids": ["F001"],
                "source_ids": ["S001"],
                "is_limitation": False,
            },
            {
                "heading": "Analysis",
                "content": "p95 latency improved by 35ms.",
                "contributor_role": "analyst",
                "evidence_ids": ["F001"],
                "source_ids": ["S001"],
                "is_limitation": False,
            },
            {
                "heading": "Limitations",
                "content": "No external research was performed outside the single supplied benchmark.",
                "contributor_role": "writer",
                "evidence_ids": [],
                "source_ids": [],
                "is_limitation": True,
            },
        ],
    })
    writer_res = await WriterAgent(StaticLLM(valid_multi_payload)).execute({
        "goal_prompt": "Analyze caching latency",
        "research_result": research_with_source,
    })
    assert writer_res.status == AgentState.COMPLETED
    assert len(writer_res.data["sections"]) == 4

    reviewer_res = await ReviewerAgent(StaticLLM('{"flags":[],"potential_unsupported_claims":[]}')).execute({
        "goal_prompt": "Analyze caching latency",
        "report_text": writer_res.output_text,
        "writer_result": writer_res.model_dump(),
        "research_result": research_with_source,
    })
    assert reviewer_res.status == AgentState.COMPLETED
    assert reviewer_res.data["checks"]["evidence_references_valid"] is True
    assert reviewer_res.data["checks"]["required_sections"] is True

    # 2. Unsupported reference IDs (fabricated F999/S999) MUST fail
    bad_ref_payload = json.dumps({
        "title": "Bad Ref Report",
        "sections": [{
            "heading": "Findings",
            "content": "Latency dropped.",
            "contributor_role": "writer",
            "evidence_ids": ["F999"],
            "source_ids": ["S999"],
            "is_limitation": False,
        }],
    })
    bad_ref_res = await WriterAgent(StaticLLM(bad_ref_payload)).execute({
        "goal_prompt": "Analyze caching latency",
        "research_result": research_with_source,
    })
    assert bad_ref_res.status == AgentState.FAILED
    assert bad_ref_res.data["error_code"] == "UNSUPPORTED_REPORT_REFERENCE"

    # 3. Missing references: unlinked source_id without evidence_id MUST fail
    unlinked_src_payload = json.dumps({
        "title": "Unlinked Source",
        "sections": [{
            "heading": "Summary",
            "content": "Conceptual note citing unlinked source.",
            "contributor_role": "writer",
            "evidence_ids": [],
            "source_ids": ["S001"],
            "is_limitation": False,
        }],
    })
    unlinked_res = await WriterAgent(StaticLLM(unlinked_src_payload)).execute({
        "goal_prompt": "Analyze caching latency",
        "research_result": research_with_source,
    })
    assert unlinked_res.status == AgentState.FAILED
    assert unlinked_res.data["error_code"] == "UNSUPPORTED_REPORT_REFERENCE"


@pytest.mark.asyncio
async def test_writer_accepts_empty_research_conceptual_and_expanded_limitation_wording():
    """Reproduces wf-98ce69260774 failure scenario: valid unverified/unavailable limitation wording must pass."""
    empty_research = {
        "data": {
            "findings": [],
            "sources": [],
            "external_research_performed": False,
            "limitation": "No external research was performed.",
        }
    }
    payload = json.dumps({
        "title": "Conceptual Overview",
        "sections": [
            {
                "heading": "Summary",
                "content": "Conceptual summary outlining core platform capabilities. No external research was performed.",
                "contributor_role": "writer",
                "evidence_ids": [],
                "source_ids": [],
                "is_limitation": False,
            },
            {
                "heading": "Analysis",
                "content": "Analysis is provisional and evidence is unavailable without external sources.",
                "contributor_role": "analyst",
                "evidence_ids": [],
                "source_ids": [],
                "is_limitation": True,
            },
            {
                "heading": "Limitations",
                "content": "No external research was performed; findings remain unverified.",
                "contributor_role": "writer",
                "evidence_ids": [],
                "source_ids": [],
                "is_limitation": True,
            },
        ],
    })
    res = await WriterAgent(StaticLLM(payload)).execute({
        "goal_prompt": "Explain what IntelliFlow is in 5 simple bullet points.",
        "research_result": empty_research,
    })
    assert res.status == AgentState.COMPLETED, res.data
    assert len(res.data["sections"]) == 3
