from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.models import Base

engine: Engine
SessionLocal: sessionmaker[Session]


def _make_engine(url: str) -> Engine:
    connect_args: dict[str, object] = {}
    kwargs: dict[str, object] = {"future": True, "pool_pre_ping": True}
    if url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
        if ":memory:" in url or url in {"sqlite://", "sqlite:///:memory:"}:
            kwargs["poolclass"] = StaticPool
            url = "sqlite://"
    kwargs["connect_args"] = connect_args
    return create_engine(url, **kwargs)


def configure_engine(url: str | None = None) -> None:
    """Rebuild the engine (used by tests and after env overrides)."""
    global engine, SessionLocal
    engine = _make_engine(url or settings.database_url)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)


configure_engine()

if settings.database_url.startswith("sqlite"):

    @event.listens_for(Engine, "connect")
    def _sqlite_fk(dbapi_connection: object, _connection_record: object) -> None:
        cursor = dbapi_connection.cursor()  # type: ignore[attr-defined]
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def _ensure_model_calls_agent_id() -> None:
    """Additive column for existing SQLite files created before ModelCall.agent_id."""
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    if "model_calls" not in inspector.get_table_names():
        return
    columns = {col["name"] for col in inspector.get_columns("model_calls")}
    if "agent_id" in columns:
        return
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE model_calls ADD COLUMN agent_id VARCHAR(128)"))


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    _ensure_model_calls_agent_id()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
