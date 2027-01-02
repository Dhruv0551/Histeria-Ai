import asyncio
import logging

import redis.asyncio as redis
from config import get_settings

logger = logging.getLogger(__name__)

_redis_client: redis.Redis | None = None


def get_redis() -> redis.Redis:
    global _redis_client
    if _redis_client is None:
        settings = get_settings()
        _redis_client = redis.from_url(
            settings.redis_url,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=settings.redis_connect_timeout_seconds,
            socket_timeout=settings.redis_connect_timeout_seconds,
        )
    return _redis_client


async def check_redis_connection() -> dict:
    settings = get_settings()
    try:
        client = get_redis()
        pong = await asyncio.wait_for(
            client.ping(), timeout=settings.redis_connect_timeout_seconds
        )
        return {"ok": bool(pong)}
    except Exception as exc:
        logger.warning("Redis readiness check failed: %s", exc)
        return {"ok": False, "error": f"{type(exc).__name__}: {exc}"}


async def close_redis() -> None:
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None
