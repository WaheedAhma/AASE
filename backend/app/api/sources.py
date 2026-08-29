"""POST /v1/projects/{id}/sources — file upload or URL, staging only."""

from __future__ import annotations

from pathlib import Path
from typing import Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.config import settings
from app.db import get_db
from app.models import Project, ProjectSource, RawCandidateEvidence
from app.services.blobstore import default_blob_store
from app.services.clamav import MalwareDetected, ScanUnavailable, scan_bytes
from app.services.documents import ALLOWED_EXTENSIONS, ALLOWED_MIME, DocumentParser
from app.services.research.extract import ExtractTool
from app.services.research.fetch import FetchError, FetchTool
from app.services.research.source_class import classify_web_url
from app.services.research.ssrf import UnsafeUrl
from app.services.trust_gate.canonical import sha256_text

router = APIRouter(prefix="/v1/projects", tags=["sources"])

SOURCE_CLASSES = {
    "user_structured_facts",
    "uploaded_document",
    "primary_official",
    "secondary",
    "community_social",
    "unknown_web",
}


def _validate_class(value: str) -> str:
    if value not in SOURCE_CLASSES:
        raise HTTPException(status_code=422, detail="invalid source_class")
    return value


def _stage_chunks(
    db: Session,
    *,
    project_id: str,
    uri: str | None,
    source_class: str,
    chunks: list[Any],
    http_status: int | None = None,
) -> list[RawCandidateEvidence]:
    rows: list[RawCandidateEvidence] = []
    for chunk in chunks:
        text = chunk.text if hasattr(chunk, "text") else str(chunk)
        provenance = chunk.provenance if hasattr(chunk, "provenance") else {}
        mime = chunk.mime if hasattr(chunk, "mime") else None
        title = chunk.title if hasattr(chunk, "title") else None
        row = RawCandidateEvidence(
            project_id=project_id,
            run_id=None,
            uri=uri,
            source_class=source_class,
            mime=mime,
            title=title,
            text=text,
            provenance=provenance,
            http_status=http_status,
            robots_allowed=True,
            fingerprint_sha256=sha256_text(text),
        )
        db.add(row)
        rows.append(row)
    db.flush()
    return rows


@router.post("/{project_id}/sources", status_code=status.HTTP_201_CREATED)
async def add_project_source(
    project_id: UUID,
    file: UploadFile | None = File(default=None),
    url: str | None = Form(default=None),
    source_class: str = Form(default="uploaded_document"),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    source_class = _validate_class(source_class)
    if file is None and not url:
        raise HTTPException(status_code=422, detail="file or url is required")

    blob = default_blob_store()
    parser = DocumentParser()

    if file is not None:
        filename = file.filename or "upload.bin"
        ext = Path(filename).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(status_code=415, detail="unsupported file type")
        data = await file.read()
        if len(data) > settings.aase_max_upload_bytes:
            raise HTTPException(status_code=413, detail="file too large")
        mime = file.content_type or "application/octet-stream"
        if mime not in ALLOWED_MIME:
            raise HTTPException(status_code=415, detail="unsupported media type")
        try:
            scan_bytes(data, filename)
        except MalwareDetected as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except ScanUnavailable as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        key = blob.put(data, filename=filename, content_type=mime)
        source = ProjectSource(
            id=str(uuid4()),
            project_id=str(project_id),
            filename=filename,
            content_type=mime,
            blob_key=key,
            uri=blob.uri(key),
            source_class=source_class if source_class != "unknown_web" else "uploaded_document",
            size_bytes=len(data),
        )
        db.add(source)
        db.flush()
        chunks = parser.parse(data, filename=filename, mime=mime)
        rows = _stage_chunks(
            db,
            project_id=str(project_id),
            uri=source.uri,
            source_class=source.source_class,
            chunks=chunks,
        )
        return {
            "id": source.id,
            "project_id": source.project_id,
            "filename": source.filename,
            "uri": source.uri,
            "source_class": source.source_class,
            "staged_chunks": len(rows),
        }

    assert url is not None
    fetch = FetchTool()
    extract = ExtractTool()
    try:
        result = fetch.fetch(url)
    except (UnsafeUrl, FetchError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    html = result.body.decode("utf-8", errors="replace")
    text, meta = extract.extract(html, url=str(result.url))
    provenance = dict(meta.get("provenance") or {})
    if result.last_modified:
        provenance["http_last_modified"] = result.last_modified
    class_for_url = (
        source_class if source_class != "uploaded_document" else classify_web_url(str(result.url))
    )
    source = ProjectSource(
        id=str(uuid4()),
        project_id=str(project_id),
        filename=None,
        content_type=result.content_type,
        blob_key=None,
        uri=str(result.url),
        source_class=class_for_url,
        size_bytes=len(result.body),
    )
    db.add(source)
    db.flush()
    chunk = type("C", (), {})()
    chunk.text = text
    chunk.provenance = provenance
    chunk.mime = result.content_type
    chunk.title = str(meta.get("title") or url)
    rows = _stage_chunks(
        db,
        project_id=str(project_id),
        uri=str(result.url),
        source_class=class_for_url,
        chunks=[chunk],
        http_status=result.status_code,
    )
    return {
        "id": source.id,
        "project_id": source.project_id,
        "filename": None,
        "uri": source.uri,
        "source_class": source.source_class,
        "staged_chunks": len(rows),
    }


@router.get("/{project_id}/sources")
def list_project_sources(project_id: UUID, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    rows = (
        db.query(ProjectSource)
        .filter(ProjectSource.project_id == str(project_id))
        .order_by(ProjectSource.created_at.desc())
        .all()
    )
    return [
        {
            "id": row.id,
            "filename": row.filename,
            "uri": row.uri,
            "source_class": row.source_class,
            "size_bytes": row.size_bytes,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        }
        for row in rows
    ]
