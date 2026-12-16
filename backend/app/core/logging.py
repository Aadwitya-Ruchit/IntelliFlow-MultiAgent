"""
IntelliFlow Backend — Logging Configuration
"""

import logging
import re
import sys

from app.core.config import settings


def sanitize_log_detail(value: object) -> str:
    """Redact provider credentials and database URLs from exception details."""
    text = str(value)[:1000]
    for secret in (settings.groq_api_key, settings.gemini_api_key):
        if secret:
            text = text.replace(secret, "[REDACTED]")
    text = re.sub(
        r"(?i)\b(?:postgres(?:ql)?|mysql|mariadb|sqlite)(?:\+[a-z0-9_]+)?://[^\s\"']+",
        "[REDACTED_DATABASE_URL]",
        text,
    )
    text = re.sub(
        r"(?i)(authorization\s*[:=]\s*(?:bearer\s+)?)[^\s,;]+",
        r"\1[REDACTED]",
        text,
    )
    text = re.sub(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=-]+", "Bearer [REDACTED]", text)
    return text


def setup_logging(debug: bool = False) -> None:
    """Configure structured console logging for the application."""
    level = logging.DEBUG if debug else logging.INFO

    logging.basicConfig(
        level=level,
        format="%(asctime)s | %(levelname)-8s | %(name)s — %(message)s",
        datefmt="%Y-%m-%d %H:%M:%S",
        stream=sys.stdout,
    )

    # Quieten noisy third-party loggers
    logging.getLogger("uvicorn.access").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    logging.getLogger("aiosqlite").setLevel(logging.WARNING)


logger = logging.getLogger("intelliflow")
