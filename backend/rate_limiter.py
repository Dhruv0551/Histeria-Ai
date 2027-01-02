import hashlib
import hmac
import logging
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from config import get_settings
from fastapi import HTTPException, Request, Response, status
from redis_client import get_redis

logger = logging.getLogger(__name__)

DEMO_COOKIE_NAME = "histeria_demo_id"
DEMO_COOKIE_MAX_AGE = 60 * 60 * 24 * 30  # 30 days
LOCK_TTL_SECONDS = 300  # Safety auto-expiry in case a worker crashes mid-stream


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_day_key(now: datetime | None = None) -> str:
    current = now or _utc_now()
    return current.strftime("%Y-%m-%d")


def _seconds_until_utc_midnight(now: datetime | None = None) -> tuple[str, int]:
    current = now or _utc_now()
    tomorrow = (current + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    seconds = max(1, int((tomorrow - current).total_seconds()))
    return tomorrow.isoformat(), seconds


def _hash_value(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:24]


def get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For", "").strip()
    if forwarded:
        first_ip = forwarded.split(",", 1)[0].strip()
        if first_ip:
            return first_ip
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _sign_demo_id(demo_id: str) -> str:
    secret = get_settings().demo_cookie_secret.encode("utf-8")
    sig = hmac.new(secret, demo_id.encode("utf-8"), hashlib.sha256).hexdigest()[:32]
    return f"{demo_id}.{sig}"


def verify_demo_cookie(raw_cookie: str | None) -> str | None:
    if not raw_cookie or "." not in raw_cookie:
        return None
    demo_id, sig = raw_cookie.rsplit(".", 1)
    if not demo_id or len(demo_id) > 64:
        return None
    expected = _sign_demo_id(demo_id).rsplit(".", 1)[1]
    if hmac.compare_digest(sig, expected):
        return demo_id
    return None


def resolve_demo_identity(request: Request) -> tuple[str, str | None]:
    """
    Returns (demo_id, cookie_value_to_set).
    If the incoming cookie is valid, cookie_value_to_set is None.
    """
    existing = verify_demo_cookie(request.cookies.get(DEMO_COOKIE_NAME))
    if existing:
        return existing, None
    new_id = uuid.uuid4().hex
    return new_id, _sign_demo_id(new_id)


def attach_demo_cookie(response: Response, signed_cookie: str | None) -> None:
    if not signed_cookie:
        return
    settings = get_settings()
    response.set_cookie(
        key=DEMO_COOKIE_NAME,
        value=signed_cookie,
        max_age=DEMO_COOKIE_MAX_AGE,
        httponly=True,
        samesite="lax",
        secure=settings.auth_cookie_secure,
    )


class _MemoryFallbackStore:
    """Thread-safe-enough single-process fallback when Redis is unavailable."""

    def __init__(self) -> None:
        self._counters: dict[str, tuple[int, float]] = {}
        self._locks: dict[str, float] = {}

    def _prune(self, key: str) -> None:
        entry = self._counters.get(key)
        if entry and entry[1] <= time.monotonic():
            self._counters.pop(key, None)

    def get_int(self, key: str) -> int:
        self._prune(key)
        entry = self._counters.get(key)
        return entry[0] if entry else 0

    def incr_with_ttl(self, key: str, ttl_seconds: int, amount: int = 1) -> int:
        self._prune(key)
        now = time.monotonic()
        entry = self._counters.get(key)
        if entry:
            new_val = entry[0] + amount
            self._counters[key] = (new_val, entry[1])
            return new_val
        self._counters[key] = (amount, now + ttl_seconds)
        return amount

    def decr_floor_zero(self, key: str) -> int:
        self._prune(key)
        entry = self._counters.get(key)
        if not entry:
            return 0
        new_val = max(0, entry[0] - 1)
        self._counters[key] = (new_val, entry[1])
        return new_val

    def acquire_lock(self, key: str, ttl_seconds: int) -> bool:
        now = time.monotonic()
        exp = self._locks.get(key)
        if exp and exp > now:
            return False
        self._locks[key] = now + ttl_seconds
        return True

    def release_lock(self, key: str) -> None:
        self._locks.pop(key, None)

    def ttl(self, key: str) -> int:
        self._prune(key)
        entry = self._counters.get(key)
        if not entry:
            return 0
        return max(1, int(entry[1] - time.monotonic()))


_memory = _MemoryFallbackStore()


async def _get_int(key: str) -> int:
    try:
        raw = await get_redis().get(key)
        return int(raw) if raw is not None else 0
    except Exception as exc:
        logger.debug("Redis get failed for %s (using memory fallback): %s", key, exc)
        return _memory.get_int(key)


async def _incr_with_ttl(key: str, ttl_seconds: int, amount: int = 1) -> int:
    try:
        client = get_redis()
        val = await client.incrby(key, amount)
        if val == amount:
            await client.expire(key, ttl_seconds)
        return int(val)
    except Exception as exc:
        logger.debug("Redis incr failed for %s (using memory fallback): %s", key, exc)
        return _memory.incr_with_ttl(key, ttl_seconds, amount=amount)


async def _decr_floor_zero(key: str) -> int:
    try:
        client = get_redis()
        val = await client.decr(key)
        if val < 0:
            await client.set(key, 0)
            return 0
        return int(val)
    except Exception as exc:
        logger.debug("Redis decr failed for %s (using memory fallback): %s", key, exc)
        return _memory.decr_floor_zero(key)


async def _ttl(key: str, default: int = 60) -> int:
    try:
        val = await get_redis().ttl(key)
        return max(1, int(val)) if val and val > 0 else default
    except Exception:
        val = _memory.ttl(key)
        return val if val > 0 else default


async def _acquire_lock(key: str, ttl_seconds: int = LOCK_TTL_SECONDS) -> bool:
    try:
        acquired = await get_redis().set(key, "1", nx=True, ex=ttl_seconds)
        return bool(acquired)
    except Exception as exc:
        logger.debug("Redis lock failed for %s (using memory fallback): %s", key, exc)
        return _memory.acquire_lock(key, ttl_seconds)


async def _release_lock(key: str) -> None:
    try:
        await get_redis().delete(key)
    except Exception:
        pass
    _memory.release_lock(key)


def _raise_rate_limit(
    *,
    detail: str,
    retry_after: int,
    limit: int,
    remaining: int,
    reset_at: str,
    code: str = "RATE_LIMIT_EXCEEDED",
) -> None:
    headers = {
        "Retry-After": str(max(1, retry_after)),
        "X-RateLimit-Limit": str(limit),
        "X-RateLimit-Remaining": str(max(0, remaining)),
        "X-RateLimit-Reset": reset_at,
    }
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail={"code": code, "message": detail, "retry_after": max(1, retry_after)},
        headers=headers,
    )


