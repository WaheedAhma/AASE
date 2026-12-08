from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

os.environ.setdefault("DATABASE_URL", "sqlite://")
os.environ.setdefault("AASE_RETENTION_INTERVAL_SECONDS", "36000")
os.environ.setdefault("AASE_SSE_MAX_SECONDS", "2")


@pytest.fixture()
def db_url(tmp_path: Path) -> str:
    return f"sqlite:///{tmp_path.as_posix()}/aase-test.db"


@pytest.fixture()
def client(
    db_url: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[TestClient, None, None]:
    blob = tmp_path / "blob"
    blob.mkdir()
    monkeypatch.setenv("DATABASE_URL", db_url)
    monkeypatch.setenv("AASE_BLOB_ROOT", str(blob))
    monkeypatch.setenv("AASE_LIVE_LLM", "0")
    monkeypatch.setenv("AASE_LIVE_RESEARCH", "0")
    monkeypatch.setenv("AASE_INJECTION_CLASSIFIER", "stub")
    monkeypatch.setenv("AASE_EMBEDDING_BACKEND", "stub")
    from app.services.kill_switch import reset_for_tests
    from app.services.telemetry import reset as reset_telemetry

    reset_for_tests()
    reset_telemetry()
    from app import config
    from app import db as dbmod
    from app.config import Settings

    config.settings = Settings(
        database_url=db_url,
        aase_blob_root=str(blob),
        aase_live_research=False,
        aase_live_llm=False,
        aase_injection_classifier="stub",
        aase_embedding_backend="stub",
    )
    dbmod.configure_engine(db_url)
    dbmod.init_db()

    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def session(client: TestClient) -> Generator[Session, None, None]:
    from app.db import SessionLocal

    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
