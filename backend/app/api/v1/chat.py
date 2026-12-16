"""
IntelliFlow Backend — API v1: Intelligent Chat Router & Persistence
Routes conversational/simple explanations directly to the configured LLM, routes complex
research/documents to WorkflowEngine, and persists conversations, messages, and activity logs.
"""

from datetime import datetime, timezone
import time
from typing import Any, Literal, Optional
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from sqlalchemy import desc, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.workflows import reconstruct_workflow_response
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import settings
from app.core.logging import logger
from app.db.models import (
    ArtifactRecord,
    ChatActivityRecord,
    ChatMessageRecord,
    ConversationRecord,
    WorkflowRecord,
)
from app.db.session import get_db
from app.models.workflow import WorkflowStatusResponse
from app.orchestration.engine import WorkflowEngine
from app.services.intent_router import classify_chat_intent
from app.services.llm import (
    LLMConfigurationError,
    get_llm_client,
    validate_model_selection,
)

router = APIRouter(prefix="/chat", tags=["Chat"])


class ChatRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, alias_generator=to_camel)

    message: str = Field(..., min_length=1, max_length=10000)
    execution_mode: str = Field(default="autonomous")
    model: Optional[str] = Field(default=None)
    conversation_id: Optional[str] = Field(default=None)


class ChatCancelRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True, alias_generator=to_camel)

    message: str = Field(..., min_length=1, max_length=10000)
    execution_mode: str = Field(default="autonomous")
    conversation_id: Optional[str] = Field(default=None)
    reason: str = Field(default="Request cancelled before completion by user.")


class ChatResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True, alias_generator=to_camel)

    id: str
    conversation_id: str
    mode: Literal["direct_chat", "workflow"]
    intent: str
    route_reason: str
    reply: str
    title: str
    model: Optional[str] = None
    provider: Optional[str] = None
    is_fallback: bool = False
    tokens_used: int = 0
    latency_ms: int = 0
    workflow: Optional[WorkflowStatusResponse] = None
    artifacts: list[dict[str, Any]] = Field(default_factory=list)


_INTELLIFLOW_CONTEXT = (
    "IntelliFlow is an AI productivity workspace featuring a chat-first interface paired with "
    "a five-agent orchestration engine (Planner, Researcher, Analyst, Writer, Reviewer). "
    "Its stack consists of a Next.js + TypeScript frontend, a FastAPI + Python + SQLAlchemy backend, "
    "Supabase authentication, and Markdown deliverable/workflow inspection across Chat, Workflows, "
    "Agents, Activity, and Settings views."
)


def _direct_system_prompt(intent: str) -> str:
    if intent == "product_question":
        return (
            "You are IntelliFlow AI Assistant. Answer clearly and concisely in natural Markdown "
            "using only accurate facts about IntelliFlow: "
            f"{_INTELLIFLOW_CONTEXT} "
            "Do not invent external benchmarks, user counts, citations, or fake metrics."
        )
    if intent == "greeting":
        return (
            "You are IntelliFlow AI Assistant. Reply warmly, concisely, and naturally in 1–2 sentences "
            "asking how you can help. Do not generate multi-section reports or citations."
        )
    return (
        "You are IntelliFlow AI Assistant. Give a clear, direct, helpful explanation in natural Markdown "
        "matching the user's requested format (such as simple words or bullet points). "
        "Do not invent citations, URLs, statistics, or unnecessary multi-section report headings."
    )


def _extract_workflow_markdown(wf: WorkflowStatusResponse, artifacts: list[dict[str, Any]]) -> str:
    for art in artifacts:
        md = str(art.get("markdownContent") or "").strip()
        if md:
            return md
    sections = wf.draft_artifact.sections if wf.draft_artifact else []
    return "\n\n".join(
        f"## {sec.heading}\n\n{sec.content}".strip()
        for sec in sections
        if sec.heading or sec.content
    ).strip()


