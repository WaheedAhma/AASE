"""Vendor-neutral BlobStore. Dev adapter: local filesystem (tech-stack.md)."""

from __future__ import annotations

from pathlib import Path
from typing import Protocol
from uuid import uuid4

from app.config import settings


class BlobStore(Protocol):
    def put(self, data: bytes, *, filename: str, content_type: str) -> str: ...

    def get(self, key: str) -> bytes: ...

    def uri(self, key: str) -> str: ...


class LocalFilesystemBlobStore:
    def __init__(self, root: str | None = None) -> None:
        self.root = Path(root or settings.aase_blob_root)
        self.root.mkdir(parents=True, exist_ok=True)

    def put(self, data: bytes, *, filename: str, content_type: str) -> str:
        key = f"{uuid4().hex}-{Path(filename).name}"
        path = self.root / key
        path.write_bytes(data)
        meta = self.root / f"{key}.meta"
        meta.write_text(content_type, encoding="utf-8")
        return key

    def get(self, key: str) -> bytes:
        path = self.root / key
        if not path.is_file():
            raise FileNotFoundError(key)
        return path.read_bytes()

    def uri(self, key: str) -> str:
        return f"blob://{key}"

    def delete(self, key: str) -> None:
        path = self.root / key
        meta = self.root / f"{key}.meta"
        if path.is_file():
            path.unlink()
        if meta.is_file():
            meta.unlink()


def default_blob_store() -> LocalFilesystemBlobStore:
    return LocalFilesystemBlobStore()
