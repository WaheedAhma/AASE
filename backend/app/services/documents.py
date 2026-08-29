"""Document parsing — Docling when installed, builtin fallbacks for tests/CI."""

from __future__ import annotations

import csv
import io
import zipfile
from dataclasses import dataclass
from typing import Any
from xml.etree import ElementTree

from app.services.research.extract import ExtractTool

ALLOWED_EXTENSIONS = {
    ".pdf",
    ".docx",
    ".pptx",
    ".xlsx",
    ".csv",
    ".txt",
    ".md",
    ".html",
    ".htm",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
}

ALLOWED_MIME = {
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "text/csv",
    "text/plain",
    "text/markdown",
    "text/html",
    "image/png",
    "image/jpeg",
    "image/webp",
}


@dataclass(frozen=True)
class ParsedChunk:
    text: str
    provenance: dict[str, Any]
    title: str | None = None
    mime: str | None = None


def _ext(filename: str) -> str:
    name = filename.lower()
    for ext in ALLOWED_EXTENSIONS:
        if name.endswith(ext):
            return ext
    return ""


def _docx_text(data: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        xml = zf.read("word/document.xml")
    root = ElementTree.fromstring(xml)
    ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
    parts = [node.text or "" for node in root.findall(".//w:t", ns)]
    return " ".join(p.strip() for p in parts if p and p.strip())


def _pptx_text(data: bytes) -> str:
    texts: list[str] = []
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        slides = sorted(
            n for n in zf.namelist() if n.startswith("ppt/slides/slide") and n.endswith(".xml")
        )
        for name in slides:
            root = ElementTree.fromstring(zf.read(name))
            for node in root.iter():
                if node.text and node.text.strip():
                    texts.append(node.text.strip())
    return "\n".join(texts)


def _xlsx_text(data: bytes) -> str:
    texts: list[str] = []
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        shared: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ElementTree.fromstring(zf.read("xl/sharedStrings.xml"))
            ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
            for si in root.findall("m:si", ns):
                shared.append("".join(t.text or "" for t in si.findall(".//m:t", ns)))
        for name in zf.namelist():
            if name.startswith("xl/worksheets/sheet") and name.endswith(".xml"):
                root = ElementTree.fromstring(zf.read(name))
                texts.extend(shared)
    return "\n".join(t for t in texts if t)


def _csv_text(data: bytes) -> str:
    sample = data.decode("utf-8", errors="replace")
    reader = csv.reader(io.StringIO(sample))
    rows = [" | ".join(row) for row in reader]
    return "\n".join(rows)


def _docling_chunks(data: bytes, filename: str, mime: str) -> list[ParsedChunk] | None:
    try:
        from docling.document_converter import DocumentConverter
    except ImportError:
        return None
    try:
        converter = DocumentConverter()
        result = converter.convert_string(data.decode("utf-8", errors="replace"))
        text = str(getattr(result, "document", result))
    except Exception:
        try:
            import tempfile
            from pathlib import Path

            suffix = _ext(filename) or ".bin"
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as handle:
                handle.write(data)
                tmp = Path(handle.name)
            converter = DocumentConverter()
            converted = converter.convert(str(tmp))
            tmp.unlink(missing_ok=True)
            text = converted.document.export_to_markdown()
        except Exception:
            return None
    if not text.strip():
        return None
    return [
        ParsedChunk(
            text=text.strip(),
            provenance={
                "parser": "docling",
                "filename": filename,
                "page": 1,
                "section": "document",
            },
            title=filename,
            mime=mime,
        )
    ]


class DocumentParser:
    def parse(self, data: bytes, *, filename: str, mime: str) -> list[ParsedChunk]:
        docling = _docling_chunks(data, filename, mime)
        if docling:
            return docling
        ext = _ext(filename)
        text = ""
        section = "body"
        if ext in {".txt", ".md"} or mime in {"text/plain", "text/markdown"}:
            text = data.decode("utf-8", errors="replace")
        elif ext in {".html", ".htm"} or mime == "text/html":
            text, _meta = ExtractTool().extract(
                data.decode("utf-8", errors="replace"),
                url=f"file://{filename}",
                allow_playwright=False,
            )
            section = "main"
        elif ext == ".csv" or mime == "text/csv":
            text = _csv_text(data)
            section = "table"
        elif ext == ".docx":
            text = _docx_text(data)
        elif ext == ".pptx":
            text = _pptx_text(data)
        elif ext == ".xlsx":
            text = _xlsx_text(data)
            section = "table"
        elif ext == ".pdf":
            text = data.decode("latin-1", errors="ignore")
            # Keep a bounded extract so tests can seed PDF-like bytes with ASCII text.
            text = "".join(ch if ch.isprintable() or ch in "\n\t" else " " for ch in text)
            text = " ".join(text.split())
        elif ext in {".png", ".jpg", ".jpeg", ".webp"}:
            text = f"Image upload {filename}. OCR is unavailable without Docling."
            section = "image"
        else:
            text = data.decode("utf-8", errors="replace")
        if not text.strip():
            return []
        return [
            ParsedChunk(
                text=text.strip(),
                provenance={
                    "parser": "builtin",
                    "filename": filename,
                    "page": 1,
                    "section": section,
                },
                title=filename,
                mime=mime,
            )
        ]
