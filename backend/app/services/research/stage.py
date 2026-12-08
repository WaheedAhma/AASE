"""Stage 4 Research — public web + project sources into raw_candidate_evidence."""

from __future__ import annotations

import hashlib
from typing import Any

from sqlalchemy.orm import Session

from app.config import settings
from app.models import RawCandidateEvidence, Run
from app.schemas.contracts import ProblemSpec
from app.services.degradation import evidence_limitation
from app.services.events import emit
from app.services.research.extract import ExtractTool
from app.services.research.fetch import FetchError, FetchTool
from app.services.research.robots import robots_allowed
from app.services.research.search import SearchTool, SearchUnavailable
from app.services.research.source_class import classify_web_url
from app.services.research.ssrf import UnsafeUrl


def _fingerprint(text: str) -> str:
    canonical = " ".join(text.lower().split())
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def _persist_candidate(
    db: Session,
    *,
    project_id: str,
    run_id: str,
    uri: str | None,
    source_class: str,
    mime: str | None,
    title: str | None,
    text: str,
    provenance: dict[str, Any],
    http_status: int | None,
    robots_ok: bool,
) -> RawCandidateEvidence:
    row = RawCandidateEvidence(
        project_id=project_id,
        run_id=run_id,
        uri=uri,
        source_class=source_class,
        mime=mime,
        title=title,
        text=text,
        provenance=provenance,
        http_status=http_status,
        robots_allowed=robots_ok,
        fingerprint_sha256=_fingerprint(text),
    )
    db.add(row)
    db.flush()
    return row


def _attach_project_sources(db: Session, run: Run) -> int:
    existing = (
        db.query(RawCandidateEvidence)
        .filter(
            RawCandidateEvidence.project_id == run.project_id,
            RawCandidateEvidence.run_id.is_(None),
        )
        .all()
    )
    copied = 0
    for row in existing:
        clone = RawCandidateEvidence(
            project_id=run.project_id,
            run_id=run.id,
            uri=row.uri,
            source_class=row.source_class,
            mime=row.mime,
            title=row.title,
            text=row.text,
            provenance=dict(row.provenance or {}),
            http_status=row.http_status,
            robots_allowed=row.robots_allowed,
            fingerprint_sha256=row.fingerprint_sha256,
        )
        db.add(clone)
        copied += 1
    db.flush()
    return copied


def run_research_stage(
    db: Session,
    run: Run,
    spec: ProblemSpec,
    *,
    search: SearchTool | None = None,
    fetch: FetchTool | None = None,
    extract: ExtractTool | None = None,
) -> dict[str, Any]:
    search = search or SearchTool()
    fetch = fetch or FetchTool()
    extract = extract or ExtractTool()
    limitations: list[str] = []
    stored = 0

    include_project = spec.include_project_sources
    if include_project:
        stored += _attach_project_sources(db, run)

    web_ok = spec.source_policy in {"web_allowed", "web_required"}
    if web_ok and not settings.aase_live_research:
        limitations.append("web_search_disabled")
    elif web_ok:
        search_q = " ".join(
            part for part in [run.query, spec.objective, " ".join(spec.geography or [])] if part
        ).strip()
        try:
            hits = search.search(search_q)
        except SearchUnavailable:
            hits = []
            limitations.append("web_search_unavailable")
            evidence_limitation(db, run, "web_search_unavailable")
        if web_ok and not hits and "web_search_unavailable" not in limitations:
            limitations.append("no_web_hits")
        for hit in hits:
            text = hit.snippet or ""
            result_url = hit.url
            status_code: int | None = None
            mime = "text/plain"
            title = hit.title
            robots_ok = True
            provenance: dict[str, Any] = {"snippet": hit.snippet}
            try:
                if not robots_allowed(hit.url, fetch.fetch_bytes):
                    limitations.append(f"robots_disallow:{hit.url}")
                    robots_ok = False
                else:
                    result = fetch.fetch(hit.url)
                    html = result.body.decode("utf-8", errors="replace")
                    extracted, meta = extract.extract(html, url=str(result.url))
                    if extracted.strip():
                        text = extracted
                    result_url = str(result.url)
                    status_code = result.status_code
                    mime = result.content_type
                    title = str(meta.get("title") or hit.title)
                    provenance = dict(meta.get("provenance") or {}) | {"snippet": hit.snippet}
                    if result.last_modified:
                        provenance["http_last_modified"] = result.last_modified
            except (UnsafeUrl, FetchError) as exc:
                limitations.append(str(exc))
            if not text.strip():
                text = f"{title} {result_url}".strip()
            if not text.strip():
                continue
            _persist_candidate(
                db,
                project_id=run.project_id,
                run_id=run.id,
                uri=result_url,
                source_class=classify_web_url(result_url),
                mime=mime,
                title=title,
                text=text,
                provenance=provenance,
                http_status=status_code,
                robots_ok=robots_ok,
            )
            stored += 1

    if spec.source_policy == "web_required" and stored == 0:
        limitations.append("web_required_but_no_evidence")

    extra = {"stored_candidates": stored, "limitations": limitations}
    emit(db, run, "research", extra)
    return extra