def _utc_hms() -> str:
    return datetime.now(timezone.utc).strftime("%H:%M:%S")


async def _get_or_create_conversation(
    session: AsyncSession,
    owner_id: str,
    requested_conversation_id: Optional[str],
    initial_title: str,
) -> ConversationRecord:
    if requested_conversation_id:
        stmt = select(ConversationRecord).where(
            ConversationRecord.id == requested_conversation_id,
            ConversationRecord.user_id == owner_id,
        )
        existing = (await session.execute(stmt)).scalar_one_or_none()
        if not existing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Conversation '{requested_conversation_id}' not found.",
            )
        existing.updated_at = datetime.now(timezone.utc)
        return existing

    conv = ConversationRecord(
        id=f"conv-{uuid.uuid4().hex[:12]}",
        user_id=owner_id,
        title=initial_title[:120] or "AI Chat Conversation",
    )
    session.add(conv)
    await session.flush()
    return conv


def _format_duration_ms(latency_ms: int) -> str:
    if latency_ms < 1000:
        return f"{max(0, latency_ms)}ms"
    return f"{latency_ms / 1000:.2f}s"


@router.post(
    "",
    response_model=ChatResponse,
    status_code=status.HTTP_200_OK,
    summary="Send AI Chat Message with Intelligent Intent Routing",
)
async def send_chat_message(
    request: ChatRequest,
    http_request: Request,
    current_user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ChatResponse:
    clean_message = (request.message or "").strip()
    if not clean_message:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Message cannot be empty or whitespace-only.",
        )

    try:
        active_provider = settings.llm_provider.strip().casefold()
        validate_model_selection(active_provider, request.model)
    except LLMConfigurationError as err:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(err),
        ) from None

    decision = classify_chat_intent(clean_message, request.execution_mode)
    conversation = await _get_or_create_conversation(
        session=session,
        owner_id=current_user.id,
        requested_conversation_id=request.conversation_id,
        initial_title=clean_message[:72],
    )
    conv_id = conversation.id

    user_msg = ChatMessageRecord(
        id=f"msg-{uuid.uuid4().hex[:12]}",
        conversation_id=conv_id,
        user_id=current_user.id,
        role="user",
        content=clean_message,
        execution_mode=decision.route,
        status="completed",
        intent=decision.intent,
    )
    session.add(user_msg)
    await session.commit()

    submitted_event = {
        "timestamp": _utc_hms(),
        "type": "message_submitted",
        "message": f"User prompt submitted ({decision.route}: {decision.intent}).",
    }

    if decision.route == "direct_chat":
        start_perf = time.perf_counter()
        try:
            client = get_llm_client(model_name=request.model)
            llm_resp = await client.generate(
                _direct_system_prompt(decision.intent),
                clean_message,
                temperature=0.4,
                max_tokens=1536,
            )
        except LLMConfigurationError:
            err_msg = "Configured LLM provider is unavailable."
            session.add(
                ChatMessageRecord(
                    id=f"msg-{uuid.uuid4().hex[:12]}",
                    conversation_id=conversation.id,
                    user_id=current_user.id,
                    role="assistant",
                    content="",
                    execution_mode="direct_chat",
                    status="failed",
                    intent=decision.intent,
                    error_message=err_msg,
                )
            )
            session.add(
                ChatActivityRecord(
                    id=f"act-{uuid.uuid4().hex[:12]}",
                    user_id=current_user.id,
                    execution_type="direct_chat",
                    conversation_id=conversation.id,
                    title=clean_message[:120],
                    prompt_preview=clean_message,
                    status="failed",
                    intent=decision.intent,
                    duration="0ms",
                    tokens_used=0,
                    events_json=[
                        submitted_event,
                        {"timestamp": _utc_hms(), "type": "error", "message": err_msg},
                    ],
                )
            )
            await session.commit()
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=err_msg,
            ) from None

        latency_ms = int((time.perf_counter() - start_perf) * 1000)
        if llm_resp.is_fallback and llm_resp.raw_error:
            raw_err = str(llm_resp.raw_error)
            if "429" in raw_err or "RateLimit" in raw_err:
                status_code = status.HTTP_429_TOO_MANY_REQUESTS
                detail = "AI provider rate limit reached (HTTP 429). Wait a moment and retry."
            elif "timeout" in raw_err.casefold() or "timed out" in raw_err.casefold():
                status_code = status.HTTP_504_GATEWAY_TIMEOUT
                detail = "Request timed out waiting for the AI provider. Please retry."
            else:
                status_code = status.HTTP_503_SERVICE_UNAVAILABLE
                detail = f"AI provider connection error: {raw_err}"

            session.add(
                ChatMessageRecord(
                    id=f"msg-{uuid.uuid4().hex[:12]}",
                    conversation_id=conversation.id,
                    user_id=current_user.id,
                    role="assistant",
                    content="",
                    execution_mode="direct_chat",
                    status="failed",
                    intent=decision.intent,
                    provider=llm_resp.provider,
                    model=llm_resp.model,
                    latency_ms=latency_ms,
                    error_message=detail,
                )
            )
            session.add(
                ChatActivityRecord(
                    id=f"act-{uuid.uuid4().hex[:12]}",
                    user_id=current_user.id,
                    execution_type="direct_chat",
                    conversation_id=conversation.id,
                    title=clean_message[:120],
                    prompt_preview=clean_message,
                    status="failed",
                    intent=decision.intent,
                    duration=_format_duration_ms(latency_ms),
                    tokens_used=0,
                    events_json=[
                        submitted_event,
                        {"timestamp": _utc_hms(), "type": "error", "message": detail},
                    ],
                    details_json={
                        "conversationId": conversation.id,
                        "mode": "direct_chat",
                        "intent": decision.intent,
                        "provider": llm_resp.provider,
                    },
                )
            )
            await session.commit()
            raise HTTPException(status_code=status_code, detail=detail)

        reply_text = llm_resp.text.strip()
        tokens_used = llm_resp.tokens_used or 0
        resp_title = clean_message[:72]
        assistant_msg_id = f"msg-{uuid.uuid4().hex[:12]}"

        session.add(
            ChatMessageRecord(
                id=assistant_msg_id,
                conversation_id=conversation.id,
                user_id=current_user.id,
                role="assistant",
                content=reply_text,
                execution_mode="direct_chat",
                status="completed",
                intent=decision.intent,
                provider=llm_resp.provider,
                model=llm_resp.model,
                tokens_used=tokens_used,
                latency_ms=latency_ms,
                metadata_json={"title": resp_title, "isFallback": llm_resp.is_fallback},
            )
        )
        session.add(
            ChatActivityRecord(
                id=f"act-{uuid.uuid4().hex[:12]}",
                user_id=current_user.id,
                execution_type="direct_chat",
                conversation_id=conversation.id,
                title=resp_title,
                prompt_preview=clean_message,
                status="completed",
                intent=decision.intent,
                duration=_format_duration_ms(latency_ms),
                tokens_used=tokens_used,
                events_json=[
                    submitted_event,
                    {
                        "timestamp": _utc_hms(),
                        "type": "direct_response_completed",
                        "message": f"Direct AI response completed ({tokens_used} tokens, {latency_ms}ms).",
                    },
                ],
                details_json={
                    "conversationId": conversation.id,
                    "messageId": assistant_msg_id,
                    "mode": "direct_chat",
                    "intent": decision.intent,
                    "provider": llm_resp.provider,
                    "model": llm_resp.model,
                    "tokensUsed": tokens_used,
                    "latencyMs": latency_ms,
                },
            )
        )
        conversation.updated_at = datetime.now(timezone.utc)
        await session.commit()

        return ChatResponse(
            id=assistant_msg_id,
            conversation_id=conversation.id,
            mode="direct_chat",
            intent=decision.intent,
            route_reason=decision.reason,
            reply=reply_text,
            title=resp_title,
            model=llm_resp.model,
            provider=llm_resp.provider,
            is_fallback=llm_resp.is_fallback,
            tokens_used=tokens_used,
            latency_ms=latency_ms,
            workflow=None,
            artifacts=[],
        )

    # Complex research / multi-step analysis / structured document -> 5-agent workflow
    limiter = http_request.app.state.workflow_limiter
    if not await limiter.try_acquire():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Workflow capacity is currently full. Retry shortly.",
            headers={"Retry-After": "1"},
        )
    try:
        logger.info("Routing chat message (%s) to five-agent WorkflowEngine", decision.intent)
        engine = WorkflowEngine()
        wf_result = await engine.run(
            goal_prompt=clean_message,
            persist=True,
            model_name=request.model,
            owner_id=current_user.id,
        )

        artifacts_list: list[dict[str, Any]] = []
        if wf_result.status.value == "completed":
            stmt_art = select(ArtifactRecord).where(
                ArtifactRecord.workflow_id == wf_result.id,
                ArtifactRecord.user_id == current_user.id,
            )
            art_row = (await session.execute(stmt_art)).scalar_one_or_none()
            if art_row:
                artifacts_list.append({
                    "id": art_row.id,
                    "workflowId": art_row.workflow_id,
                    "title": art_row.title,
                    "sections": art_row.sections_json,
                    "markdownContent": art_row.markdown_content,
                    "verifiedStatus": art_row.verified_status,
                    "createdAt": art_row.created_at.isoformat() if art_row.created_at else None,
                })

        reply_text = _extract_workflow_markdown(wf_result, artifacts_list)
        wf_title = wf_result.draft_artifact.title if wf_result.draft_artifact else wf_result.title
        wf_failed = wf_result.status.value == "failed"
        error_detail = None
        if wf_failed:
            failed_member = next(
                (m for m in (wf_result.agents or {}).values() if m.state.value == "failed"),
                None,
            )
            error_detail = (
                f"{wf_result.active_stage}: {failed_member.state_description}"
                if failed_member and failed_member.state_description
                else wf_result.active_stage
            )

        session.add(
            ChatMessageRecord(
                id=f"msg-{uuid.uuid4().hex[:12]}",
                conversation_id=conv_id,
                user_id=current_user.id,
                role="assistant",
                content=reply_text,
                execution_mode="workflow",
                status=wf_result.status.value,
                intent=decision.intent,
                workflow_id=wf_result.id,
                provider=settings.llm_provider,
                model=request.model or (settings.groq_model if settings.llm_provider == "groq" else settings.gemini_model),
                tokens_used=wf_result.total_tokens,
                error_message=error_detail,
                metadata_json={"title": wf_title, "artifactCount": len(artifacts_list)},
            )
        )

        wf_events = [
            {
                "timestamp": ev.timestamp,
                "type": ev.type.value,
                "agentRole": ev.agent_role.value,
                "agentName": ev.agent_name,
                "message": ev.message,
            }
            for ev in (wf_result.activity_events or [])
        ]
        if artifacts_list:
            wf_events.append({
                "timestamp": _utc_hms(),
                "type": "artifact_generated",
                "message": f"Artifact generated: {artifacts_list[0]['title']}",
            })

        session.add(
            ChatActivityRecord(
                id=f"act-{wf_result.id}",
                user_id=current_user.id,
                execution_type="workflow",
                conversation_id=conv_id,
                workflow_id=wf_result.id,
                title=wf_result.title,
                prompt_preview=clean_message,
                status=wf_result.status.value,
                intent=decision.intent,
                duration=wf_result.elapsed_time,
                tokens_used=wf_result.total_tokens,
                events_json=wf_events,
                details_json={
                    "conversationId": conv_id,
                    "workflowId": wf_result.id,
                    "activeStage": wf_result.active_stage,
                    "confidenceScore": wf_result.confidence_score,
                    "totalTokens": wf_result.total_tokens,
                    "artifactId": artifacts_list[0]["id"] if artifacts_list else None,
                },
            )
        )
        await session.execute(
            update(ConversationRecord)
            .where(ConversationRecord.id == conv_id)
            .values(updated_at=datetime.now(timezone.utc))
        )
        await session.commit()

        return ChatResponse(
            id=wf_result.id,
            conversation_id=conv_id,
            mode="workflow",
            intent=decision.intent,
            route_reason=decision.reason,
            reply=reply_text,
            title=wf_title,
            provider=settings.llm_provider,
            is_fallback=any(
                m.state.value == "failed" or "fallback" in (m.state_description or "").casefold()
                for m in (wf_result.agents or {}).values()
            ),
            tokens_used=wf_result.total_tokens,
            workflow=wf_result,
            artifacts=artifacts_list,
        )
    finally:
        await limiter.release()


