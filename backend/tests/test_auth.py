import json
import time
from datetime import datetime, timedelta, timezone
from uuid import UUID

from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi import HTTPException
from fastapi.testclient import TestClient
import jwt
import pytest

from app.core.auth import SupabaseJWKSCache, get_current_user, verify_supabase_access_token
from app.core.config import settings
from app.main import app

USER_ID = "69df0742-a302-4d1c-bd71-b1fdb9935a8f"
SUPABASE_URL = "https://pilot-project.supabase.co"


@pytest.fixture
def signing_material(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL)
    monkeypatch.setattr(settings, "supabase_jwt_audience", "authenticated")
    private_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(private_key.public_key()))
    jwk.update({"kid": "test-signing-key", "alg": "RS256", "use": "sig"})
    cache = SupabaseJWKSCache()
    cache._keys = {jwk["kid"]: jwk}
    cache._fetched_at = time.monotonic()

    def token(**overrides):
        now = datetime.now(timezone.utc)
        claims = {
            "sub": USER_ID,
            "iss": f"{SUPABASE_URL}/auth/v1",
            "aud": "authenticated",
            "iat": now,
            "exp": now + timedelta(minutes=5),
        }
        claims.update(overrides)
        return jwt.encode(claims, private_key, algorithm="RS256", headers={"kid": jwk["kid"]})

    return private_key, jwk, cache, token


@pytest.mark.asyncio
async def test_valid_supabase_jwt_returns_verified_user_id(signing_material):
    _, _, cache, token = signing_material
    user = await verify_supabase_access_token(token(), cache)
    assert user.id == str(UUID(USER_ID))


@pytest.mark.asyncio
async def test_invalid_signature_is_rejected(signing_material):
    _, jwk, cache, token = signing_material
    other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    invalid_token = jwt.encode(
        jwt.decode(token(), options={"verify_signature": False}),
        other_key,
        algorithm="RS256",
        headers={"kid": jwk["kid"]},
    )
    with pytest.raises(HTTPException) as error:
        await verify_supabase_access_token(invalid_token, cache)
    assert error.value.status_code == 401


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "claims",
    [
        {"exp": datetime.now(timezone.utc) - timedelta(minutes=1)},
        {"iss": "https://wrong-project.supabase.co/auth/v1"},
        {"aud": "other-audience"},
    ],
)
async def test_expired_invalid_issuer_and_audience_tokens_are_rejected(signing_material, claims):
    _, _, cache, token = signing_material
    with pytest.raises(HTTPException) as error:
        await verify_supabase_access_token(token(**claims), cache)
    assert error.value.status_code == 401


def test_valid_bearer_token_authenticates_an_api_request(signing_material, monkeypatch):
    _, _, cache, token = signing_material
    monkeypatch.delitem(app.dependency_overrides, get_current_user, raising=False)
    monkeypatch.setattr(app.state, "supabase_jwks", cache)
    with TestClient(app) as client:
        response = client.get(
            "/api/v1/workflows",
            headers={"Authorization": f"Bearer {token()}"},
        )
    assert response.status_code == 200


def test_workflow_routes_require_authentication_and_fail_closed_when_unconfigured(monkeypatch):
    monkeypatch.setattr(settings, "supabase_url", None)
    with TestClient(app) as client:
        missing = client.get("/api/v1/workflows")
        assert missing.status_code == 401
        assert client.get(
            "/api/v1/workflows", headers={"Authorization": "Bearer opaque-token"}
        ).status_code == 503
        assert client.get("/api/v1/health").status_code == 200


@pytest.mark.asyncio
async def test_jwt_and_jwk_algorithm_mismatch_is_rejected(signing_material):
    _, jwk, cache, token = signing_material

    jwk["alg"] = "ES256"

    with pytest.raises(HTTPException) as error:
        await verify_supabase_access_token(token(), cache)

    assert error.value.status_code == 401


@pytest.mark.asyncio
async def test_unknown_kid_refresh_is_throttled(monkeypatch):
    from app.core.auth import UNKNOWN_KID_REFRESH_COOLDOWN_SECONDS

    monkeypatch.setattr(settings, "supabase_url", SUPABASE_URL)

    cache = SupabaseJWKSCache()
    refresh_calls = 0

    async def fake_refresh():
        nonlocal refresh_calls
        refresh_calls += 1
        cache._keys = {}
        cache._fetched_at = time.monotonic()

    monkeypatch.setattr(cache, "_refresh", fake_refresh)

    for kid in ("unknown-key-one", "unknown-key-two"):
        with pytest.raises(jwt.InvalidTokenError):
            await cache.signing_key(kid, "RS256")

    assert refresh_calls == 1
    assert UNKNOWN_KID_REFRESH_COOLDOWN_SECONDS == 5.0

