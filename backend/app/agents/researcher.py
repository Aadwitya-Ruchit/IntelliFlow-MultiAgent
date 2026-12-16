"""Source-aware researcher; it reports supplied context without inventing sources."""

from typing import Any, Optional

from app.agents.base import BaseAgent
from app.agents.structured import (
    ResearchPayload,
    failed_agent_result,
    normalized_text,
    parse_structured,
    response_provenance,
    subtasks_for_role,
)
from app.models.agent import AgentExecutionResult, AgentRole, AgentState
from app.services.llm import BaseLLMClient


class ResearcherAgent(BaseAgent):
    def __init__(self, llm_client: Optional[BaseLLMClient] = None):
        super().__init__(AgentRole.RESEARCHER, "Scout", "RS-02", "Source-aware research", "researcher", llm_client)

    async def _run(self, context: dict[str, Any]) -> AgentExecutionResult:
        goal = str(context.get("goal_prompt") or context.get("goal") or "").strip()
        plan_result = context.get("plan_result", {})
        plan_data = (
            plan_result.get("data", context.get("plan_data", {}))
            if isinstance(plan_result, dict)
            else context.get("plan_data", {})
        )
        assigned_subtasks = context.get("assigned_subtasks")
        if not isinstance(assigned_subtasks, list):
            assigned_subtasks = subtasks_for_role(plan_data, AgentRole.RESEARCHER)
        raw_sources = context.get("sources", [])
        raw_sources = raw_sources if isinstance(raw_sources, list) else []
        sources = [
            source for source in raw_sources
            if isinstance(source, dict)
            and source.get("id")
            and any(str(source.get(key, "")).strip() for key in ("text", "content", "summary", "snippet"))
        ]
        discarded_source_count = len(raw_sources) - len(sources)

        base_data = {
            "findings": [],
            "findings_count": 0,
            "sources": sources,
            "source_count": len(sources),
            "search_configured": False,
            "external_research_performed": False,
            "research_scope": "supplied_context_only" if sources else "none",
            "discarded_source_records": discarded_source_count,
            "assigned_subtasks": assigned_subtasks,
        }
        if not sources:
            limitation = (
                "No external research was performed: no search provider is configured and no usable "
                "source records were supplied."
            )
            subtask_note = (
                f" Queued research subtasks ({len(assigned_subtasks)}): "
                + "; ".join(str(t.get("title") or t.get("objective") or "") for t in assigned_subtasks if isinstance(t, dict))
                if assigned_subtasks
                else ""
            )
            return AgentExecutionResult(
                role=self.role,
                status=AgentState.COMPLETED,
                summary=limitation,
                output_text=f"{limitation}{subtask_note}".strip(),
                data={**base_data, "limitation": limitation},
                provenance="no_search_provider_configured",
                is_fallback=True,
                provider=None,
                token_usage_known=True,
                tokens_used=0,
            )

        response = await self.llm_client.generate(
            'Use only the supplied source records. Return JSON with "findings" as an array of '
            'objects containing an exact source-supported claim and source_id. Do not invent or '
            'rewrite sources. Empty findings are valid when the sources do not support a claim.',
            f"Goal: {goal}\nAssigned research subtasks: {assigned_subtasks}\nSupplied source records: {sources}",
        )
        payload, error = parse_structured(response.text, ResearchPayload)
        if error:
            code, details = error.split(":", 1)
            result = failed_agent_result(self.role, response, code, details.strip())
            result.data.update(base_data)
            result.data["validation_details"] = details.strip()
            return result

        source_map = {str(source["id"]): source for source in sources}
        accepted_findings: list[dict[str, str]] = []
        invalid_findings: list[dict[str, str]] = []
        seen: set[tuple[str, str]] = set()
        for item in payload["findings"]:
            source_id = item["source_id"]
            source = source_map.get(source_id)
            excerpt = " ".join(
                str(source.get(key, ""))
                for key in ("title", "text", "content", "summary", "snippet")
            ) if source else ""
            claim_key = normalized_text(item["claim"])
            if not source or claim_key not in normalized_text(excerpt) or (source_id, claim_key) in seen:
                invalid_findings.append({"source_id": source_id, "claim": item["claim"]})
                continue
            seen.add((source_id, claim_key))
            accepted_findings.append({
                "id": f"F{len(accepted_findings) + 1:03d}",
                "claim": item["claim"],
                "source_id": source_id,
            })

        if invalid_findings:
            result = failed_agent_result(
                self.role,
                response,
                "UNSUPPORTED_FINDING",
                f"{len(invalid_findings)} finding(s) did not exactly match unique supplied source excerpts.",
            )
            result.data.update({
                **base_data,
                "invalid_findings": invalid_findings,
                "findings": accepted_findings,
                "findings_count": len(accepted_findings),
            })
            return result

        limitation = None if accepted_findings else (
            "No source-supported findings were returned from the supplied context. No external research was performed."
        )
        return AgentExecutionResult(
            role=self.role,
            status=AgentState.COMPLETED,
            summary=(f"Accepted {len(accepted_findings)} source-linked finding(s) from supplied context."
                     if accepted_findings else limitation),
            output_text="\n".join(
                f"[{finding['id']}] {finding['claim']} (source: {finding['source_id']})"
                for finding in accepted_findings
            ) or limitation or "No findings.",
            data={
                **base_data,
                "findings": accepted_findings,
                "findings_count": len(accepted_findings),
                "limitation": limitation,
            },
            provenance=response_provenance(response),
            is_fallback=response.is_fallback,
            provider=response.provider,
            token_usage_known=response.tokens_used is not None,
            tokens_used=response.tokens_used or 0,
        )