@dataclass
class RateLimitReservation:
    is_demo: bool
    subject_key: str
    lock_key: str
    daily_key: str
    ip_daily_key: str | None = None
    doc_daily_key: str | None = None
    token_daily_key: str | None = None
    daily_limit: int = 5
    remaining_today: int = 0
    reset_at: str = ""
    reset_in_seconds: int = 0
    refunded: bool = False
    released: bool = False

    async def release(self) -> None:
        if self.released:
            return
        self.released = True
        await _release_lock(self.lock_key)

    async def refund(self) -> None:
        if self.refunded:
            return
        self.refunded = True
        await _decr_floor_zero(self.daily_key)
        if self.ip_daily_key:
            await _decr_floor_zero(self.ip_daily_key)
        if self.doc_daily_key:
            await _decr_floor_zero(self.doc_daily_key)
        self.remaining_today = min(self.daily_limit, self.remaining_today + 1)

    async def record_tokens(self, tokens: int) -> None:
        if tokens <= 0 or not self.token_daily_key:
            return
        _, ttl = _seconds_until_utc_midnight()
        await _incr_with_ttl(self.token_daily_key, ttl + 60, amount=tokens)


async def check_and_reserve_demo(demo_id: str, ip_address: str) -> RateLimitReservation:
    settings = get_settings()
    day = _utc_day_key()
    reset_at, reset_ttl = _seconds_until_utc_midnight()
    key_ttl = reset_ttl + 60

    demo_hash = _hash_value(demo_id)
    ip_hash = _hash_value(ip_address)

    lock_key = f"rl:lock:demo:{demo_hash}"
    burst_key = f"rl:burst:demo:{demo_hash}"
    daily_key = f"rl:day:demo:{demo_hash}:{day}"
    ip_daily_key = f"rl:day:demoip:{ip_hash}:{day}"

    if not await _acquire_lock(lock_key, LOCK_TTL_SECONDS):
        _raise_rate_limit(
            detail="A research run is already in progress. Wait for it to finish or abort it first.",
            retry_after=5,
            limit=1,
            remaining=0,
            reset_at=reset_at,
            code="CONCURRENT_STREAM",
        )

    try:
        burst_count = await _get_int(burst_key)
        if burst_count >= 1:
            retry = await _ttl(burst_key, settings.demo_burst_seconds)
            _raise_rate_limit(
                detail=f"Demo cooldown active. Please wait {retry}s before sending another query.",
                retry_after=retry,
                limit=1,
                remaining=0,
                reset_at=reset_at,
                code="BURST_COOLDOWN",
            )

        used_demo = await _get_int(daily_key)
        if used_demo >= settings.demo_daily_limit:
            _raise_rate_limit(
                detail="Demo limit reached (3 queries). Sign in with Google, GitHub, or Email to continue.",
                retry_after=reset_ttl,
                limit=settings.demo_daily_limit,
                remaining=0,
                reset_at=reset_at,
                code="DEMO_QUOTA_EXCEEDED",
            )

        used_ip = await _get_int(ip_daily_key)
        if used_ip >= settings.demo_ip_daily_limit:
            _raise_rate_limit(
                detail="Demo limit reached for this network today. Sign in to unlock your account quota.",
                retry_after=reset_ttl,
                limit=settings.demo_ip_daily_limit,
                remaining=0,
                reset_at=reset_at,
                code="DEMO_IP_QUOTA_EXCEEDED",
            )

        await _incr_with_ttl(burst_key, settings.demo_burst_seconds)
        new_demo_count = await _incr_with_ttl(daily_key, key_ttl)
        await _incr_with_ttl(ip_daily_key, key_ttl)

        return RateLimitReservation(
            is_demo=True,
            subject_key=f"demo:{demo_hash}",
            lock_key=lock_key,
            daily_key=daily_key,
            ip_daily_key=ip_daily_key,
            daily_limit=settings.demo_daily_limit,
            remaining_today=max(0, settings.demo_daily_limit - new_demo_count),
            reset_at=reset_at,
            reset_in_seconds=reset_ttl,
        )
    except Exception:
        await _release_lock(lock_key)
        raise


