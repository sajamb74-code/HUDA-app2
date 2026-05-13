try:
    import redis.asyncio as aioredis
    _redis_available = True
except ImportError:
    _redis_available = False

from core.config import settings

_client = None


async def create_client() -> None:
    global _client
    if not _redis_available:
        print("[Redis] redis package not installed, running without cache")
        return
    try:
        _client = aioredis.Redis(
            host=settings.REDIS_HOST,
            port=settings.REDIS_PORT,
            password=settings.REDIS_PASSWORD or None,
            db=settings.REDIS_DB,
            decode_responses=True,
            socket_connect_timeout=2,
        )
        await _client.ping()
    except Exception as e:
        print(f"[Redis] Not available ({e}), running without cache")
        _client = None


async def close_client() -> None:
    global _client
    if _client:
        await _client.aclose()
        _client = None


def client():
    return _client
