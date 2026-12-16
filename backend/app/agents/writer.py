"""Writer agent: composes evidence-referenced report sections from upstream outputs."""

from typing import Any, Optional
import re

from app.agents.base import BaseAgent
from app.agents.structured import (
    WriterPayload,
    failed_agent_result,
    parse_structured,
    response_provenance,
    subtasks_for_role,
    unsupported_concrete_claims,
    writer_response_format,
)
from app.models.agent import AgentExecutionResult, AgentRole, AgentState
from app.models.workflow import SectionStatus, TaskSection
from app.services.llm import BaseLLMClient
from app.services.llm.client import LLMStructuredOutputError


class WriterAgent(BaseAgent):
    def __init__(self, llm_client: Optional[BaseLLMClient] = None):
        super().__init__(AgentRole.WRITER, "Scribe", "WR-04", "Technical Synthesis & Report Compilation", "writer", llm_client)

    async def _run(self, context: dict[str, Any]) -> AgentExecutionResult:
        goal = str(context.get("goal_prompt") or context.get("goal") or "").strip()

        def stage_data(name: str, legacy_name: str) -> dict[str, Any]:
            result = context.get(name)
            if isinstance(result, dict):
                data = result.get("data", result)
                return data if isinstance(data, dict) else {}
            legacy = context.get(legacy_name, {})
            return legacy if isinstance(legacy, dict) else {}

        plan = stage_data("plan_result", "plan_data")
        research = stage_data("research_result", "research_data")
        analysis = stage_data("analysis_result", "analysis_data")
        assigned_subtasks = context.get("assigned_subtasks")
        if not isinstance(assigned_subtasks, list):
            assigned_subtasks = subtasks_for_role(plan, AgentRole.WRITER)
        findings = research.get("findings", [])
        findings = [item for item in findings if isinstance(item, dict)] if isinstance(findings, list) else []
        finding_map = {str(item.get("id")): item for item in findings if item.get("id")}
        sources = research.get("sources", [])
        sources = [item for item in sources if isinstance(item, dict) and item.get("id")] if isinstance(sources, list) else []
        source_map = {str(item["id"]): item for item in sources}
        source_for_finding = {
            finding_id: str(finding["source_id"])
            for finding_id, finding in finding_map.items()
            if finding.get("source_id") is not None
        }

        has_verified_evidence = any(
            finding_id in finding_map
            and source_id in source_map
            for finding_id, source_id in source_for_finding.items()
        )
        external_research_performed = research.get("external_research_performed")
        research_not_performed = external_research_performed is False
        if not has_verified_evidence:
            mode_instruction = (
                "No verified findings with source records are available. Produce a useful, "
                "limitation-aware draft: summarize only the requested task, describe a proposed "
                "methodology or approach, discuss supplied information only, and state limitations. "
                "Do not invent research findings, metrics, sources, citations, or factual conclusions. "
                "Do not present a Findings section as completed research; prefer a Research Availability "
                "or Evidence Limitations section and state that no source-linked findings are available. "
                "Conceptual workflow explanations are allowed without references only when explicitly "
                "labelled conceptual, proposed, or illustrative, with is_limitation=false. Mark explicit "
                "limitations with is_limitation=true. Leave evidence_ids and source_ids empty when no "
                "verified evidence supports a section."
            )
        else:
            mode_instruction = (
                "Verified evidence is available. Factual claims derived from research must cite "
                "their supplied finding IDs and the mapped source IDs. Limitation-only sections "
                "may leave both reference arrays empty. Do not add unsupported factual claims."
            )
        no_research_note = (
            " Include the exact disclosure 'No external research was performed.'"
            if research_not_performed else ""
        )

        system_prompt = (
            'Write a coherent JSON report with a non-empty title and non-empty sections. Include '
            'summary, findings, analysis, and limitations sections. Each section needs heading, '
            'content, contributor_role, evidence_ids, source_ids, and is_limitation. '
            'Any Research Availability, Findings-unavailable, References-unavailable, or Evidence Limitations '
            'section must set is_limitation=true and explicitly state that no source-linked findings are available or no external research was performed. '
            'Only set is_limitation=true on genuine limitation/availability sections — do NOT set is_limitation=true on '
            'normal Summary, Analysis, or Proposal sections unless they explicitly state unavailable evidence or limitations. '
            'When no verified evidence exists, EVERY section with is_limitation=false must explicitly contain '
            'the word "conceptual", "proposed", or "illustrative" and MUST NOT introduce concrete numbers, budgets, timelines in weeks/months, percentages, '
            'study claims, or named external tools/companies not already present in Goal, Validated plan, or Analysis (use generic phase labels like Phase A/B). '
            'For every section, contributor_role must be exactly one of these lowercase values: writer, '
            'researcher, analyst. Use only one of those three values. '
            f'{mode_instruction}{no_research_note} '
            'Use empty reference arrays when a section has no evidence; never invent IDs. '
            'Never invent evidence IDs, source IDs, statistics, quantities, or completed test results. '
            'Unreferenced conceptual sections must explicitly say conceptual, proposed, or illustrative.'
        )
        user_prompt = (
            f"Goal: {goal}\n"
            f"Assigned writer subtasks: {assigned_subtasks}\n"
            f"Validated plan: {plan}\n"
            f"Research: {research}\n"
            f"Analysis: {analysis}"
        )
        client = self.llm_client
        response_format = None
        if getattr(client, "provider_name", None) == "groq":
            if not getattr(client, "supports_strict_json_schema", False):
                return AgentExecutionResult(
                    role=self.role,
                    status=AgentState.FAILED,
                    summary="STRUCTURED_OUTPUT_UNSUPPORTED: Configured Groq model cannot honor Writer's strict JSON schema.",
                    output_text="",
                    data={
                        "error_code": "STRUCTURED_OUTPUT_UNSUPPORTED",
                        "validation_details": "Writer requires Groq strict JSON Schema support for this provider configuration.",
                        "sections": [],
                        "structured_output_valid": False,
                    },
                    provenance="groq_configuration_error",
                    is_fallback=False,
                    provider="groq",
                    token_usage_known=False,
                    tokens_used=0,
                )
            response_format = writer_response_format()

        try:
            if response_format is None:
                response = await client.generate(system_prompt, user_prompt, max_tokens=4096)
            else:
                response = await client.generate(
                    system_prompt, user_prompt, max_tokens=4096, response_format=response_format
                )
        except LLMStructuredOutputError as err:
            return AgentExecutionResult(
                role=self.role,
                status=AgentState.FAILED,
                summary=f"STRUCTURED_OUTPUT_REJECTED: {err}",
                output_text="",
                data={
                    "error_code": "STRUCTURED_OUTPUT_REJECTED",
                    "validation_details": str(err),
                    "sections": [],
                    "structured_output_valid": False,
                },
                provenance="groq_api_error",
                is_fallback=False,
                provider="groq",
                token_usage_known=False,
                tokens_used=0,
            )
        payload, error = parse_structured(response.text, WriterPayload)
        if error:
            code, details = error.split(":", 1)
            result = failed_agent_result(self.role, response, code, details.strip())
            result.data.update({"sections": [], "structured_output_valid": False})
            return result

        invalid_sections: list[dict[str, Any]] = []
        task_sections: list[TaskSection] = []
        rendered_sections: list[str] = []
        section_data: list[dict[str, Any]] = []
        for section in payload["sections"]:
            missing_findings = [item for item in section["evidence_ids"] if item not in finding_map]
            missing_sources = [item for item in section["source_ids"] if item not in source_map]
            derived_sources = [
                source_for_finding[item]
                for item in section["evidence_ids"]
                if item in source_for_finding
            ]
            selected_sources = list(dict.fromkeys(section["source_ids"] + derived_sources))
            linked_sources = set(derived_sources)
            availability_heading = re.match(
                r"\s*(?:research\s+availability|evidence\s+limitations?)\b",
                section["heading"], re.IGNORECASE,
            )
            if availability_heading and not section["is_limitation"]:
                invalid_sections.append({
                    "heading": section["heading"],
                    "reason": "research availability sections must be marked is_limitation=true",
                })
                continue
            if section["evidence_ids"] and len(derived_sources) != len(section["evidence_ids"]):
                invalid_sections.append({
                    "heading": section["heading"],
                    "reason": "one or more evidence references have no linked source_id",
                })
                continue
            if not section["is_limitation"] and any(
                source_id not in linked_sources for source_id in section["source_ids"]
            ):
                invalid_sections.append({
                    "heading": section["heading"],
                    "reason": "source_ids must be linked to the section evidence_ids",
                })
                continue
            if missing_findings or missing_sources:
                invalid_sections.append({
                    "heading": section["heading"],
                    "unknown_evidence_ids": missing_findings,
                    "unknown_source_ids": missing_sources,
                })
                continue
            if not section["evidence_ids"]:
                section_text = f"{section['heading']}\n{section['content']}"
                limitation_language = re.search(
                    r"\b(?:no\s+(?:(?:external\s+|source[- ]linked\s+|verified\s+|empirical\s+|supplied\s+)?"
                    r"(?:research|search|findings?|sources?|evidence|analysis|data))|"
                    r"not\s+(?:performed|available|provided|configured|verified|source[- ]linked)|"
                    r"cannot\s+(?:conclude|verify|determine)|unable\s+to|"
                    r"insufficient\s+(?:evidence|data)|"
                    r"unavailable|unverified|provisional|"
                    r"without\s+(?:external\s+|verified\s+|source[- ]linked\s+)?(?:research|sources?|evidence)|"
                    r"absence\s+of|lack\s+of|"
                    r"limitations?|outside\s+the\s+scope|"
                    r"(?:only|solely)\s+(?:from\s+)?(?:the\s+)?(?:supplied\s+source|prompt|input))\b",
                    section_text, re.IGNORECASE,
                )
                conceptual_language = re.search(
                    r"\b(?:conceptual|proposed|illustrative|hypothetical)\b",
                    section_text, re.IGNORECASE,
                )
                findings_heading = re.match(
                    r"\s*(?:\d+[.)]\s*)?findings?\b", section["heading"], re.IGNORECASE
                )
                if findings_heading and not limitation_language:
                    invalid_sections.append({
                        "heading": section["heading"],
                        "reason": "without evidence, a Findings section must state that research findings are unavailable",
                    })
                    continue
                if section["is_limitation"] and not limitation_language:
                    invalid_sections.append({
                        "heading": section["heading"],
                        "reason": "unreferenced limitation section contains no explicit limitation language",
                    })
                    continue
                if not section["is_limitation"] and not conceptual_language:
                    invalid_sections.append({
                        "heading": section["heading"],
                        "reason": "unreferenced section must be explicitly labelled conceptual, proposed, or illustrative",
                    })
                    continue
                supported_context = " ".join((
                    goal,
                    str(plan),
                    str(research.get("limitation", "")),
                    str(analysis),
                ))
                unsupported_claims = unsupported_concrete_claims(
                    section["content"], supported_context
                )
                if unsupported_claims:
                    invalid_sections.append({
                        "heading": section["heading"],
                        "reason": "unreferenced section contains unsupported concrete claims",
                        "unsupported_claims": unsupported_claims,
                    })
                    continue
            if any(item not in source_map for item in selected_sources):
                invalid_sections.append({
                    "heading": section["heading"],
                    "reason": "evidence references have no available source metadata",
                })
                continue

            refs = section["evidence_ids"]
            citations = ", ".join(selected_sources)
            content = section["content"]
            if refs:
                content += f"\n\nEvidence: {', '.join(refs)}. Sources: {citations}."
            task_sections.append(TaskSection(
                heading=section["heading"],
                content=content,
                contributor_role=AgentRole(section["contributor_role"]),
                status=SectionStatus.DRAFTED,
            ))
            rendered_sections.append(f"## {section['heading']}\n{content}")
            section_data.append({
                **section,
                "source_ids": selected_sources,
            })

        if invalid_sections:
            result = failed_agent_result(
                self.role,
                response,
                "UNSUPPORTED_REPORT_REFERENCE",
                f"{len(invalid_sections)} section(s) had missing or unsupported references.",
            )
            result.data.update({
                "sections": section_data,
                "invalid_sections": invalid_sections,
                "structured_output_valid": True,
            })
            return result
        if research_not_performed and not re.search(
            r"\bno external research was performed\b",
            " ".join(section["content"] for section in payload["sections"]),
            re.IGNORECASE,
        ):
            result = failed_agent_result(
                self.role,
                response,
                "MISSING_RESEARCH_DISCLOSURE",
                "Writer output must explicitly state that no external research was performed.",
            )
            result.data.update({
                "sections": section_data,
                "structured_output_valid": True,
            })
            return result
        if not task_sections:
            result = failed_agent_result(
                self.role, response, "EMPTY_REPORT", "Writer returned no usable report sections."
            )
            result.data.update({"sections": [], "structured_output_valid": True})
            return result

        markdown = "\n\n".join(rendered_sections)
        return AgentExecutionResult(
            role=self.role,
            status=AgentState.COMPLETED,
            summary=(
                f"Created {len(task_sections)} report section(s) "
                + ("with source-linked evidence." if has_verified_evidence else "with explicit evidence limitations.")
            ),
            output_text=markdown,
            data={
                "sections": section_data,
                "section_count": len(task_sections),
                "title": payload["title"],
                "markdown_full": markdown,
                "structured_output_valid": True,
                "source_count": len(source_map),
                "finding_count": len(finding_map),
                "external_research_performed": external_research_performed,
                "evidence_available": has_verified_evidence,
            },
            provenance=response_provenance(response),
            is_fallback=response.is_fallback,
            provider=response.provider,
            token_usage_known=response.tokens_used is not None,
            tokens_used=response.tokens_used or 0,
        )
