
"""Fail-closed Supabase JWT authentication using the project's asymmetric JWKS."""

import asyncio
from dataclasses import dataclass
import time
from typing import Any
from uuid import UUID

import httpx
import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.config import settings
from app.core.logging import logger

bearer_scheme = HTTPBearer(auto_error=False, scheme_name="Supabase JWT")

ALLOWED_JWT_ALGORITHMS = {"ES256", "RS256"}
UNKNOWN_KID_REFRESH_COOLDOWN_SECONDS = 5.0


@dataclass(frozen=True)
class AuthenticatedUser:
    id: str


class SupabaseJWKSCache:
    """TTL-based JWKS cache with throttled unknown-key refreshes."""

    def __init__(self) -> None:
        self._keys: dict[str, dict[str, Any]] = {}
        self._fetched_at = 0.0
        self._last_unknown_kid_refresh_at = 0.0
        self._lock = asyncio.Lock()

    async def _refresh(self) -> None:
        supabase_url = (settings.supabase_url or "").rstrip("/")
        if not supabase_url:
            raise RuntimeError("Supabase URL is not configured")

        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.get(
                    f"{supabase_url}/auth/v1/.well-known/jwks.json"
                )
                response.raise_for_status()
                payload = response.json()

        except (httpx.HTTPError, ValueError) as err:
            logger.warning(
                "Supabase signing-key fetch failed (%s).",
                type(err).__name__,
            )
            raise RuntimeError(
                "Supabase signing keys are unavailable"
            ) from None

        keys = payload.get("keys") if isinstance(payload, dict) else None

        if not isinstance(keys, list):
            raise RuntimeError("Supabase signing-key response is invalid")

        self._keys = {
            item["kid"]: item
            for item in keys
            if isinstance(item, dict)
            and isinstance(item.get("kid"), str)
            and item.get("alg") in ALLOWED_JWT_ALGORITHMS
            and item.get("use", "sig") == "sig"
        }

        self._fetched_at = time.monotonic()

    async def signing_key(self, kid: str, algorithm: str) -> Any:
        now = time.monotonic()

        expired = (
            now - self._fetched_at
            >= settings.supabase_jwks_cache_seconds
        )

        if expired or kid not in self._keys:
            async with self._lock:
                now = time.monotonic()

                expired = (
                    now - self._fetched_at
                    >= settings.supabase_jwks_cache_seconds
                )

                if expired:
                    await self._refresh()

                    # If an expired-cache refresh still does not contain
                    # this key, throttle subsequent unknown-kid refreshes.
                    if kid not in self._keys:
                        self._last_unknown_kid_refresh_at = time.monotonic()

                elif kid not in self._keys:
                    cooldown_elapsed = (
                        now - self._last_unknown_kid_refresh_at
                        >= UNKNOWN_KID_REFRESH_COOLDOWN_SECONDS
                    )

                    if cooldown_elapsed:
                        # Set before the network request to prevent
                        # concurrent requests from triggering more refreshes.
                        self._last_unknown_kid_refresh_at = now
                        await self._refresh()

        jwk = self._keys.get(kid)

        if jwk is None:
            raise jwt.InvalidTokenError("Unknown signing key")

        # The JWT header algorithm must match the selected JWK algorithm.
        if jwk.get("alg") != algorithm:
            raise jwt.InvalidTokenError(
                "JWT and JWK algorithms do not match"
            )

        try:
            return jwt.PyJWK.from_dict(jwk).key

        except (jwt.PyJWKError, ValueError, TypeError):
            raise jwt.InvalidTokenError("Invalid signing key") from None


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or missing bearer token.",
        headers={"WWW-Authenticate": "Bearer"},
    )


async def verify_supabase_access_token(
    token: str,
    jwks: SupabaseJWKSCache,
) -> AuthenticatedUser:
    """Verify signature and standard Supabase claims; return only the verified subject."""

    supabase_url = (settings.supabase_url or "").rstrip("/")

    if not supabase_url:
        raise RuntimeError("Supabase authentication is not configured")

    try:
        header = jwt.get_unverified_header(token)

        algorithm = header.get("alg")
        kid = header.get("kid")

        if (
            not isinstance(algorithm, str)
            or algorithm not in ALLOWED_JWT_ALGORITHMS
            or not isinstance(kid, str)
            or not kid
        ):
            raise jwt.InvalidTokenError("Unsupported JWT header")

        key = await jwks.signing_key(kid, algorithm)

        claims = jwt.decode(
            token,
            key=key,
            algorithms=[algorithm],
            audience=settings.supabase_jwt_audience,
            issuer=f"{supabase_url}/auth/v1",
            options={
                "require": ["exp", "iss", "sub", "aud"],
            },
        )

        subject = str(UUID(claims["sub"]))

        return AuthenticatedUser(id=subject)

    except RuntimeError:
        raise

    except (jwt.PyJWTError, KeyError, TypeError, ValueError):
        raise _unauthorized() from None


async def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedUser:

    if credentials is None or credentials.scheme.casefold() != "bearer":
        raise _unauthorized()

    if not settings.supabase_url:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is not configured.",
        )

    try:
        return await verify_supabase_access_token(
            credentials.credentials,
            request.app.state.supabase_jwks,
        )

    except RuntimeError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable.",
        ) from None
