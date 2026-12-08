from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from threading import Event, Thread

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse

from app import __version__
from app.api import branches, evidence, health, ops, projects, runs, sources
from app.api import metrics as metrics_api
from app.config import settings
from app.db import SessionLocal, init_db
from app.services.retention import purge_unsaved_projects
from app.services.telemetry import setup_otel

_stop = Event()

_OPS_HTML = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>AASE kill switch</title></head>
<body>
<h1>Operator kill switch</h1>
<p>This halt is for operators. It does not execute customer actions.</p>
<p>CLI: <code>python -m tools.ops.kill_switch status|on|off</code></p>
<p>Header <code>X-AASE-Ops-Token</code> required on <code>/v1/ops/kill-switch</code>.</p>
</body></html>
"""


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
    setup_otel()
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
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?$",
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
app.include_router(ops.router)
app.include_router(metrics_api.router)


@app.get("/")
def root() -> dict[str, str]:
    return {
        "product": "Adaptive Agent Society Engine",
        "docs": "/docs",
        "health": "/health",
        "ops": "/ops",
        "metrics": "/metrics",
    }


@app.get("/ops", response_class=HTMLResponse)
def ops_page() -> str:
    return _OPS_HTML
