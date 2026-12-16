"""Planner agent: turns a request into a validated ordered execution plan."""

from typing import Any, Optional

from app.agents.base import BaseAgent
from app.agents.structured import (
    PlanPayload,
    failed_agent_result,
    parse_structured,
    planner_response_format,
    response_provenance,
)
from app.models.agent import AgentExecutionResult, AgentRole, AgentState
from app.services.llm import BaseLLMClient
from app.services.llm.client import LLMStructuredOutputError


class PlannerAgent(BaseAgent):
    def __init__(self, llm_client: Optional[BaseLLMClient] = None):
        super().__init__(AgentRole.PLANNER, "Architect", "PL-01", "DAG Deconstruction & Resource Routing", "planner", llm_client)

    async def _run(self, context: dict[str, Any]) -> AgentExecutionResult:
        goal = str(context.get("goal_prompt") or context.get("goal") or "").strip()
        if not goal:
            return AgentExecutionResult(
                role=self.role,
                status=AgentState.FAILED,
                summary="EMPTY_GOAL: Planner requires a non-empty goal.",
                output_text="Empty goal.",
                data={"error_code": "EMPTY_GOAL", "validation_details": "goal_prompt is empty"},
                provenance="validation",
                is_fallback=True,
            )

        system_prompt = (
            'You are the Planner (coordinator). Return a JSON object with a non-empty "subtasks" array. '
            'Each subtask needs unique integer "phase" starting sequentially at 1, "title", "target_agent", '
            'and "objective". Assign every "target_agent" strictly to one of the four downstream execution '
            'specialists: "researcher", "analyst", "writer", or "reviewer" (exact lowercase). Never assign '
            'a subtask to "planner" or yourself, even if the user prompt mentions planning. Order phases '
            'sequentially and do not claim research has happened.'
        )
        user_prompt = f"Create an execution plan for this goal: {goal}"

        client = self.llm_client
        response_format = None
        if getattr(client, "provider_name", None) == "groq":
            if getattr(client, "supports_strict_json_schema", False):
                response_format = planner_response_format()

        try:
            if response_format is None:
                response = await client.generate(system_prompt, user_prompt)
            else:
                response = await client.generate(
                    system_prompt, user_prompt, response_format=response_format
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
                    "goal": goal,
                    "subtasks": [],
                    "structured_output_valid": False,
                },
                provenance="groq_api_error",
                is_fallback=False,
                provider="groq",
                token_usage_known=False,
                tokens_used=0,
            )

        payload, error = parse_structured(response.text, PlanPayload)
        if error:
            code, details = error.split(":", 1)
            result = failed_agent_result(self.role, response, code, details.strip())
            result.data.update({"goal": goal, "subtasks": [], "structured_output_valid": False})
            return result

        tasks = payload["subtasks"]
        return AgentExecutionResult(
            role=self.role,
            status=AgentState.COMPLETED,
            summary=f"Plan contains {len(tasks)} validated subtasks.",
            output_text=response.text,
            data={
                "goal": goal,
                "subtasks": tasks,
                "phase_count": len(tasks),
                "structured_output_valid": True,
                "model": response.model,
            },
            provenance=response_provenance(response),
            is_fallback=response.is_fallback,
            provider=response.provider,
            token_usage_known=response.tokens_used is not None,
            tokens_used=response.tokens_used or 0,
        )
