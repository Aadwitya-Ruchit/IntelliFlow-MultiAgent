"""Intent classification for routing AI Chat requests between direct responses and the 5-agent workflow."""

from dataclasses import dataclass
import re
from typing import Literal

IntentRoute = Literal["direct_chat", "workflow"]


@dataclass(frozen=True)
class ChatIntentDecision:
    route: IntentRoute
    intent: str
    reason: str


_GREETING_RE = re.compile(
    r"^\s*(?:hi+|hello+|hey+|good\s+(?:morning|afternoon|evening)|"
    r"thanks?(?:\s+you)?|how\s+are\s+you|who\s+are\s+you|what\s+can\s+you\s+do|ok(?:ay)?)\b[!?. ]*$",
    re.IGNORECASE,
)

_DELIVERABLE_OR_ORCHESTRATION_RE = re.compile(
    r"\b(?:project\s+proposal|proposal|technical\s+report|research\s+study|research\s+report|"
    r"comprehensive\s+(?:study|report|research|analysis)|whitepaper|case\s+study|"
    r"implementation\s+plan|architecture\s+design|literature\s+review|executive\s+summary|"
    r"audit\s+report|code\s+review\s+checklist|specification|roadmap|"
    r"planner\s+agent|researcher\s+agent|analyst\s+agent|writer\s+agent|reviewer\s+agent|"
    r"five[- ]agent|5[- ]agent|multi[- ]agent\s+(?:workflow|pipeline|orchestration))\b",
    re.IGNORECASE,
)

_COMPARISON_VERB_RE = re.compile(
    r"\b(?:compare|comparison|versus|vs\.?|trade[- ]?offs?|evaluate|benchmark|analyze)\b",
    re.IGNORECASE,
)

_ANALYSIS_DIMENSIONS_RE = re.compile(
    r"\b(?:in\s+terms\s+of|architecture|cost|latency|scalability|throughput|security|"
    r"reliability|use\s+cases|pros\s+and\s+cons|risks\s+and\s+challenges)\b",
    re.IGNORECASE,
)

_SIMPLE_EXPLANATION_RE = re.compile(
    r"^\s*(?:explain|what\s+is|what\s+are|what\s+does|how\s+does|define|describe|tell\s+me\s+about|"
    r"summarize|give\s+me\s+(?:a\s+)?(?:quick|short|simple|brief))\b",
    re.IGNORECASE,
)


def classify_chat_intent(message: str, execution_mode: str = "autonomous") -> ChatIntentDecision:
    """Route simple conversational/explanatory queries directly; route research/document work to the 5-agent workflow."""
    text = " ".join((message or "").strip().split())
    mode = (execution_mode or "autonomous").strip().casefold()

    if mode == "step-by-step":
        return ChatIntentDecision(
            route="workflow",
            intent="step_by_step_workflow",
            reason="Step-by-Step mode explicitly invokes five-agent sequential execution.",
        )

    if _GREETING_RE.match(text):
        return ChatIntentDecision(
            route="direct_chat",
            intent="greeting",
            reason="Greeting or brief conversational message routed directly.",
        )

    if _DELIVERABLE_OR_ORCHESTRATION_RE.search(text):
        intent = (
            "structured_document"
            if re.search(
                r"\b(?:proposal|report|plan|checklist|summary|whitepaper|specification|roadmap)\b",
                text,
                re.IGNORECASE,
            )
            else "complex_analysis"
        )
        return ChatIntentDecision(
            route="workflow",
            intent=intent,
            reason="Structured deliverable or explicit multi-agent orchestration request.",
        )

    has_comparison = bool(_COMPARISON_VERB_RE.search(text))
    dimension_matches = _ANALYSIS_DIMENSIONS_RE.findall(text)
    if has_comparison and (len(dimension_matches) >= 2 or text.count(",") >= 2 or "in terms of" in text.casefold()):
        return ChatIntentDecision(
            route="workflow",
            intent="complex_analysis",
            reason="Multi-dimensional comparison or evaluation routed to five-agent orchestration.",
        )

    has_numbered_steps = bool(re.search(r"(?:^|\s)1[.)]\s+.+\s2[.)]\s+", text))
    if has_numbered_steps or len(text) >= 220:
        return ChatIntentDecision(
            route="workflow",
            intent="complex_analysis",
            reason="Multi-step or extended specification routed to five-agent orchestration.",
        )

    if "intelliflow" in text.casefold():
        return ChatIntentDecision(
            route="direct_chat",
            intent="product_question",
            reason="Product question about IntelliFlow routed to direct AI response.",
        )

    if _SIMPLE_EXPLANATION_RE.match(text) or len(text.split()) <= 22:
        return ChatIntentDecision(
            route="direct_chat",
            intent="explanation",
            reason="Simple explanation or conversational question routed to direct AI response.",
        )

    return ChatIntentDecision(
        route="direct_chat",
        intent="general_chat",
        reason="Concise general prompt routed to direct AI response.",
    )