async def check_and_reserve_user(
    user_id: uuid.UUID,
    *,
    has_docs: bool = False,
) -> RateLimitReservation:
    settings = get_settings()
    day = _utc_day_key()
    reset_at, reset_ttl = _seconds_until_utc_midnight()
    key_ttl = reset_ttl + 60

    uid = str(user_id)
    lock_key = f"rl:lock:user:{uid}"
    burst_key = f"rl:burst:user:{uid}:{int(time.time() // 60)}"
    daily_key = f"rl:day:user:{uid}:{day}"
    doc_daily_key = f"rl:doc:user:{uid}:{day}"
    token_daily_key = f"rl:tok:user:{uid}:{day}"

    if not await _acquire_lock(lock_key, LOCK_TTL_SECONDS):
        _raise_rate_limit(
            detail="You already have an active research stream running. Wait for it to finish or abort it.",
            retry_after=5,
            limit=settings.user_max_concurrent_streams,
            remaining=0,
            reset_at=reset_at,
            code="CONCURRENT_STREAM",
        )

    try:
        burst_count = await _get_int(burst_key)
        if burst_count >= settings.user_burst_per_minute:
            retry = max(1, 60 - int(time.time() % 60))
            _raise_rate_limit(
                detail=f"Rate limit exceeded ({settings.user_burst_per_minute} queries/min). Cooling down for {retry}s.",
                retry_after=retry,
                limit=settings.user_burst_per_minute,
                remaining=0,
                reset_at=reset_at,
                code="BURST_LIMIT",
            )

        used_daily = await _get_int(daily_key)
        if used_daily >= settings.user_daily_limit:
            _raise_rate_limit(
                detail=f"Daily query quota reached ({settings.user_daily_limit}/day). Resets at 00:00 UTC.",
                retry_after=reset_ttl,
                limit=settings.user_daily_limit,
                remaining=0,
                reset_at=reset_at,
                code="DAILY_QUOTA_EXCEEDED",
            )

        tokens_used = await _get_int(token_daily_key)
        if tokens_used >= settings.user_daily_token_limit:
            _raise_rate_limit(
                detail="Daily token budget reached. Quota resets at 00:00 UTC.",
                retry_after=reset_ttl,
                limit=settings.user_daily_token_limit,
                remaining=0,
                reset_at=reset_at,
                code="TOKEN_QUOTA_EXCEEDED",
            )

        if has_docs:
            docs_used = await _get_int(doc_daily_key)
            if docs_used >= settings.user_doc_daily_limit:
                _raise_rate_limit(
                    detail=f"Daily document analysis quota reached ({settings.user_doc_daily_limit}/day). Resets at 00:00 UTC.",
                    retry_after=reset_ttl,
                    limit=settings.user_doc_daily_limit,
                    remaining=0,
                    reset_at=reset_at,
                    code="DOC_QUOTA_EXCEEDED",
                )

        await _incr_with_ttl(burst_key, 65)
        new_daily = await _incr_with_ttl(daily_key, key_ttl)
        if has_docs:
            await _incr_with_ttl(doc_daily_key, key_ttl)

        return RateLimitReservation(
            is_demo=False,
            subject_key=f"user:{uid}",
            lock_key=lock_key,
            daily_key=daily_key,
            doc_daily_key=doc_daily_key if has_docs else None,
            token_daily_key=token_daily_key,
            daily_limit=settings.user_daily_limit,
            remaining_today=max(0, settings.user_daily_limit - new_daily),
            reset_at=reset_at,
            reset_in_seconds=reset_ttl,
        )
    except Exception:
        await _release_lock(lock_key)
        raise


