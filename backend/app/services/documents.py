"""Document parsing — Docling when installed, builtin fallbacks for tests/CI."""

from __future__ import annotations

import csv
import io
import tempfile
import zipfile
from dataclasses import dataclass
from pathlib import Path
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
    "application/octet-stream",
}


def _local_tag(tag: str) -> str:
    return tag.split("}")[-1]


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


def _shared_strings(zf: zipfile.ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in zf.namelist():
        return []
    root = ElementTree.fromstring(zf.read("xl/sharedStrings.xml"))
    shared: list[str] = []
    for si in root.iter():
        if _local_tag(si.tag) != "si":
            continue
        shared.append(
            "".join(t.text or "" for t in si.iter() if _local_tag(t.tag) == "t")
        )
    return shared


def _xlsx_cell_text(cell: ElementTree.Element, shared: list[str]) -> str:
    kind = cell.get("t")
    if kind == "s":
        node = next((c for c in cell if _local_tag(c.tag) == "v"), None)
        if node is None or node.text is None:
            return ""
        try:
            idx = int(node.text)
        except ValueError:
            return ""
        if 0 <= idx < len(shared):
            return shared[idx]
        return ""
    if kind == "inlineStr":
        return "".join(t.text or "" for t in cell.iter() if _local_tag(t.tag) == "t")
    node = next((c for c in cell if _local_tag(c.tag) == "v"), None)
    return (node.text or "").strip() if node is not None else ""


def _xlsx_text(data: bytes) -> str:
    rows_out: list[str] = []
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        shared = _shared_strings(zf)
        sheets = sorted(
            n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")
        )
        for name in sheets:
            root = ElementTree.fromstring(zf.read(name))
            for row in root.iter():
                if _local_tag(row.tag) != "row":
                    continue
                values = [
                    _xlsx_cell_text(cell, shared)
                    for cell in row
                    if _local_tag(cell.tag) == "c"
                ]
                line = " | ".join(v for v in values if v)
                if line:
                    rows_out.append(line)
    return "\n".join(rows_out)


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
    suffix = _ext(filename) or ".bin"
    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as handle:
            handle.write(data)
            tmp_path = Path(handle.name)
        converter = DocumentConverter()
        converted = converter.convert(str(tmp_path))
        document = getattr(converted, "document", converted)
        if hasattr(document, "export_to_markdown"):
            text = document.export_to_markdown()
        else:
            text = str(document)
    except Exception:
        return None
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)
    if not str(text).strip():
        return None
    return [
        ParsedChunk(
            text=str(text).strip(),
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
