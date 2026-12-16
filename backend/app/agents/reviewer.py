"""Reviewer agent with deterministic evidence checks and non-authoritative model flags."""

from typing import Any, Optional

from app.agents.base import BaseAgent
from app.agents.structured import (
    ReviewPayload,
    failed_agent_result,
    normalized_text,
    parse_structured,
    response_provenance,
    unsupported_claim_terms,
)
from app.models.agent import AgentExecutionResult, AgentRole, AgentState
from app.services.llm import BaseLLMClient


class ReviewerAgent(BaseAgent):
    REQUIRED_SECTION_TERMS = {
        "summary": ("summary", "overview"),
        "findings": ("findings", "evidence"),
        "analysis": ("analysis", "insights"),
        "limitations": ("limitations", "limitation", "scope"),
    }

    def __init__(self, llm_client: Optional[BaseLLMClient] = None):
        super().__init__(AgentRole.REVIEWER, "Validator", "RV-05", "Report and evidence review", "reviewer", llm_client)

    async def _run(self, context: dict[str, Any]) -> AgentExecutionResult:
        goal = str(context.get("goal_prompt") or context.get("goal") or "").strip()
        assigned_subtasks = context.get("assigned_subtasks") or []
        report = str(context.get("report_text") or context.get("markdown_full") or "")
        writer = context.get("writer_result", {})
        research = context.get("research_result", {})
        analyst = context.get("analysis_result", {})
        plan = context.get("plan_result", {})
        if not isinstance(writer, dict):
            writer = {}
        if not isinstance(research, dict):
            research = {}
        if not isinstance(analyst, dict):
            analyst = {}
        upstream_results = (writer, research, analyst, plan)
        upstream_fallback = any(
            bool(item.get("is_fallback"))
            for item in upstream_results
            if isinstance(item, dict)
        )
        writer_data = writer.get("data", context.get("writer_data", writer))
        research_data = research.get("data", research)
        analysis_data = analyst.get("data", context.get("analysis_data", analyst))
        writer_data = writer_data if isinstance(writer_data, dict) else {}
        research_data = research_data if isinstance(research_data, dict) else {}
        analysis_data = analysis_data if isinstance(analysis_data, dict) else {}
        sections = writer_data.get("sections", [])
        sections = [section for section in sections if isinstance(section, dict)] if isinstance(sections, list) else []
        findings = research_data.get("findings", [])
        findings = [item for item in findings if isinstance(item, dict)] if isinstance(findings, list) else []
        sources = research_data.get("sources", [])
        sources = [item for item in sources if isinstance(item, dict)] if isinstance(sources, list) else []
        finding_map = {str(item.get("id")): item for item in findings if item.get("id")}
        source_map = {str(item.get("id")): item for item in sources if item.get("id")}

        response = await self.llm_client.generate(
            'Return JSON with "flags" and "potential_unsupported_claims" arrays. Do not return '
            'verification or approval decisions: deterministic checks in the application decide those.',
            f"Goal: {goal}\nAssigned reviewer subtasks: {assigned_subtasks}\n"
            f"Review report for possible issues (suggestions only):\n{report}",
        )
        payload, error = parse_structured(response.text, ReviewPayload)
        if error:
            code, details = error.split(":", 1)
            result = failed_agent_result(self.role, response, code, details.strip())
            result.data.update({"checks": {}, "is_approved": False})
            return result

        normalized_headings = [str(section.get("heading", "")).casefold() for section in sections]
        missing_sections = [
            category for category, terms in self.REQUIRED_SECTION_TERMS.items()
            if not any(any(term in heading for term in terms) for heading in normalized_headings)
        ]
        broken_references: list[dict[str, Any]] = []
        unsupported_sections: list[str] = []
        unsupported_metrics: list[dict[str, str]] = []
        for section in sections:
            heading = str(section.get("heading", "Untitled section"))
            evidence_ids = section.get("evidence_ids", [])
            source_ids = section.get("source_ids", [])
            evidence_ids = evidence_ids if isinstance(evidence_ids, list) else []
            source_ids = source_ids if isinstance(source_ids, list) else []
            missing_findings = [str(item) for item in evidence_ids if str(item) not in finding_map]
            missing_sources = [str(item) for item in source_ids if str(item) not in source_map]
            relationship_errors = []
            cited_claims = []
            for finding_id in evidence_ids:
                finding = finding_map.get(str(finding_id))
                if not finding:
                    continue
                source_id = finding.get("source_id")
                if not source_id or str(source_id) not in source_map:
                    relationship_errors.append(f"{finding_id} has no available source metadata")
                elif str(source_id) not in {str(item) for item in source_ids}:
                    relationship_errors.append(f"{finding_id} does not cite its linked source {source_id}")
                cited_claims.append(str(finding.get("claim", "")))
            if missing_findings or missing_sources:
                broken_references.append({
                    "heading": heading,
                    "unknown_finding_ids": missing_findings,
                    "unknown_source_ids": missing_sources,
                    "relationship_errors": relationship_errors,
                })
            elif relationship_errors:
                broken_references.append({"heading": heading, "relationship_errors": relationship_errors})
            if not section.get("is_limitation", False) and not evidence_ids:
                unsupported_sections.append(heading)
            elif not section.get("is_limitation", False) and cited_claims:
                unsupported_terms = unsupported_claim_terms(
                    str(section.get("content", "")), " ".join(cited_claims)
                )
                if unsupported_terms:
                    unsupported_sections.append(heading)

        metrics = analysis_data.get("metrics", [])
        if isinstance(metrics, list):
            for metric in metrics:
                if not isinstance(metric, dict):
                    unsupported_metrics.append({"dimension": "unknown", "finding_id": "unknown"})
                    continue
                finding = finding_map.get(str(metric.get("finding_id", "")))
                evidence = str(finding.get("claim", "")) if finding else ""
                if not finding or normalized_text(str(metric.get("value", ""))) not in normalized_text(evidence):
                    unsupported_metrics.append({
                        "dimension": str(metric.get("dimension", "unknown")),
                        "finding_id": str(metric.get("finding_id", "unknown")),
                    })

        limitations_disclosed = any(
            bool(section.get("is_limitation"))
            or "limitation" in str(section.get("heading", "")).casefold()
            for section in sections
        )
        # No independent verification integration is present; only an explicit trusted
        # upstream verification record can make this check true.
        verification_available = research_data.get("verification_complete") is True
        checks = {
            "report_present": bool(report.strip()),
            "required_sections": not missing_sections,
            "section_content_complete": bool(sections) and all(
                bool(str(section.get("heading", "")).strip())
                and bool(str(section.get("content", "")).strip())
                for section in sections
            ),
            "evidence_references_valid": not broken_references,
            "sources_available": bool(source_map),
            "unsupported_claims_absent": not unsupported_sections,
            "unsupported_metrics_absent": not unsupported_metrics,
            "limitations_disclosed": limitations_disclosed,
            "independent_verification_available": verification_available,
            "fallback_absent": not (response.is_fallback or upstream_fallback),
        }

        flags: list[str] = []
        approval_reasons: list[str] = []
        if missing_sections:
            flags.append(f"Missing required report sections: {', '.join(missing_sections)}.")
        if not checks["section_content_complete"]:
            flags.append("One or more report sections are empty or malformed.")
        if broken_references:
            flags.append("Report contains evidence or source references that are not in research data.")
        if not checks["sources_available"]:
            flags.append("No supplied or retrieved source records are available.")
        if unsupported_sections:
            flags.append(f"Sections without evidence references: {', '.join(unsupported_sections)}.")
        if unsupported_metrics:
            flags.append("Analysis contains metrics absent from their referenced findings.")
        if not limitations_disclosed:
            flags.append("The report does not disclose evidence and research limitations.")
        if not verification_available:
            flags.append("Independent source verification is unavailable; approval is blocked.")
        if not checks["fallback_absent"]:
            flags.append("Fallback content was used; independent verification is required before approval.")
        for model_flag in payload["flags"]:
            flags.append(f"Model review suggestion (unverified): {model_flag}")
        for claim in payload["potential_unsupported_claims"]:
            flags.append(f"Model review flagged a possible unsupported claim (unverified): {claim}")

        for key, reason in (
            ("report_present", "Report text is missing."),
            ("required_sections", "Required report sections are incomplete."),
            ("section_content_complete", "Some report sections are empty."),
            ("evidence_references_valid", "Evidence references could not be resolved."),
            ("sources_available", "No traceable source records are available."),
            ("unsupported_claims_absent", "One or more factual sections lack evidence references."),
            ("unsupported_metrics_absent", "One or more metrics are not supported by their referenced findings."),
            ("limitations_disclosed", "Research limitations are not disclosed."),
            ("independent_verification_available", "Independent verification has not been performed."),
            ("fallback_absent", "One or more upstream stages used a fallback response."),
        ):
            if not checks[key]:
                approval_reasons.append(reason)
        approved = all(checks.values())
        return AgentExecutionResult(
            role=self.role,
            status=AgentState.COMPLETED,
            summary=("Report passed deterministic checks." if approved
                     else f"Report remains unapproved; {len(approval_reasons)} deterministic approval condition(s) failed."),
            output_text="\n".join(flags or ["All deterministic review checks passed."]),
            data={
                "is_approved": approved,
                "confidence_score": round(
                    min(69.0, 100 * sum(checks.values()) / len(checks))
                    if not approved else 100.0,
                    2,
                ),
                "checks": checks,
                "flags": sorted(set(flags)),
                "approval_reasons": approval_reasons,
                "missing_sections": missing_sections,
                "broken_references": broken_references,
                "unsupported_sections": unsupported_sections,
                "unsupported_metrics": unsupported_metrics,
                "model_checks_ignored": payload["checks"],
                "verified_sections": [],
            },
            provenance=response_provenance(response),
            is_fallback=response.is_fallback,
            provider=response.provider,
            token_usage_known=response.tokens_used is not None,
            tokens_used=response.tokens_used or 0,
        )
