from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from threading import Event, Thread

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.api import branches, evidence, health, projects, runs, sources
from app.config import settings
from app.db import SessionLocal, init_db
from app.services.retention import purge_unsaved_projects

_stop = Event()


def _retention_loop() -> None:
    while not _stop.is_set():
        db = SessionLocal()
        try:
            purge_unsaved_projects(db)
            db.commit()
        except Exception:
            db.rollback()
        finally:
            db.close()
        _stop.wait(settings.aase_retention_interval_seconds)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    init_db()
    worker = Thread(target=_retention_loop, daemon=True)
    worker.start()
    yield
    _stop.set()


app = FastAPI(
    title="Adaptive Agent Society Engine",
    version=__version__,
    description="Decision workspace API — recommendations, not autonomous actions.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(projects.router)
app.include_router(runs.router)
app.include_router(sources.router)
app.include_router(evidence.router)
app.include_router(branches.router)


@app.get("/")
def root() -> dict[str, str]:
    return {
        "product": "Adaptive Agent Society Engine",
        "docs": "/docs",
        "health": "/health",
    }