async def get_usage_snapshot(
    *,
    user_id: uuid.UUID | None,
    demo_id: str | None,
    ip_address: str,
) -> dict:
    settings = get_settings()
    day = _utc_day_key()
    reset_at, reset_ttl = _seconds_until_utc_midnight()

    if user_id is not None:
        uid = str(user_id)
        used = await _get_int(f"rl:day:user:{uid}:{day}")
        docs_used = await _get_int(f"rl:doc:user:{uid}:{day}")
        tokens_used = await _get_int(f"rl:tok:user:{uid}:{day}")
        return {
            "mode": "authenticated",
            "queries_used": used,
            "queries_limit": settings.user_daily_limit,
            "queries_remaining": max(0, settings.user_daily_limit - used),
            "doc_queries_used": docs_used,
            "doc_queries_limit": settings.user_doc_daily_limit,
            "doc_queries_remaining": max(0, settings.user_doc_daily_limit - docs_used),
            "tokens_used": tokens_used,
            "tokens_limit": settings.user_daily_token_limit,
            "tokens_remaining": max(0, settings.user_daily_token_limit - tokens_used),
            "max_prompt_chars": settings.user_max_prompt_chars,
            "uploads_allowed": True,
            "reset_at": reset_at,
            "reset_in_seconds": reset_ttl,
        }

    demo_hash = _hash_value(demo_id or "pending")
    ip_hash = _hash_value(ip_address)
    used_demo = await _get_int(f"rl:day:demo:{demo_hash}:{day}")
    used_ip = await _get_int(f"rl:day:demoip:{ip_hash}:{day}")
    effective_remaining = min(
        max(0, settings.demo_daily_limit - used_demo),
        max(0, settings.demo_ip_daily_limit - used_ip),
    )
    return {
        "mode": "demo",
        "queries_used": used_demo,
        "queries_limit": settings.demo_daily_limit,
        "queries_remaining": effective_remaining,
        "doc_queries_used": 0,
        "doc_queries_limit": 0,
        "doc_queries_remaining": 0,
        "tokens_used": 0,
        "tokens_limit": 0,
        "tokens_remaining": 0,
        "max_prompt_chars": settings.demo_max_prompt_chars,
        "uploads_allowed": False,
        "reset_at": reset_at,
        "reset_in_seconds": reset_ttl,
    }
