from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from pathlib import Path
from core.config import settings
from core.database import create_pool, close_pool, pool as get_pool
from core import redis as cache
from api.v1.router import router


async def run_migrations():
    pool = get_pool()
    mig_dir = Path(__file__).parent / "migrations"
    if not mig_dir.exists():
        return
    for sql_file in sorted(mig_dir.glob("*.sql")):
        try:
            sql = sql_file.read_text(encoding="utf-8")
            async with pool.acquire() as conn:
                await conn.execute(sql)
        except Exception as e:
            print(f"[migration] {sql_file.name} warning: {e}")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Initialize database and cache
    await create_pool()
    await cache.create_client()
    await run_migrations()
    
    # Load POI and Graph data from Colab
    from services.poi_service import get_poi_service
    from services.colab_graph_loader import get_graph_loader
    get_poi_service()
    get_graph_loader()
    
    yield
    await close_pool()
    await cache.close_client()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    docs_url="/docs" if settings.APP_DEBUG else None,
    redoc_url="/redoc" if settings.APP_DEBUG else None,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)


@app.get("/health")
async def health():
    return {"status": "ok", "version": settings.APP_VERSION}
