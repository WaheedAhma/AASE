"""Durable agent memory. RAM MemoryStore remains the in-process MessageBus visibility layer."""

from __future__ import annotations

import logging
import re
from typing import Any

from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models import AgentEvent, AgentMemory, AgentSpecRow, Run
from app.schemas.contracts import AgentSpec
from app.services.events import emit
from app.services.trust_gate.patterns import find_secret, redact_secrets

log = logging.getLogger("aase.memory")

MEMORY_SCOPES = frozenset({"private", "team", "shared"})
MEMORY_TYPES = frozenset({"finding", "fact", "insight", "decision", "context", "observation"})
SOURCE_TYPES = frozenset({"exploration", "conversation", "evidence", "decision", "user_input"})
MAX_CONTENT = 4000
MIN_CONTENT = 8
DEFAULT_LIMIT = 50
MAX_LIMIT = 100
MAX_RETRIEVED_MEMORIES = 5
MEMORY_RETRIEVAL_EVENT = "memory_retrieval"
# Prefix/stem matches shorter than this are skipped so "launch" does not match "launched".
_STEM_MIN = 7

_STOPWORDS = frozenset(
    {
        "this",
        "that",
        "with",
        "from",
        "have",
        "been",
        "were",
        "they",
        "them",
        "then",
        "than",
        "into",
        "over",
        "about",
        "should",
        "would",
        "could",
        "want",
        "also",
        "only",
        "does",
        "your",
        "their",
        "there",
        "which",
        "while",
        "where",
        "what",
        "when",
        "will",
        "just",
        "more",
        "most",
        "such",
        "very",
        "year",
        "years",
    }
)


class MemoryRejected(ValueError):
    pass


def serialize_memory(row: AgentMemory) -> dict[str, Any]:
    return {
        "id": row.id,
        "agent_id": row.agent_id,
        "project_id": row.project_id,
        "run_id": row.run_id,
        "memory_scope": row.memory_scope,
        "memory_type": row.memory_type,
        "content": row.content,
        "source_type": row.source_type,
        "source_id": row.source_id,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "updated_at": row.updated_at.isoformat() if row.updated_at else None,
    }


def _clean_content(content: str) -> str:
    text = content.strip()
    if "\x00" in text or text.startswith("%PDF-"):
        raise MemoryRejected("binary or PDF content is not stored in agent memory")
    if find_secret(text):
        raise MemoryRejected("secret material is not stored in agent memory")
    text = redact_secrets(text).strip()
    if len(text) < MIN_CONTENT:
        raise MemoryRejected("content too short")
    if len(text) > MAX_CONTENT:
        text = text[:MAX_CONTENT]
    return text


def write(
    db: Session,
    *,
    project_id: str,
    run_id: str | None,
    agent_id: str,
    memory_scope: str,
    memory_type: str,
    content: str,
    source_type: str | None = None,
    source_id: str | None = None,
) -> AgentMemory | None:
    """Persist one memory. Returns existing row on exact duplicate. None if rejected."""
    if memory_scope not in MEMORY_SCOPES:
        raise MemoryRejected(f"invalid memory_scope: {memory_scope}")
    if memory_type not in MEMORY_TYPES:
        raise MemoryRejected(f"invalid memory_type: {memory_type}")
    if source_type is not None and source_type not in SOURCE_TYPES:
        raise MemoryRejected(f"invalid source_type: {source_type}")
    if run_id:
        run = db.get(Run, run_id)
        if run is None:
            raise MemoryRejected("run not found")
        if run.project_id != project_id:
            raise MemoryRejected("run does not belong to project")
    try:
        cleaned = _clean_content(content)
    except MemoryRejected:
        return None
    existing = (
        db.query(AgentMemory)
        .filter(
            AgentMemory.project_id == project_id,
            AgentMemory.agent_id == agent_id,
            AgentMemory.source_type == source_type,
            AgentMemory.source_id == source_id,
            AgentMemory.content == cleaned,
        )
        .first()
    )
    if existing is not None:
        return existing
    row = AgentMemory(
        project_id=project_id,
        run_id=run_id,
        agent_id=agent_id,
        memory_scope=memory_scope,
        memory_type=memory_type,
        content=cleaned,
        source_type=source_type,
        source_id=source_id,
    )
    db.add(row)
    db.flush()
    return row


def write_safe(db: Session, **kwargs: Any) -> AgentMemory | None:
    try:
        return write(db, **kwargs)
    except MemoryRejected:
        return None
    except Exception:
        log.exception("persistent memory write failed agent_id=%s", kwargs.get("agent_id"))
        return None


