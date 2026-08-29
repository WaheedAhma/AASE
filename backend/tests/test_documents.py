from __future__ import annotations

import io
import zipfile

from app.models import RawCandidateEvidence
from app.services.documents import DocumentParser
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


def _docx(text: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("[Content_Types].xml", "<Types></Types>")
        zf.writestr(
            "word/document.xml",
            (
                '<?xml version="1.0"?><w:document xmlns:w='
                '"http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
                f"<w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>"
            ),
        )
    return buf.getvalue()


def _pptx(text: str) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "ppt/slides/slide1.xml",
            (
                '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
                ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
                f"<a:t>{text}</a:t></p:sld>"
            ),
        )
    return buf.getvalue()


def test_parser_covers_supported_types() -> None:
    parser = DocumentParser()
    cases = {
        "notes.txt": (b"User provided fact: TAM is 40B EUR.", "text/plain"),
        "brief.md": (b"# Brief\n\nSecondary analysis of the market.", "text/markdown"),
        "page.html": (
            b"<html><body><p>Official pricing page lists 19 EUR per seat.</p></body></html>",
            "text/html",
        ),
        "grid.csv": (b"region,share\nDE,0.12\nFR,0.09\n", "text/csv"),
        "memo.docx": (
            _docx("Uploaded memo: launch in Hamburg first."),
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        ),
        "deck.pptx": (
            _pptx("Slide: competitor density is high."),
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ),
        "scan.png": (b"\x89PNG\r\n\x1a\n" + b"fake-image", "image/png"),
        "doc.pdf": (b"%PDF-1.1 Market demand is seasonal %%EOF", "application/pdf"),
    }
    for name, (data, mime) in cases.items():
        chunks = parser.parse(data, filename=name, mime=mime)
        assert chunks, name
        assert chunks[0].text.strip(), name
        assert chunks[0].provenance.get("page") == 1


def test_upload_parse_staging_flow(client: TestClient, session: Session) -> None:
    project_id = client.post("/v1/projects", json={"name": "Sources"}).json()["id"]
    response = client.post(
        f"/v1/projects/{project_id}/sources",
        files={"file": ("facts.txt", b"Structured fact: CAC target is 40 EUR.", "text/plain")},
        data={"source_class": "user_structured_facts"},
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["staged_chunks"] == 1
    assert body["source_class"] == "user_structured_facts"
    rows = session.query(RawCandidateEvidence).filter_by(project_id=project_id).all()
    assert len(rows) == 1
    assert "CAC target" in rows[0].text
    listed = client.get(f"/v1/projects/{project_id}/sources").json()
    assert listed[0]["filename"] == "facts.txt"


def test_xlsx_reads_cell_values_not_shared_table() -> None:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr(
            "xl/worksheets/sheet1.xml",
            (
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                "<sheetData><row r='1'>"
                "<c r='A1'><v>42</v></c>"
                "<c r='B1' t='inlineStr'><is><t>Hamburg launch</t></is></c>"
                "</row></sheetData></worksheet>"
            ),
        )
    chunks = DocumentParser().parse(
        buf.getvalue(),
        filename="grid.xlsx",
        mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    )
    assert chunks
    assert "42" in chunks[0].text
    assert "Hamburg launch" in chunks[0].text


def test_upload_rejects_bad_extension(client: TestClient) -> None:
    project_id = client.post("/v1/projects", json={"name": "Bad file"}).json()["id"]
    response = client.post(
        f"/v1/projects/{project_id}/sources",
        files={"file": ("payload.exe", b"MZ", "application/octet-stream")},
    )
    assert response.status_code == 415
