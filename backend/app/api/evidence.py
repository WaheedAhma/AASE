"""GET /v1/runs/{id}/evidence — trusted sources plus empty claims until Phase 4."""

from __future__ import annotations

from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Claim, EvidenceSource, Run
from app.services.retrieval import retrieve_context_pack

router = APIRouter(prefix="/v1/runs", tags=["evidence"])


@router.get("/{run_id}/evidence")
def get_run_evidence(run_id: UUID, db: Session = Depends(get_db)) -> dict[str, Any]:
    run = db.get(Run, str(run_id))
    if run is None:
        raise HTTPException(status_code=404, detail="run not found")
    sources = (
        db.query(EvidenceSource)
        .filter(EvidenceSource.run_id == str(run_id))
        .order_by(EvidenceSource.created_at.asc())
        .all()
    )
    claims = db.query(Claim).filter(Claim.run_id == str(run_id)).all()
    pack = retrieve_context_pack(db, run, role="analyst", query=run.query)
    return {
        "run_id": run.id,
        "snapshot_version": run.snapshot_version,
        "sources": [
            {
                "id": row.id,
                "uri": row.uri,
                "title": row.title,
                "source_class": row.source_class,
                "trust_status": row.trust_status,
                "snapshot_version": row.snapshot_version,
                "content": row.content,
                "provenance": row.provenance,
                "created_at": row.created_at.isoformat() if row.created_at else None,
                "fingerprint_sha256": row.fingerprint_sha256,
            }
            for row in sources
        ],
        "trusted_context_pack": pack.model_dump(mode="json"),
        "claims": [row.payload for row in claims],
    }