@router.post(
    "/cancelled",
    response_model=dict[str, Any],
    status_code=status.HTTP_201_CREATED,
    summary="Record an intentionally cancelled chat request",
)
async def record_cancelled_chat(
    request: ChatCancelRequest,
    current_user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    clean_message = request.message.strip()
    decision = classify_chat_intent(clean_message, request.execution_mode)
    conversation = await _get_or_create_conversation(
        session=session,
        owner_id=current_user.id,
        requested_conversation_id=request.conversation_id,
        initial_title=clean_message[:72],
    )
    session.add(
        ChatMessageRecord(
            id=f"msg-{uuid.uuid4().hex[:12]}",
            conversation_id=conversation.id,
            user_id=current_user.id,
            role="user",
            content=clean_message,
            execution_mode=decision.route,
            status="cancelled",
            intent=decision.intent,
        )
    )
    session.add(
        ChatMessageRecord(
            id=f"msg-{uuid.uuid4().hex[:12]}",
            conversation_id=conversation.id,
            user_id=current_user.id,
            role="assistant",
            content="",
            execution_mode=decision.route,
            status="cancelled",
            intent=decision.intent,
            error_message=request.reason,
        )
    )
    session.add(
        ChatActivityRecord(
            id=f"act-{uuid.uuid4().hex[:12]}",
            user_id=current_user.id,
            execution_type=decision.route,
            conversation_id=conversation.id,
            title=clean_message[:120],
            prompt_preview=clean_message,
            status="cancelled",
            intent=decision.intent,
            duration="0ms",
            tokens_used=0,
            events_json=[
                {"timestamp": _utc_hms(), "type": "message_submitted", "message": "Prompt submitted."},
                {"timestamp": _utc_hms(), "type": "cancelled", "message": request.reason},
            ],
            details_json={"conversationId": conversation.id, "mode": decision.route},
        )
    )
    conversation.updated_at = datetime.now(timezone.utc)
    await session.commit()
    return {"conversationId": conversation.id, "status": "cancelled"}


@router.get(
    "/conversations",
    response_model=list[dict[str, Any]],
    summary="List User Conversations",
)
async def list_conversations(
    limit: int = Query(default=20, ge=1, le=100),
    current_user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = (
        select(ConversationRecord)
        .where(ConversationRecord.user_id == current_user.id)
        .order_by(desc(ConversationRecord.updated_at))
        .limit(limit)
    )
    conversations = (await session.execute(stmt)).scalars().all()
    if not conversations:
        return []

    conv_ids = [c.id for c in conversations]
    msg_stmt = (
        select(ChatMessageRecord)
        .where(
            ChatMessageRecord.conversation_id.in_(conv_ids),
            ChatMessageRecord.user_id == current_user.id,
        )
        .order_by(ChatMessageRecord.created_at.asc())
    )
    messages = (await session.execute(msg_stmt)).scalars().all()
    by_conv: dict[str, list[ChatMessageRecord]] = {}
    for m in messages:
        by_conv.setdefault(m.conversation_id, []).append(m)

    result: list[dict[str, Any]] = []
    for conv in conversations:
        conv_msgs = by_conv.get(conv.id, [])
        last_msg = conv_msgs[-1] if conv_msgs else None
        result.append({
            "id": conv.id,
            "title": conv.title,
            "messageCount": len(conv_msgs),
            "lastMode": last_msg.execution_mode if last_msg else "direct_chat",
            "lastPreview": (last_msg.content or last_msg.error_message or "")[:140] if last_msg else "",
            "createdAt": conv.created_at.isoformat() if conv.created_at else None,
            "updatedAt": conv.updated_at.isoformat() if conv.updated_at else None,
        })
    return result


@router.get(
    "/conversations/{conversation_id}",
    response_model=dict[str, Any],
    summary="Get Persisted Conversation History",
)
async def get_conversation_detail(
    conversation_id: str,
    current_user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> dict[str, Any]:
    stmt = select(ConversationRecord).where(
        ConversationRecord.id == conversation_id,
        ConversationRecord.user_id == current_user.id,
    )
    conv = (await session.execute(stmt)).scalar_one_or_none()
    if not conv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Conversation '{conversation_id}' not found.",
        )

    msg_stmt = (
        select(ChatMessageRecord)
        .where(
            ChatMessageRecord.conversation_id == conv.id,
            ChatMessageRecord.user_id == current_user.id,
        )
        .order_by(ChatMessageRecord.created_at.asc())
    )
    messages = (await session.execute(msg_stmt)).scalars().all()

    workflow_ids = list({m.workflow_id for m in messages if m.workflow_id})
    wf_map: dict[str, WorkflowStatusResponse] = {}
    art_map: dict[str, list[dict[str, Any]]] = {}
    if workflow_ids:
        wf_rows = (
            await session.execute(
                select(WorkflowRecord).where(
                    WorkflowRecord.id.in_(workflow_ids),
                    WorkflowRecord.user_id == current_user.id,
                )
            )
        ).scalars().all()
        art_rows = (
            await session.execute(
                select(ArtifactRecord).where(
                    ArtifactRecord.workflow_id.in_(workflow_ids),
                    ArtifactRecord.user_id == current_user.id,
                )
            )
        ).scalars().all()
        art_by_wf = {a.workflow_id: a for a in art_rows}
        for wf_row in wf_rows:
            art = art_by_wf.get(wf_row.id)
            wf_map[wf_row.id] = reconstruct_workflow_response(wf_row, art)
            if art:
                art_map[wf_row.id] = [{
                    "id": art.id,
                    "workflowId": art.workflow_id,
                    "title": art.title,
                    "sections": art.sections_json,
                    "markdownContent": art.markdown_content,
                    "verifiedStatus": art.verified_status,
                    "createdAt": art.created_at.isoformat() if art.created_at else None,
                }]

    serialized_messages: list[dict[str, Any]] = []
    for m in messages:
        wf_obj = wf_map.get(m.workflow_id) if m.workflow_id else None
        serialized_messages.append({
            "id": m.id,
            "role": m.role,
            "content": m.content,
            "executionMode": m.execution_mode,
            "status": m.status,
            "intent": m.intent,
            "workflowId": m.workflow_id,
            "provider": m.provider,
            "model": m.model,
            "tokensUsed": m.tokens_used,
            "latencyMs": m.latency_ms,
            "errorMessage": m.error_message,
            "metadata": m.metadata_json or {},
            "workflow": wf_obj.model_dump(by_alias=True) if wf_obj else None,
            "artifacts": art_map.get(m.workflow_id, []) if m.workflow_id else [],
            "createdAt": m.created_at.isoformat() if m.created_at else None,
        })

    return {
        "id": conv.id,
        "title": conv.title,
        "createdAt": conv.created_at.isoformat() if conv.created_at else None,
        "updatedAt": conv.updated_at.isoformat() if conv.updated_at else None,
        "messages": serialized_messages,
    }
