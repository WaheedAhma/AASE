"""Hybrid FTS + vector retrieval over trusted evidence only. Context packs for Phase 3."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models import EvidenceSource, Run
from app.schemas.contracts import ContextPack, EvidenceChunk
from app.services.events import emit
from app.services.retrieval.embeddings import cosine, get_embedder, get_reranker
from app.services.trust_gate import to_evidence_chunk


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
    for row, vector in zip(trusted, vectors, strict=True):
        row.embedding = vector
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


def retrieve_context_pack(
    db: Session,
    run: Run,
    *,
    role: str,
    query: str,
    limit: int = 8,
) -> ContextPack:
    """Return trusted-only chunks. Quarantined/rejected never enter shared context."""
    trusted = (
        db.query(EvidenceSource)
        .filter(
            EvidenceSource.run_id == run.id,
            EvidenceSource.trust_status == "trusted",
            EvidenceSource.snapshot_version == run.snapshot_version,
        )
        .all()
    )
    embedder = get_embedder()
    query_vec = embedder.embed([query])[0]
    scored: list[tuple[float, EvidenceSource]] = []
    for row in trusted:
        vec = row.embedding or []
        hybrid = 0.5 * cosine(query_vec, vec) + 0.5 * _fts_score(query, row.content or "")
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
    return ContextPack(
        role=role,
        snapshot_version=run.snapshot_version or "",
        chunks=chunks,
    )
