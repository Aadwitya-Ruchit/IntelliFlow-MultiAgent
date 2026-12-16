"""
IntelliFlow Backend — Persistence Models (SQLAlchemy 2.0)
"""

from datetime import datetime, timezone
from typing import Any, Optional
from sqlalchemy import DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    """SQLAlchemy declarative base for IntelliFlow entities."""
    pass


class WorkflowRecord(Base):
    """Persistent execution record for a multi-agent workflow."""
    __tablename__ = "workflows"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(255), default="")
    goal_prompt: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="idle")
    active_stage: Mapped[str] = mapped_column(String(128), default="")
    elapsed_time: Mapped[str] = mapped_column(String(32), default="00m 00s")
    total_tokens: Mapped[int] = mapped_column(Integer, default=0)
    confidence_score: Mapped[float] = mapped_column(Float, default=0.0)
    agents_state_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    activity_events_json: Mapped[Optional[list[dict[str, Any]]]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    # 1:1 relationship with ArtifactRecord
    artifact: Mapped[Optional["ArtifactRecord"]] = relationship(
        back_populates="workflow",
        cascade="all, delete-orphan",
        uselist=False,
    )


class ArtifactRecord(Base):
    """Persistent storage for generated research and analysis reports."""
    __tablename__ = "artifacts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    workflow_id: Mapped[str] = mapped_column(
        ForeignKey("workflows.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(255), default="")
    sections_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    markdown_content: Mapped[str] = mapped_column(Text, default="")
    verified_status: Mapped[str] = mapped_column(String(32), default="pending")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    # Relationship back to parent workflow
    workflow: Mapped["WorkflowRecord"] = relationship(back_populates="artifact")


class ConversationRecord(Base):
    """Persistent user-owned AI Chat conversation container."""
    __tablename__ = "conversations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(255), default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True
    )

    messages: Mapped[list["ChatMessageRecord"]] = relationship(
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="ChatMessageRecord.created_at",
    )


class ChatMessageRecord(Base):
    """Individual user prompt or assistant response inside a persisted conversation."""
    __tablename__ = "chat_messages"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    conversation_id: Mapped[str] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    role: Mapped[str] = mapped_column(String(16), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False, default="")
    execution_mode: Mapped[str] = mapped_column(String(32), default="direct_chat")
    status: Mapped[str] = mapped_column(String(32), default="completed")
    intent: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    workflow_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("workflows.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    provider: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    model: Mapped[Optional[str]] = mapped_column(String(128), nullable=True)
    tokens_used: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    metadata_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True
    )

    conversation: Mapped["ConversationRecord"] = relationship(back_populates="messages")


class ChatActivityRecord(Base):
    """Persistent activity stream entry covering both Direct Chat and Multi-Agent Workflow runs."""
    __tablename__ = "activity_records"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, index=True)
    execution_type: Mapped[str] = mapped_column(String(32), nullable=False, default="direct_chat")
    conversation_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    workflow_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(255), default="")
    prompt_preview: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(32), default="completed")
    intent: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    duration: Mapped[str] = mapped_column(String(32), default="0ms")
    tokens_used: Mapped[int] = mapped_column(Integer, default=0)
    events_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list)
    details_json: Mapped[Optional[dict[str, Any]]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True
    )