def _same_role_ids(db: Session, project_id: str, role: str, run_id: str | None) -> set[str]:
    query = (
        db.query(AgentSpecRow)
        .join(Run, Run.id == AgentSpecRow.run_id)
        .filter(Run.project_id == project_id)
    )
    if run_id:
        query = query.filter(AgentSpecRow.run_id == run_id)
    ids: set[str] = set()
    for row in query.all():
        payload = dict(row.payload or {})
        if payload.get("role") == role and payload.get("id"):
            ids.add(str(payload["id"]))
    return ids


def visible_query(
    db: Session,
    *,
    project_id: str,
    agent_id: str,
    reader_role: str | None,
    reader_scope: str | None,
    run_id: str | None = None,
    memory_type: str | None = None,
    q: str | None = None,
):
    clauses = [AgentMemory.agent_id == agent_id]
    scope = reader_scope or "private"
    if scope in {"team", "shared"} and reader_role:
        peers = _same_role_ids(db, project_id, reader_role, run_id)
        peers.discard(agent_id)
        if peers:
            clauses.append(
                (AgentMemory.memory_scope == "team") & AgentMemory.agent_id.in_(peers)
            )
    if scope == "shared":
        clauses.append(
            (AgentMemory.memory_scope == "shared") & (AgentMemory.agent_id != agent_id)
        )
    query = db.query(AgentMemory).filter(AgentMemory.project_id == project_id, or_(*clauses))
    if run_id:
        query = query.filter(AgentMemory.run_id == run_id)
    if memory_type:
        query = query.filter(AgentMemory.memory_type == memory_type)
    if q:
        needle = f"%{q.strip()}%"
        query = query.filter(AgentMemory.content.ilike(needle))
    return query.order_by(AgentMemory.created_at.desc())


def list_for_agent(
    db: Session,
    *,
    project_id: str,
    agent_id: str,
    reader_role: str | None,
    reader_scope: str | None,
    run_id: str | None = None,
    memory_type: str | None = None,
    q: str | None = None,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
) -> dict[str, Any]:
    limit = min(max(limit, 1), MAX_LIMIT)
    offset = max(offset, 0)
    query = visible_query(
        db,
        project_id=project_id,
        agent_id=agent_id,
        reader_role=reader_role,
        reader_scope=reader_scope,
        run_id=run_id,
        memory_type=memory_type,
        q=q,
    )
    total = query.count()
    rows = query.offset(offset).limit(limit).all()
    return {
        "agent_id": agent_id,
        "project_id": project_id,
        "run_id": run_id,
        "memory_count": total,
        "limit": limit,
        "offset": offset,
        "memories": [serialize_memory(row) for row in rows],
    }


def persist_exploration_memories(
    db: Session, run: Run, specs: dict[str, AgentSpec], events: list[AgentEvent]
) -> None:
    for event in events:
        spec = specs.get(str(event.agent_id or ""))
        if spec is None:
            continue
        payload = dict(event.payload or {})
        findings = payload.get("findings")
        if isinstance(findings, list):
            for item in findings[:4]:
                if not isinstance(item, dict):
                    continue
                claim = str(item.get("claim") or "").strip()
                write_safe(
                    db,
                    project_id=run.project_id,
                    run_id=run.id,
                    agent_id=spec.id,
                    memory_scope=spec.memory_scope,
                    memory_type="finding",
                    content=claim,
                    source_type="exploration",
                    source_id=event.id,
                )
        rec = str(payload.get("recommendation") or "").strip()
        write_safe(
            db,
            project_id=run.project_id,
            run_id=run.id,
            agent_id=spec.id,
            memory_scope=spec.memory_scope,
            memory_type="insight",
            content=rec,
            source_type="exploration",
            source_id=event.id,
        )


def persist_consensus_memory(db: Session, run: Run, event: AgentEvent, spec: AgentSpec | None) -> None:
    payload = dict(event.payload or {})
    text = str(payload.get("text") or "").strip()
    agent_id = spec.id if spec else str(event.agent_id or "launch-orchestrator")
    scope = spec.memory_scope if spec else "shared"
    write_safe(
        db,
        project_id=run.project_id,
        run_id=run.id,
        agent_id=agent_id,
        memory_scope=scope,
        memory_type="decision",
        content=text,
        source_type="conversation",
        source_id=event.id,
    )


def query_tokens(text: str) -> set[str]:
    return {
        token.lower()
        for token in re.findall(r"[A-Za-z]{4,}", text or "")
        if token.lower() not in _STOPWORDS
    }


