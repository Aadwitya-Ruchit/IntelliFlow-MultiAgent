"""Strict, typed payloads and parsing helpers shared by the workflow agents."""

import json
import re
from typing import Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StrictInt,
    ValidationError,
    field_validator,
    model_validator,
)

from app.models.agent import AgentExecutionResult, AgentRole, AgentState
from app.services.llm.fallback_engine import LLMResponse


VALID_EXECUTION_AGENT_ROLES = ("researcher", "analyst", "writer", "reviewer")
_TARGET_AGENT_ALIASES: dict[str, str] = {
    "researcher": "researcher",
    "researcher agent": "researcher",
    "researcher_agent": "researcher",
    "scout": "researcher",
    "rs-02": "researcher",
    "analyst": "analyst",
    "analyst agent": "analyst",
    "analyst_agent": "analyst",
    "synthesizer": "analyst",
    "an-03": "analyst",
    "writer": "writer",
    "writer agent": "writer",
    "writer_agent": "writer",
    "scribe": "writer",
    "wr-04": "writer",
    "reviewer": "reviewer",
    "reviewer agent": "reviewer",
    "reviewer_agent": "reviewer",
    "validator": "reviewer",
    "rv-05": "reviewer",
}


def normalize_target_agent(value: Any) -> Any:
    """Normalize known case/alias formatting for execution agents without coercing invalid roles."""
    if not isinstance(value, str):
        return value
    cleaned = " ".join(value.strip().casefold().split())
    return _TARGET_AGENT_ALIASES.get(cleaned, cleaned)


def subtasks_for_role(plan_data: Any, role: AgentRole | str) -> list[dict[str, Any]]:
    """Return validated plan subtasks routed to the specified execution role."""
    if not isinstance(plan_data, dict):
        return []
    subtasks = plan_data.get("subtasks", [])
    if not isinstance(subtasks, list):
        return []
    target = role.value if isinstance(role, AgentRole) else str(role).strip().casefold()
    routed: list[dict[str, Any]] = []
    for task in subtasks:
        if not isinstance(task, dict):
            continue
        if normalize_target_agent(task.get("target_agent")) == target:
            routed.append(task)
    return routed


class AgentPayload(BaseModel):
    model_config = ConfigDict(extra="allow", strict=True)


class PlannedSubtask(AgentPayload):
    phase: StrictInt = Field(ge=1)
    title: str
    target_agent: Literal["researcher", "analyst", "writer", "reviewer"]
    objective: str

    @field_validator("target_agent", mode="before")
    @classmethod
    def normalize_agent_assignment(cls, value: Any) -> Any:
        return normalize_target_agent(value)

    @field_validator("title", "objective")
    @classmethod
    def require_nonempty_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be empty")
        return value


def planner_response_format() -> dict[str, Any]:
    """Return Groq strict JSON Schema for ordered Planner subtasks."""
    subtask_properties: dict[str, Any] = {
        "phase": {"type": "integer"},
        "title": {"type": "string"},
        "target_agent": {
            "type": "string",
            "enum": list(VALID_EXECUTION_AGENT_ROLES),
        },
        "objective": {"type": "string"},
    }
    return {
        "type": "json_schema",
        "json_schema": {
            "name": "plan_payload",
            "strict": True,
            "schema": {
                "type": "object",
                "properties": {
                    "subtasks": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": subtask_properties,
                            "required": list(subtask_properties),
                            "additionalProperties": False,
                        },
                    },
                },
                "required": ["subtasks"],
                "additionalProperties": False,
            },
        },
    }


class PlanPayload(AgentPayload):
    subtasks: list[PlannedSubtask] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_phase_order_and_duplicates(self):
        phases = [task.phase for task in self.subtasks]
        if phases != list(range(1, len(phases) + 1)):
            raise ValueError("subtask phases must be unique, ordered, and start at 1")
        task_keys = [
            (task.title.casefold(), task.target_agent, task.objective.casefold())
            for task in self.subtasks
        ]
        if len(task_keys) != len(set(task_keys)):
            raise ValueError("duplicate subtasks are not allowed")
        return self


class ResearchFinding(AgentPayload):
    claim: str
    source_id: str

    @field_validator("claim", "source_id")
    @classmethod
    def require_nonempty_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be empty")
        return value


class ResearchPayload(AgentPayload):
    findings: list[ResearchFinding] = Field(default_factory=list)
    # Model-generated source records are accepted by parsing for compatibility,
    # but the researcher never treats them as provenance.
    sources: list[dict[str, Any]] = Field(default_factory=list)


class AnalysisInsight(AgentPayload):
    text: str
    kind: Literal["evidence_based", "assumption", "limitation"]
    finding_ids: list[str] = Field(default_factory=list)

    @field_validator("text")
    @classmethod
    def require_nonempty_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be empty")
        return value


