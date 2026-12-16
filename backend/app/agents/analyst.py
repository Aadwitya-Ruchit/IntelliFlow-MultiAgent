"""Evidence-bound analysis; claims and metrics retain explicit finding references."""

from typing import Any, Optional

from app.agents.base import BaseAgent
from app.agents.structured import (
    AnalysisPayload,
    failed_agent_result,
    normalized_text,
    parse_structured,
    response_provenance,
    subtasks_for_role,
    unsupported_claim_terms,
)
from app.models.agent import AgentExecutionResult, AgentRole, AgentState
from app.services.llm import BaseLLMClient


class AnalystAgent(BaseAgent):
    def __init__(self, llm_client: Optional[BaseLLMClient] = None):
        super().__init__(AgentRole.ANALYST, "Synthesizer", "AN-03", "Evidence synthesis", "analyst", llm_client)

    async def _run(self, context: dict[str, Any]) -> AgentExecutionResult:
        goal = str(context.get("goal_prompt") or context.get("goal") or "").strip()
        plan = context.get("plan_result", context.get("plan_data", {}))
        plan_data = plan.get("data", plan) if isinstance(plan, dict) else {}
        assigned_subtasks = context.get("assigned_subtasks")
        if not isinstance(assigned_subtasks, list):
            assigned_subtasks = subtasks_for_role(plan_data, AgentRole.ANALYST)
        research = context.get("research_result", context.get("research_data", {}))
        if not isinstance(research, dict):
            research = {}
        research = research.get("data", research)
        findings = research.get("findings", []) if isinstance(research, dict) else []
        findings = [finding for finding in findings if isinstance(finding, dict)] if isinstance(findings, list) else []
        finding_map = {str(finding.get("id")): finding for finding in findings if finding.get("id")}
        research_limitation = str(research.get("limitation") or "").strip() if isinstance(research, dict) else ""

        response = await self.llm_client.generate(
            'Return JSON with "insights" and "metrics" arrays. Every insight must have text, kind '
            '(evidence_based, assumption, or limitation), and finding_ids. Evidence-based insights '
            'must cite one or more supplied finding IDs. Every metric must include dimension, value, '
            'and one finding_id whose source text contains that exact value. Do not invent facts or metrics. '
            'When Validated research findings is empty, do not emit evidence_based insights or metrics; '
            'instead provide concise, useful "assumption" and "limitation" insights (with finding_ids: []) '
            'assessing the goal scope, clarity (including if the prompt is brief or greeting-only), and '
            'evidence gaps.',
            f"Goal: {goal}\nAssigned analyst subtasks: {assigned_subtasks}\n"
            f"Validated plan: {plan_data}\n"
            f"Research limitation: {research_limitation or 'None recorded'}\n"
            f"Validated research findings: {findings}",
        )
        payload, error = parse_structured(response.text, AnalysisPayload)
        if error:
            code, details = error.split(":", 1)
            result = failed_agent_result(self.role, response, code, details.strip())
            result.data.update({"insights": [], "metrics": [], "structured_output_valid": False})
            return result

        valid_insights: list[dict[str, Any]] = []
        invalid_refs: list[dict[str, Any]] = []
        for insight in payload["insights"]:
            ids = insight["finding_ids"]
            if insight["kind"] == "evidence_based" and not ids:
                invalid_refs.append({"text": insight["text"], "reason": "evidence_based insight has no finding_ids"})
                continue
            missing = [finding_id for finding_id in ids if finding_id not in finding_map]
            if missing:
                invalid_refs.append({"text": insight["text"], "reason": f"unknown finding_ids: {missing}"})
                continue
            if insight["kind"] == "evidence_based":
                cited_text = " ".join(str(finding_map[item].get("claim", "")) for item in ids)
                unsupported_terms = unsupported_claim_terms(insight["text"], cited_text)
                if unsupported_terms:
                    invalid_refs.append({
                        "text": insight["text"],
                        "reason": "unsupported terms in cited findings",
                        "unsupported_terms": unsupported_terms,
                    })
                    continue
            valid_insights.append(insight)

        valid_metrics: list[dict[str, str]] = []
        invalid_metrics: list[dict[str, str]] = []
        for metric in payload["metrics"]:
            finding = finding_map.get(metric["finding_id"])
            evidence_text = " ".join(str(value) for value in finding.values()) if finding else ""
            if not finding or normalized_text(metric["value"]) not in normalized_text(evidence_text):
                invalid_metrics.append({
                    "dimension": metric["dimension"],
                    "value": metric["value"],
                    "finding_id": metric["finding_id"],
                })
                continue
            valid_metrics.append(metric)

        if invalid_refs or invalid_metrics:
            details = []
            if invalid_refs:
                details.append(f"{len(invalid_refs)} insight(s) had unsupported evidence references")
            if invalid_metrics:
                details.append(f"{len(invalid_metrics)} metric(s) were not present in cited findings")
            result = failed_agent_result(
                self.role, response, "UNSUPPORTED_ANALYSIS", "; ".join(details)
            )
            result.data.update({
                "insights": valid_insights,
                "metrics": valid_metrics,
                "invalid_insights": invalid_refs,
                "invalid_metrics": invalid_metrics,
                "structured_output_valid": True,
            })
            return result

        assumptions = [item for item in valid_insights if item["kind"] == "assumption"]
        limitations = [item for item in valid_insights if item["kind"] == "limitation"]
        evidence_insights = [item for item in valid_insights if item["kind"] == "evidence_based"]
        output_parts = [
            f"{item['text']} (evidence: {', '.join(item['finding_ids'])})"
            for item in evidence_insights
        ]
        output_parts.extend(f"Assumption: {item['text']}" for item in assumptions)
        output_parts.extend(f"Limitation: {item['text']}" for item in limitations)
        output_parts.extend(
            f"{item['dimension']}: {item['value']} (evidence: {item['finding_id']})"
            for item in valid_metrics
        )
        if not output_parts:
            output_parts.append("No supported insights or metrics were produced from the available findings.")

        return AgentExecutionResult(
            role=self.role,
            status=AgentState.COMPLETED,
            summary=f"Retained {len(evidence_insights)} evidence-based insight(s) and {len(valid_metrics)} supported metric(s).",
            output_text="\n".join(output_parts),
            data={
                "insights": valid_insights,
                "evidence_insights": evidence_insights,
                "assumptions": assumptions,
                "limitations": limitations,
                "metrics": valid_metrics,
                "dimensions_evaluated": len(valid_metrics),
                "has_comparison_matrix": bool(valid_metrics),
                "structured_output_valid": True,
                "evidence_count": len(finding_map),
            },
            provenance=response_provenance(response),
            is_fallback=response.is_fallback,
            provider=response.provider,
            token_usage_known=response.tokens_used is not None,
            tokens_used=response.tokens_used or 0,
        )
