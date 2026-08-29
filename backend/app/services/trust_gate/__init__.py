"""Trust Gate — promote raw_candidate_evidence into evidence_sources. Master doc §7.2."""

from __future__ import annotations

from uuid import uuid4

from sqlalchemy.orm import Session

from app.models import EvidenceSource, RawCandidateEvidence, Run
from app.schemas.contracts import EvidenceChunk
from app.services.events import emit
from app.services.trust_gate.canonical import hamming64, sha256_text, simhash64
from app.services.trust_gate.classifier import Classifier, get_classifier
from app.services.trust_gate.patterns import find_injection, find_secret, redact_secrets

NEAR_DUP_DISTANCE = 3


def to_evidence_chunk(source: EvidenceSource) -> EvidenceChunk:
    status = (
        source.trust_status
        if source.trust_status in {"trusted", "quarantined", "rejected"}
        else "rejected"
    )
    return EvidenceChunk(
        role="evidence",
        source_id=source.id,
        trust_status=status,  # type: ignore[arg-type]
        source_class=source.source_class,
        uri=source.uri,
        text=source.content or "",
        snapshot_version=source.snapshot_version,
        provenance=dict(source.provenance or {}),
        title=source.title,
        created_at=source.created_at,
    )


def _is_near_duplicate(text: str, existing_hashes: list[int]) -> bool:
    digest = simhash64(text)
    return any(hamming64(digest, other) <= NEAR_DUP_DISTANCE for other in existing_hashes)


def run_trust_gate(
    db: Session,
    run: Run,
    *,
    classifier: Classifier | None = None,
) -> dict[str, int]:
    classify = classifier or get_classifier()
    snapshot = run.snapshot_version or f"snap-{uuid4().hex[:12]}"
    run.snapshot_version = snapshot

    staged = db.query(RawCandidateEvidence).filter(RawCandidateEvidence.run_id == run.id).all()
    existing = db.query(EvidenceSource).filter(EvidenceSource.run_id == run.id).all()
    fingerprints = {row.fingerprint_sha256 for row in existing if row.fingerprint_sha256}
    simhashes = [simhash64(row.content or "") for row in existing if row.content]

    counts = {"trusted": 0, "quarantined": 0, "rejected": 0, "deduplicated": 0}
    for raw in staged:
        text = raw.text or ""
        fingerprint = raw.fingerprint_sha256 or sha256_text(text)
        if fingerprint in fingerprints or _is_near_duplicate(text, simhashes):
            counts["deduplicated"] += 1
            continue

        secret_name = find_secret(text)
        injection = find_injection(text)
        classified_bad = False
        try:
            classified_bad = bool(classify(text))
        except Exception:
            classified_bad = True

        if secret_name:
            status = "rejected"
            stored = redact_secrets(text)
        elif injection or classified_bad:
            status = "quarantined"
            stored = text
        else:
            status = "trusted"
            stored = text

        row = EvidenceSource(
            run_id=run.id,
            uri=raw.uri,
            source_class=raw.source_class,
            trust_status=status,
            snapshot_version=snapshot,
            title=raw.title,
            content=stored,
            provenance=dict(raw.provenance or {}) | {"raw_candidate_id": raw.id},
            fingerprint_sha256=fingerprint,
        )
        db.add(row)
        fingerprints.add(fingerprint)
        simhashes.append(simhash64(text))
        counts[status] += 1
    db.flush()

    emit(
        db,
        run,
        "trust_gate",
        {"snapshot_version": snapshot, **counts},
    )
    return counts
