"""Hybrid FTS + vector retrieval over trusted evidence only. Context packs for Phase 3."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import EvidenceSource, Run
from app.schemas.contracts import ContextPack, EvidenceChunk
from app.services.events import emit
from app.services.retrieval.embeddings import cosine, get_embedder, get_reranker
from app.services.telemetry import record_cache, record_retrieval_hit
from app.services.trust_gate import to_evidence_chunk

_pack_cache: dict[tuple[str, str, str], ContextPack] = {}


def _vector_literal(values: list[float]) -> str:
    return "[" + ",".join(str(float(v)) for v in values) + "]"


def index_trusted_chunks(db: Session, run: Run) -> int:
    embedder = get_embedder()
    trusted = (
        db.query(EvidenceSource)
        .filter(
            EvidenceSource.run_id == run.id,
            EvidenceSource.trust_status == "trusted",
        )
        .all()
    )
    texts = [row.content or "" for row in trusted]
    if not texts:
        emit(db, run, "evidence", {"indexed": 0, "snapshot_version": run.snapshot_version})
        return 0
    vectors = embedder.embed(texts)
    bind = db.get_bind()
    for row, vector in zip(trusted, vectors, strict=True):
        row.embedding = vector
        if bind.dialect.name == "postgresql":
            try:
                db.execute(
                    text(
                        "UPDATE evidence_sources SET embedding_vec = CAST(:vec AS vector) "
                        "WHERE id = :id"
                    ),
                    {"vec": _vector_literal(vector), "id": row.id},
                )
            except Exception:
                pass
    emit(
        db,
        run,
        "evidence",
        {"indexed": len(trusted), "snapshot_version": run.snapshot_version},
    )
    return len(trusted)


def _fts_score(query: str, text: str) -> float:
    tokens = [t for t in query.lower().split() if t]
    if not tokens or not text:
        return 0.0
    hay = text.lower()
    hits = sum(1 for token in tokens if token in hay)
    return hits / len(tokens)


def _postgres_fts_scores(db: Session, run: Run, query: str) -> dict[str, float]:
    if db.get_bind().dialect.name != "postgresql" or not query.strip():
        return {}
    try:
        result = db.execute(
            text("""
                SELECT id,
                       ts_rank_cd(
                           to_tsvector('english', coalesce(content, '')),
                           websearch_to_tsquery('english', :q)
                       ) AS rank
                FROM evidence_sources
                WHERE run_id = :run_id
                  AND trust_status = 'trusted'
                  AND snapshot_version IS NOT DISTINCT FROM :snap
                """),
            {"q": query, "run_id": run.id, "snap": run.snapshot_version},
        )
        return {str(row[0]): float(row[1] or 0.0) for row in result}
    except Exception:
        return {}


def retrieve_context_pack(
    db: Session,
    run: Run,
    *,
    role: str,
    query: str,
    limit: int = 8,
    evidence_filters: dict[str, object] | None = None,
    recipient_agent_id: str | None = None,
) -> ContextPack:
    """Return trusted-only chunks. Quarantined/rejected never enter shared context."""
    cache_key = (run.id, run.snapshot_version or "", f"{role}:{query}:{limit}")
    cached = _pack_cache.get(cache_key)
    if cached is not None:
        record_cache("semantic_hit")
        return cached.model_copy(update={"recipient_agent_id": recipient_agent_id})
    record_cache("semantic_miss")
    trusted = (
        db.query(EvidenceSource)
        .filter(
            EvidenceSource.run_id == run.id,
            EvidenceSource.trust_status == "trusted",
            EvidenceSource.snapshot_version == run.snapshot_version,
        )
        .all()
    )
    filters = evidence_filters or {}
    allowed_classes = filters.get("source_class")
    if isinstance(allowed_classes, str):
        allowed_classes = [allowed_classes]
    if isinstance(allowed_classes, list) and allowed_classes:
        trusted = [row for row in trusted if row.source_class in allowed_classes]
    embedder = get_embedder()
    query_vec = embedder.embed([query])[0]
    fts_sql = _postgres_fts_scores(db, run, query)
    scored: list[tuple[float, EvidenceSource]] = []
    for row in trusted:
        vec = row.embedding or []
        lexical = fts_sql.get(row.id, _fts_score(query, row.content or ""))
        if row.id in fts_sql:
            lexical = min(1.0, lexical * 8.0)
        hybrid = 0.5 * cosine(query_vec, vec) + 0.5 * lexical
        scored.append((hybrid, row))
    scored.sort(key=lambda item: item[0], reverse=True)
    shortlisted = [row for _score, row in scored[: max(limit * 2, limit)]]
    rerank_scores = get_reranker().rerank(query, [row.content or "" for row in shortlisted])
    ranked = sorted(
        zip(rerank_scores, shortlisted, strict=True),
        key=lambda item: item[0],
        reverse=True,
    )
    chunks: list[EvidenceChunk] = [to_evidence_chunk(row) for _score, row in ranked[:limit]]
    record_retrieval_hit(len(chunks))
    pack = ContextPack(
        role=role,
        snapshot_version=run.snapshot_version or "",
        chunks=chunks,
        recipient_agent_id=recipient_agent_id,
        query=query,
    )
    _pack_cache[cache_key] = pack
    return pack
