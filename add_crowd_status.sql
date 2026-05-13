import asyncpg
from typing import AsyncGenerator
from core.config import settings

_pool: asyncpg.Pool | None = None
_supabase = None


def is_supabase_mode() -> bool:
    """Check if we should use Supabase REST API instead of direct connection"""
    return getattr(settings, 'SUPABASE_URL', None) is not None


async def create_pool() -> None:
    global _pool, _supabase
    
    if is_supabase_mode():
        # Use Supabase REST API (works over HTTPS, no port restrictions)
        from supabase import create_client
        _supabase = create_client(settings.SUPABASE_URL, settings.SUPABASE_KEY)
        print(f"[DB] Connected to Supabase: {settings.SUPABASE_URL}")
    else:
        # Use direct PostgreSQL connection (local development)
        _pool = await asyncpg.create_pool(
            dsn=settings.db_dsn,
            min_size=settings.DB_POOL_MIN,
            max_size=settings.DB_POOL_MAX,
            command_timeout=60,
        )
        print(f"[DB] Connected to PostgreSQL: {settings.DB_HOST}")


async def close_pool() -> None:
    global _pool, _supabase
    if _pool:
        await _pool.close()
        _pool = None
    _supabase = None


async def get_conn() -> AsyncGenerator[asyncpg.Connection, None]:
    if is_supabase_mode():
        # Return supabase client wrapped as connection
        yield _supabase
    else:
        async with _pool.acquire() as conn:
            yield conn


def pool() -> asyncpg.Pool:
    return _pool


def supabase():
    return _supabase
