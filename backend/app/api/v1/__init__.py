"""
IntelliFlow Backend — API v1 Router Aggregator
"""

from fastapi import APIRouter

from app.api.v1 import activity, chat, health, workflows

api_router = APIRouter()

# ── Register sub-routers ──────────────────────────────────
api_router.include_router(health.router)
api_router.include_router(workflows.router)
api_router.include_router(chat.router)
api_router.include_router(activity.router)
