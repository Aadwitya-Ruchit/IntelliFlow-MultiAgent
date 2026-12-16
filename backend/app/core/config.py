"""
IntelliFlow Backend — Application Settings
"""

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from urllib.parse import urlsplit


class Settings(BaseSettings):
    """Central configuration loaded from environment variables / .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # ── Application ───────────────────────────────────────
    app_name: str = "IntelliFlow"
    app_env: str = "development"
    app_debug: bool = True
    app_version: str = "0.1.0"

    # ── Server ────────────────────────────────────────────
    host: str = "0.0.0.0"
    port: int = 8000

    # ── CORS ──────────────────────────────────────────────
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]

    # ── Persistence ───────────────────────────────────────
    database_url: str = "sqlite+aiosqlite:///./intelliflow.db"

    # ── Supabase authentication ───────────────────────────
    supabase_url: str | None = None
    supabase_jwt_audience: str = "authenticated"
    supabase_jwks_cache_seconds: int = Field(default=300, ge=30, le=3600)

    # ── AI Model Provider & Orchestration ─────────────────
    llm_provider: str = "mock_fallback"
    gemini_model: str = "gemini-1.5-flash"
    gemini_api_key: str | None = None
    groq_model: str = "openai/gpt-oss-120b"
    groq_api_key: str | None = None
    execution_timeout_seconds: int = Field(default=60, ge=1, le=300)
    max_concurrent_workflows: int = Field(default=2, ge=1, le=100)

    @model_validator(mode="after")
    def validate_deployment_settings(self) -> "Settings":
        provider = self.llm_provider.strip().casefold()
        if provider not in {"mock_fallback", "gemini", "groq"}:
            raise ValueError("LLM_PROVIDER must be mock_fallback, gemini, or groq.")
        self.llm_provider = provider
        if self.supabase_url:
            supabase_origin = self.supabase_url.strip().rstrip("/")
            parsed_supabase = urlsplit(supabase_origin)
            local_supabase = parsed_supabase.hostname in {"localhost", "127.0.0.1"}
            local_env = self.app_env.casefold() not in {"production", "prod"}
            if not parsed_supabase.hostname or not (
                parsed_supabase.scheme == "https" or (local_env and local_supabase and parsed_supabase.scheme == "http")
            ):
                raise ValueError("SUPABASE_URL must use HTTPS outside local development.")
            self.supabase_url = supabase_origin
        origins = [origin.strip().rstrip("/") for origin in self.cors_origins]
        if any(not origin or origin == "*" for origin in origins):
            raise ValueError("CORS origins must be explicit origins; wildcard is not allowed.")
        self.cors_origins = origins
        if self.app_env.casefold() in {"production", "prod"}:
            local_origins = {"http://localhost:3000", "http://127.0.0.1:3000"}
            if not origins or any(
                origin in local_origins or not origin.startswith("https://")
                for origin in origins
            ):
                raise ValueError("Production requires explicitly configured HTTPS CORS origins.")
            if not self.database_url.casefold().startswith("postgresql"):
                raise ValueError("Production requires a PostgreSQL DATABASE_URL.")
        return self


# Singleton instance — import this everywhere
settings = Settings()