class EvidenceMetric(AgentPayload):
    dimension: str
    value: str
    finding_id: str

    @field_validator("dimension", "value", "finding_id")
    @classmethod
    def require_nonempty_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be empty")
        return value


class AnalysisPayload(AgentPayload):
    insights: list[AnalysisInsight] = Field(default_factory=list)
    metrics: list[EvidenceMetric] = Field(default_factory=list)


class WriterSection(AgentPayload):
    heading: str
    content: str
    contributor_role: Literal["writer", "researcher", "analyst"] = "writer"
    evidence_ids: list[str] = Field(default_factory=list)
    source_ids: list[str] = Field(default_factory=list)
    is_limitation: bool = False

    @field_validator("contributor_role", mode="before")
    @classmethod
    def normalize_contributor_role(cls, value: Any) -> Any:
        """Normalize harmless formatting while retaining strict role semantics."""
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("heading", "content")
    @classmethod
    def require_nonempty_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be empty")
        return value


class WriterPayload(AgentPayload):
    title: str
    sections: list[WriterSection] = Field(min_length=1)

    @field_validator("title")
    @classmethod
    def require_nonempty_title(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be empty")
        return value


def writer_response_format() -> dict[str, Any]:
    """Return Groq strict JSON Schema with every defaulted field made explicit."""
    section_properties: dict[str, Any] = {
        "heading": {"type": "string"},
        "content": {"type": "string"},
        "contributor_role": {
            "type": "string",
            "enum": ["writer", "researcher", "analyst"],
        },
        "evidence_ids": {"type": "array", "items": {"type": "string"}},
        "source_ids": {"type": "array", "items": {"type": "string"}},
        "is_limitation": {"type": "boolean"},
    }
    return {
        "type": "json_schema",
        "json_schema": {
            "name": "writer_payload",
            "strict": True,
            "schema": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "sections": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": section_properties,
                            "required": list(section_properties),
                            "additionalProperties": False,
                        },
                    },
                },
                "required": ["title", "sections"],
                "additionalProperties": False,
            },
        },
    }


class ReviewPayload(AgentPayload):
    # Legacy model review fields remain parseable, but deterministic checks decide approval.
    checks: dict[str, bool] = Field(default_factory=dict)
    flags: list[str] = Field(default_factory=list)
    potential_unsupported_claims: list[str] = Field(default_factory=list)
    is_approved: bool = False


def parse_structured(text: str, schema: type[BaseModel]) -> tuple[dict[str, Any], str | None]:
    """Extract and validate JSON, tagging syntax errors separately from schema errors."""
    candidates = [text.strip()]
    candidates.extend(re.findall(r"```(?:json)?\s*(.*?)```", text, flags=re.I | re.S))
    start, end = text.find("{"), text.rfind("}")
    if 0 <= start < end:
        candidates.append(text[start:end + 1])

    saw_json = False
    json_errors: list[str] = []
    validation_errors: list[str] = []
    for candidate in dict.fromkeys(candidates):
        try:
            parsed = json.loads(candidate)
        except json.JSONDecodeError as exc:
            json_errors.append(f"line {exc.lineno}, column {exc.colno}: {exc.msg}")
            continue

        saw_json = True
        if not isinstance(parsed, dict):
            validation_errors.append("top-level JSON value must be an object")
            continue
        try:
            return schema.model_validate(parsed).model_dump(), None
        except ValidationError as exc:
            validation_errors.extend(
                f"{'.'.join(str(part) for part in error['loc'])}: {error['msg']}"
                for error in exc.errors(include_url=False)
            )

    if saw_json:
        detail = "; ".join(validation_errors) or "JSON did not match the required schema"
        return {}, f"SCHEMA_VALIDATION_ERROR: {detail}"
    detail = json_errors[-1] if json_errors else "no JSON object found"
    return {}, f"INVALID_JSON: {detail}"


def response_provenance(response: LLMResponse) -> str:
    """Report the actual provider and fallback mode without assuming Gemini."""
    if response.is_fallback:
        return "offline_fallback" if response.provider == "mock_fallback" else f"{response.provider}_fallback"
    return f"{response.provider}_api"


def failed_agent_result(
    role: AgentRole,
    response: LLMResponse,
    error_code: str,
    details: str,
) -> AgentExecutionResult:
    """Build a standard, observable failure result for invalid agent output."""
    effective_code = error_code
    effective_details = details
    if error_code == "INVALID_JSON" and response.is_fallback and response.raw_error:
        raw_err = str(response.raw_error)
        effective_code = (
            "PROVIDER_RATE_LIMIT"
            if "429" in raw_err or "RateLimit" in raw_err
            else "PROVIDER_UNAVAILABLE"
        )
        effective_details = raw_err

    return AgentExecutionResult(
        role=role,
        status=AgentState.FAILED,
        summary=f"{effective_code}: {effective_details}",
        output_text=response.text,
        data={"error_code": effective_code, "validation_details": effective_details},
        provenance=response_provenance(response),
        is_fallback=response.is_fallback,
        provider=response.provider,
        token_usage_known=response.tokens_used is not None,
        tokens_used=response.tokens_used or 0,
    )


