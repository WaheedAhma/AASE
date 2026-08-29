"""Trust Gate — promote raw_candidate_evidence into evidence_sources. Master doc §7.2."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy.orm import Session

from app.config import settings
from app.models import EvidenceSource, RawCandidateEvidence, Run
from app.schemas.contracts import EvidenceChunk
from app.services.events import emit
from app.services.trust_gate.canonical import canonicalize_uri, hamming64, sha256_text, simhash64
from app.services.trust_gate.classifier import Classifier, get_classifier
from app.services.trust_gate.patterns import find_injection, find_secret, redact_secrets

NEAR_DUP_DISTANCE = 3
# Unknown web stays out of agent context until corroborated (master doc §7.4).
LOW_TRUST_CLASSES = {"unknown_web"}


def freshness_days(observed_at: datetime | None, *, now: datetime | None = None) -> int | None:
    if observed_at is None:
        return None
    current = now or datetime.now(UTC)
    if observed_at.tzinfo is None:
        observed_at = observed_at.replace(tzinfo=UTC)
    if current.tzinfo is None:
        current = current.replace(tzinfo=UTC)
    return max(0, (current - observed_at).days)


def is_stale(observed_at: datetime | None) -> bool:
    days = freshness_days(observed_at)
    if days is None:
        return False
    return days > settings.aase_evidence_stale_days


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
        observed_at=source.observed_at,
        freshness_days=freshness_days(source.observed_at),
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
    canonical_uris = {canonicalize_uri(row.uri) for row in existing if row.uri}

    counts = {"trusted": 0, "quarantined": 0, "rejected": 0, "deduplicated": 0}
    for raw in staged:
        text = raw.text or ""
        fingerprint = raw.fingerprint_sha256 or sha256_text(text)
        uri_key = canonicalize_uri(raw.uri)
        if fingerprint in fingerprints or _is_near_duplicate(text, simhashes):
            counts["deduplicated"] += 1
            continue
        if uri_key and uri_key in canonical_uris:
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
        elif raw.source_class in LOW_TRUST_CLASSES:
            status = "quarantined"
            stored = text
        else:
            status = "trusted"
            stored = text

        observed = raw.fetched_at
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
            observed_at=observed,
        )
        db.add(row)
        fingerprints.add(fingerprint)
        simhashes.append(simhash64(text))
        if uri_key:
            canonical_uris.add(uri_key)
        counts[status] += 1
    db.flush()

    emit(
        db,
        run,
        "trust_gate",
        {"snapshot_version": snapshot, **counts},
    )
    from app.services.telemetry import record_evidence

    for status, count in counts.items():
        record_evidence(str(status), count=int(count))
    return counts
