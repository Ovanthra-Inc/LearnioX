from contextvars import ContextVar, Token
from typing import AsyncGenerator, List, Optional
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool
from app.core.config import settings

_request_db_sessions: ContextVar[Optional[List[AsyncSession]]] = ContextVar(
    "request_db_sessions", default=None
)


def set_request_db_sessions(sessions: List[AsyncSession]) -> Token:
    return _request_db_sessions.set(sessions)


def reset_request_db_sessions(token: Token) -> None:
    _request_db_sessions.reset(token)

db_url = settings.DATABASE_URL
if db_url.startswith("postgresql://"):
    db_url = db_url.replace("postgresql://", "postgresql+asyncpg://", 1)

# Connection pool settings (quiet SQL logging in dev to keep logs clean)
engine_kwargs: dict = {
    "echo": getattr(settings, "DB_ECHO", False),
    "future": True,
}

if "sqlite" in db_url:
    # SQLite: use StaticPool for in-memory / test usage
    engine_kwargs["connect_args"] = {"check_same_thread": False}
    engine_kwargs["poolclass"] = StaticPool
else:
    # PostgreSQL: apply production-grade connection pool settings tuned for 1k concurrency
    engine_kwargs["pool_size"] = getattr(settings, "DB_POOL_SIZE", 25)
    engine_kwargs["max_overflow"] = getattr(settings, "DB_MAX_OVERFLOW", 15)
    engine_kwargs["pool_recycle"] = getattr(settings, "DB_POOL_RECYCLE", 1800)
    engine_kwargs["pool_pre_ping"] = True  # Drop stale connections automatically
    engine_kwargs["connect_args"] = {
        "statement_cache_size": getattr(settings, "DB_STATEMENT_CACHE_SIZE", 0),
    }

engine = create_async_engine(db_url, **engine_kwargs)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        sessions = _request_db_sessions.get()
        if sessions is not None:
            sessions.append(session)
        try:
            if "sqlite" not in db_url:
                await session.execute(text("SET LOCAL statement_timeout = '15000'"))
            yield session
            if session.in_transaction():
                await session.commit()
        except Exception:
            if session.in_transaction():
                await session.rollback()
            raise
        finally:
            await session.close()