def normalized_text(value: str) -> str:
    """Normalize whitespace and case for conservative source excerpt matching."""
    return " ".join(value.casefold().split())


_CLAIM_STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "based", "by", "for", "from", "in",
    "is", "it", "of", "on", "or", "per", "reported", "says", "shows", "source",
    "that", "the", "this", "to", "was", "were", "with", "according", "indicates",
    "suggests", "supports", "evidence", "finding", "findings", "result", "results",
    "measured", "measurement", "about", "approximately", "roughly", "states", "reported",
}


def unsupported_claim_terms(claim: str, evidence: str) -> list[str]:
    """Return factual terms in a claim that do not appear in its cited evidence.

    This conservative lexical check cannot prove entailment, but prevents claims from
    introducing new names, quantities, or domain terms absent from their references.
    """
    claim_terms = {
        token for token in re.findall(r"[\w%.-]+", claim.casefold())
        if token not in _CLAIM_STOP_WORDS and len(token) > 1
    }
    evidence_terms = set(re.findall(r"[\w%.-]+", evidence.casefold()))
    return sorted(claim_terms - evidence_terms)


_UNSUPPORTED_QUANTITY_RE = re.compile(
    r"(?<!\w)\d+(?:[,.]\d+)*(?:\s?(?:%|percent|milliseconds?|ms|seconds?|minutes?|hours?|"
    r"days?|weeks?|months?|years?|dollars?|usd|gb|mb|tb))?(?!\w)|"
    r"\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|"
    r"thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|"
    r"thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|"
    r"billion)\s+(?:percent|phases?|agents?|tasks?|sources?|findings?|users?|"
    r"systems?|milliseconds?|seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b",
    re.IGNORECASE,
)
_COMPLETED_RESEARCH_RE = re.compile(
    r"\b(?:research|study|studies|survey|experiment|findings|results|analysis)\s+"
    r"(?:that\s+)?(?:(?:has|have|had|was|were)\s+)?(?:found|showed?|demonstrated?|revealed?|"
    r"confirmed?|identified|measured|reported|verified|established|concluded|observed|"
    r"indicated|suggested|proved)\b|"
    r"\b(?:we|our team|the team|researchers?)\s+(?:(?:have|has|had)\s+)?"
    r"(?:found|showed?|demonstrated?|revealed?|measured|reviewed|tested|surveyed|"
    r"analyzed|analysed|conducted|verified|observed|concluded)\b|"
    r"\b(?:research|study|survey|experiment)\s+(?:has been|have been|was|were)\s+"
    r"(?:conducted|performed|completed)\b",
    re.IGNORECASE,
)
_PROPER_NAME_RE = re.compile(
    r"\b(?:[A-Z][a-z]+(?:[A-Z][a-z]*)+|[A-Z]{4,}[A-Z0-9-]*|"
    r"[A-Z]{2,}[A-Z0-9-]*\d[A-Z0-9-]*|[A-Z][A-Z0-9]+(?:-[A-Z0-9]+)+)\b"
)
_CONTEXTUAL_PROPER_NAME_RE = re.compile(
    r"\b(?:from|by|at|via|according\s+to|developed\s+by|published\s+by)\s+"
    r"([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,}){0,2})\b"
)


def unsupported_concrete_claims(text: str, context: str) -> list[str]:
    """Find unsupported concrete quantities/names and claims that imply research ran.

    This intentionally ignores ordinary conceptual vocabulary. It is a conservative
    guardrail rather than a semantic fact checker: evidence-backed claims still use the
    separate finding/source validation path.
    """
    context_quantities = {
        " ".join(match.group(0).casefold().split())
        for match in _UNSUPPORTED_QUANTITY_RE.finditer(context)
    }
    context_folded = " ".join(context.casefold().split())
    unsupported: set[str] = set()

    for match in _UNSUPPORTED_QUANTITY_RE.finditer(text):
        quantity = " ".join(match.group(0).casefold().split())
        if quantity not in context_quantities:
            unsupported.add(f"quantity:{match.group(0)}")

    for match in _PROPER_NAME_RE.finditer(text):
        name = match.group(0)
        if name.casefold() not in context_folded:
            unsupported.add(f"name:{name}")

    for match in _CONTEXTUAL_PROPER_NAME_RE.finditer(text):
        name = match.group(1)
        if name.casefold() not in context_folded:
            unsupported.add(f"name:{name}")

    for match in _COMPLETED_RESEARCH_RE.finditer(text):
        prefix = text[max(0, match.start() - 32):match.start()]
        if re.search(r"\b(?:no|not)\s+(?:external\s+)?$", prefix, re.IGNORECASE):
            continue
        unsupported.add(f"completed_research_claim:{match.group(0)[:100]}")

    return sorted(unsupported)
