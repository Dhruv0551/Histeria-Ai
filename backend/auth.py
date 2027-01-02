import logging
from datetime import datetime, timezone
from functools import lru_cache
from typing import Any

import jwt
from config import get_settings
from database import get_db
from db_models import User
from fastapi import Depends, HTTPException, Request, status
from jwt import InvalidTokenError, PyJWKClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

logger = logging.getLogger(__name__)

_ALLOWED_PROVIDERS = {"email", "google", "github"}


@lru_cache(maxsize=4)
def _get_jwks_client(supabase_url: str) -> PyJWKClient:
    jwks_url = f"{supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
    return PyJWKClient(jwks_url, cache_keys=True, lifespan=3600)


def extract_bearer_token(request: Request) -> str | None:
    auth_header = request.headers.get("Authorization", "").strip()
    if not auth_header:
        return None
    parts = auth_header.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None
    token = parts[1].strip()
    return token or None


def resolve_auth_provider(claims: dict[str, Any]) -> str:
    app_meta = claims.get("app_metadata") or {}
    provider = str(app_meta.get("provider") or "").lower().strip()
    if provider in _ALLOWED_PROVIDERS:
        return provider
    providers = app_meta.get("providers") or []
    for item in providers:
        cleaned = str(item).lower().strip()
        if cleaned in _ALLOWED_PROVIDERS:
            return cleaned
    return "email"


def resolve_display_name(claims: dict[str, Any], email: str) -> str:
    meta = claims.get("user_metadata") or {}
    for key in ("full_name", "name", "user_name", "preferred_username"):
        value = meta.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()[:120]
    return email.split("@", 1)[0][:120]


def resolve_avatar_url(claims: dict[str, Any]) -> str | None:
    meta = claims.get("user_metadata") or {}
    for key in ("avatar_url", "picture"):
        value = meta.get(key)
        if isinstance(value, str) and value.strip().startswith(("http://", "https://")):
            return value.strip()
    return None


def verify_supabase_jwt(token: str) -> dict[str, Any]:
    settings = get_settings()
    try:
        header = jwt.get_unverified_header(token)
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Malformed authentication token.",
        ) from exc

    alg = str(header.get("alg") or "").upper()
    audience = settings.supabase_jwt_audience or "authenticated"
    decode_options = {"verify_aud": bool(audience)}

    try:
        if alg == "HS256":
            secret = settings.supabase_jwt_secret.strip()
            if not secret:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Supabase HS256 JWT secret is not configured on the server.",
                )
            return jwt.decode(
                token,
                secret,
                algorithms=["HS256"],
                audience=audience,
                options=decode_options,
            )

        if alg in {"RS256", "ES256"}:
            supabase_url = settings.supabase_url.strip()
            if not supabase_url:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Supabase URL is not configured for JWKS verification.",
                )
            jwks_client = _get_jwks_client(supabase_url)
            signing_key = jwks_client.get_signing_key_from_jwt(token)
            return jwt.decode(
                token,
                signing_key.key,
                algorithms=[alg],
                audience=audience,
                options=decode_options,
            )

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Unsupported token signing algorithm: {alg or 'unknown'}.",
        )
    except HTTPException:
        raise
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token has expired. Please sign in again.",
        ) from exc
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        ) from exc
    except Exception as exc:
        logger.warning("Unexpected JWT verification failure: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unable to verify authentication token.",
        ) from exc


async def get_or_provision_user(db: AsyncSession, claims: dict[str, Any]) -> User:
    supabase_uid = str(claims.get("sub") or "").strip()
    email = str(claims.get("email") or "").strip().lower()
    if not supabase_uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is missing subject claim.",
        )
    if not email:
        # GitHub accounts with private emails occasionally omit top-level email in rare configs
        meta_email = (claims.get("user_metadata") or {}).get("email")
        if isinstance(meta_email, str) and meta_email.strip():
            email = meta_email.strip().lower()
        else:
            email = f"{supabase_uid}@users.supabase.local"

    provider = resolve_auth_provider(claims)
    display_name = resolve_display_name(claims, email)
    avatar_url = resolve_avatar_url(claims)
    now = datetime.now(timezone.utc)

    result = await db.execute(select(User).where(User.supabase_uid == supabase_uid))
    user = result.scalar_one_or_none()

    if user is None:
        # Link existing user row by email if one was created before Supabase UID binding
        email_result = await db.execute(select(User).where(User.email == email))
        user = email_result.scalar_one_or_none()

    if user is None:
        user = User(
            supabase_uid=supabase_uid,
            email=email,
            display_name=display_name,
            avatar_url=avatar_url,
            auth_provider=provider,
            role="user",
            is_active=True,
            last_login_at=now,
        )
        db.add(user)
    else:
        user.supabase_uid = supabase_uid
        user.email = email
        user.auth_provider = provider
        if display_name and not user.display_name:
            user.display_name = display_name
        elif display_name and user.auth_provider in {"google", "github"}:
            user.display_name = display_name
        if avatar_url:
            user.avatar_url = avatar_url
        user.last_login_at = now

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated.",
        )

    await db.commit()
    await db.refresh(user)
    return user


async def get_current_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> User:
    token = extract_bearer_token(request)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in to continue.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    claims = verify_supabase_jwt(token)
    return await get_or_provision_user(db, claims)


async def get_optional_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> User | None:
    token = extract_bearer_token(request)
    if not token:
        return None
    claims = verify_supabase_jwt(token)
    return await get_or_provision_user(db, claims)
