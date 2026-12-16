"""
IntelliFlow Backend — API v1: Unified Activity Log Endpoint
Combines persisted Direct Chat activity events and Multi-Agent Workflow execution records
scoped to the signed-in user without creating duplicate records or masking historical runs.
"""

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthenticatedUser, get_current_user
from app.db.models import ArtifactRecord, ChatActivityRecord, WorkflowRecord
from app.db.session import get_db

router = APIRouter(prefix="/activity", tags=["Activity"])


def _sort_timestamp(value: datetime | None) -> float:
    if value is None:
        return 0.0
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc).timestamp()
    return value.timestamp()


@router.get(
    "",
    response_model=list[dict[str, Any]],
    summary="List Unified Activity Log",
    description="Returns chronological Direct Chat and Multi-Agent Workflow activity for the signed-in user.",
)
async def list_activity_feed(
    limit: int = Query(default=50, ge=1, le=200),
    current_user: AuthenticatedUser = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> list[dict[str, Any]]:
    act_rows = (
        await session.execute(
            select(ChatActivityRecord)
            .where(ChatActivityRecord.user_id == current_user.id)
            .order_by(desc(ChatActivityRecord.created_at))
            .limit(limit)
        )
    ).scalars().all()

    seen_workflow_ids = {row.workflow_id for row in act_rows if row.workflow_id}

    wf_rows = (
        await session.execute(
            select(WorkflowRecord)
            .where(WorkflowRecord.user_id == current_user.id)
            .order_by(desc(WorkflowRecord.created_at))
            .limit(limit)
        )
    ).scalars().all()

    legacy_wf_ids = [wf.id for wf in wf_rows if wf.id not in seen_workflow_ids]
    legacy_artifacts: dict[str, ArtifactRecord] = {}
    if legacy_wf_ids:
        art_rows = (
            await session.execute(
                select(ArtifactRecord).where(
                    ArtifactRecord.workflow_id.in_(legacy_wf_ids),
                    ArtifactRecord.user_id == current_user.id,
                )
            )
        ).scalars().all()
        legacy_artifacts = {a.workflow_id: a for a in art_rows}

    merged: list[tuple[float, dict[str, Any]]] = []

    for row in act_rows:
        merged.append((
            _sort_timestamp(row.created_at),
            {
                "id": row.id,
                "executionType": row.execution_type,
                "conversationId": row.conversation_id,
                "workflowId": row.workflow_id,
                "title": row.title,
                "promptPreview": row.prompt_preview,
                "status": row.status,
                "intent": row.intent,
                "duration": row.duration,
                "tokensUsed": row.tokens_used,
                "events": row.events_json or [],
                "details": row.details_json or {},
                "createdAt": row.created_at.isoformat() if row.created_at else None,
            },
        ))

    for wf in wf_rows:
        if wf.id in seen_workflow_ids:
            continue
        art = legacy_artifacts.get(wf.id)
        events = list(wf.activity_events_json or [])
        if art:
            events = [
                *events,
                {
                    "timestamp": wf.completed_at.strftime("%H:%M:%S") if wf.completed_at else "",
                    "type": "artifact_generated",
                    "message": f"Artifact generated: {art.title}",
                },
            ]
        merged.append((
            _sort_timestamp(wf.created_at),
            {
                "id": f"act-{wf.id}",
                "executionType": "workflow",
                "conversationId": None,
                "workflowId": wf.id,
                "title": wf.title,
                "promptPreview": wf.goal_prompt,
                "status": wf.status,
                "intent": "workflow",
                "duration": wf.elapsed_time,
                "tokensUsed": wf.total_tokens,
                "events": events,
                "details": {
                    "workflowId": wf.id,
                    "activeStage": wf.active_stage,
                    "confidenceScore": wf.confidence_score,
                    "totalTokens": wf.total_tokens,
                    "artifactId": art.id if art else None,
                },
                "createdAt": wf.created_at.isoformat() if wf.created_at else None,
            },
        ))

    merged.sort(key=lambda pair: pair[0], reverse=True)
    return [item for _, item in merged[:limit]]
