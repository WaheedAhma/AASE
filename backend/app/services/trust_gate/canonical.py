"""Canonicalization, fingerprints, and SimHash near-duplicate detection."""

from __future__ import annotations

import hashlib
import re
from urllib.parse import urlsplit, urlunsplit


def canonicalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().lower()


def canonicalize_uri(uri: str | None) -> str:
    if not uri:
        return ""
    parts = urlsplit(uri.strip())
    path = parts.path.rstrip("/") or "/"
    return urlunsplit((parts.scheme.lower(), parts.netloc.lower(), path, parts.query, ""))


def sha256_text(text: str) -> str:
    return hashlib.sha256(canonicalize_text(text).encode("utf-8")).hexdigest()


def simhash64(text: str) -> int:
    tokens = canonicalize_text(text).split()
    if not tokens:
        return 0
    vector = [0] * 64
    for token in tokens:
        digest = int.from_bytes(hashlib.md5(token.encode("utf-8")).digest()[:8], "big")
        for bit in range(64):
            vector[bit] += 1 if digest & (1 << bit) else -1
    value = 0
    for bit, weight in enumerate(vector):
        if weight > 0:
            value |= 1 << bit
    return value


def hamming64(left: int, right: int) -> int:
    return (left ^ right).bit_count()