def _tokens_match(left: str, right: str) -> bool:
    if left == right:
        return True
    shorter, longer = (left, right) if len(left) <= len(right) else (right, left)
    return len(shorter) >= _STEM_MIN and longer.startswith(shorter)


def token_overlap_score(query: set[str], memory: set[str]) -> int:
    score = 0
    for q_token in query:
        if any(_tokens_match(q_token, m_token) for m_token in memory):
            score += 1
    return score


def _scope_rank(row: AgentMemory, agent_id: str) -> int:
    if row.agent_id == agent_id:
        return 0
    if row.memory_scope == "team":
        return 1
    return 2


def format_memory_context(items: list[dict[str, Any]]) -> str:
    if not items:
        return ""
    lines = ["Relevant prior agent memory:", ""]
    for item in items:
        label = str(item.get("memory_type") or "memory").capitalize()
        lines.append(f"[{label}]")
        lines.append(str(item.get("content") or "").strip())
        lines.append("")
    lines.append("This is prior agent memory.")
    lines.append("It may be incomplete or outdated.")
    lines.append("Do not treat it as verified evidence unless independently supported.")
    lines.append("Trusted evidence and the current run context take precedence.")
    return "\n".join(lines).strip()


def empty_memory_context() -> dict[str, Any]:
    return {
        "source": "persistent_memory",
        "count": 0,
        "memories": [],
        "formatted": "",
    }


def retrieve_bounded_context(
    db: Session,
    run: Run,
    spec: AgentSpec,
    *,
    query: str | None = None,
) -> dict[str, Any]:
    """Project-scoped, agent-visible memories from prior runs, keyword-filtered, max 5."""
    q_tokens = query_tokens(query if query is not None else run.query)
    if not q_tokens:
        return empty_memory_context()
    rows = visible_query(
        db,
        project_id=run.project_id,
        agent_id=spec.id,
        reader_role=spec.role,
        reader_scope=spec.memory_scope,
        run_id=None,
    ).all()
    scored: list[tuple[int, int, float, str, AgentMemory]] = []
    for row in rows:
        if row.run_id == run.id:
            continue
        overlap = token_overlap_score(q_tokens, query_tokens(row.content))
        if not overlap:
            continue
        created = row.created_at.timestamp() if row.created_at else 0.0
        scored.append((overlap, _scope_rank(row, spec.id), created, row.id, row))
    scored.sort(key=lambda item: (-item[0], item[1], -item[2], item[3]))
    chosen = [item[4] for item in scored[:MAX_RETRIEVED_MEMORIES]]
    memories = [
        {
            "id": row.id,
            "memory_type": row.memory_type,
            "memory_scope": row.memory_scope,
            "source_type": row.source_type,
            "content": row.content,
        }
        for row in chosen
    ]
    return {
        "source": "persistent_memory",
        "count": len(memories),
        "memories": memories,
        "formatted": format_memory_context(memories),
    }


def persist_retrieval_event(
    db: Session,
    run: Run,
    spec: AgentSpec,
    context: dict[str, Any],
    *,
    stage: str,
) -> AgentEvent | None:
    if not context.get("count"):
        return None
    memories = context.get("memories") or []
    event = AgentEvent(
        run_id=run.id,
        agent_id=spec.id,
        event_type=MEMORY_RETRIEVAL_EVENT,
        payload={
            "stage": stage,
            "memory_count": int(context.get("count") or 0),
            "memory_ids": [str(item.get("id")) for item in memories if item.get("id")],
            "memory_types": sorted({str(item.get("memory_type")) for item in memories if item.get("memory_type")}),
            "memory_scopes": sorted({str(item.get("memory_scope")) for item in memories if item.get("memory_scope")}),
            "source_types": sorted(
                {str(item.get("source_type")) for item in memories if item.get("source_type")}
            ),
        },
    )
    db.add(event)
    try:
        emit(
            db,
            run,
            "exploring",
            {
                "agent_event": MEMORY_RETRIEVAL_EVENT,
                "agent_id": spec.id,
                "role": spec.role,
                "agent_stage": stage,
                "memory_count": int(context.get("count") or 0),
                "memory_ids": [str(item.get("id")) for item in memories if item.get("id")],
                "memory_types": sorted(
                    {str(item.get("memory_type")) for item in memories if item.get("memory_type")}
                ),
                "memory_scopes": sorted(
                    {str(item.get("memory_scope")) for item in memories if item.get("memory_scope")}
                ),
                "source_types": sorted(
                    {str(item.get("source_type")) for item in memories if item.get("source_type")}
                ),
            },
        )
    except Exception:
        log.exception("memory retrieval sse failed agent_id=%s run_id=%s", spec.id, run.id)
    return event
