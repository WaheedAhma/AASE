"""Embedding backends — FlagEmbedding models are loaded once per process."""

from __future__ import annotations

import functools
import hashlib
import math
from typing import Protocol

from app.config import settings


class EmbeddingBackend(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]: ...


class RerankBackend(Protocol):
    def rerank(self, query: str, texts: list[str]) -> list[float]: ...


def _hash_vector(text: str, dims: int) -> list[float]:
    digest = hashlib.sha256(text.encode("utf-8")).digest()
    values: list[float] = []
    seed = digest
    while len(values) < dims:
        for byte in seed:
            values.append((byte / 127.5) - 1.0)
            if len(values) >= dims:
                break
        seed = hashlib.sha256(seed).digest()
    norm = math.sqrt(sum(v * v for v in values)) or 1.0
    return [v / norm for v in values[:dims]]


class StubEmbeddingBackend:
    def embed(self, texts: list[str]) -> list[list[float]]:
        return [_hash_vector(text, settings.aase_embedding_dims) for text in texts]


class StubRerankBackend:
    def rerank(self, query: str, texts: list[str]) -> list[float]:
        q_tokens = set(query.lower().split())
        scores: list[float] = []
        for text in texts:
            tokens = set(text.lower().split())
            if not tokens:
                scores.append(0.0)
                continue
            scores.append(len(q_tokens & tokens) / max(len(q_tokens), 1))
        return scores


@functools.lru_cache(maxsize=1)
def _bge_m3_model() -> object:
    from FlagEmbedding import BGEM3FlagModel

    return BGEM3FlagModel("BAAI/bge-m3", use_fp16=True)


@functools.lru_cache(maxsize=1)
def _bge_reranker() -> object:
    from FlagEmbedding import FlagReranker

    return FlagReranker("BAAI/bge-reranker-v2-m3", use_fp16=True)


class FlagEmbeddingBackend:
    def embed(self, texts: list[str]) -> list[list[float]]:
        try:
            model = _bge_m3_model()
        except ImportError:
            return StubEmbeddingBackend().embed(texts)
        encode = getattr(model, "encode", None)
        if encode is None:
            return StubEmbeddingBackend().embed(texts)
        output = encode(texts)
        dense = output.get("dense_vecs") if isinstance(output, dict) else output
        if dense is None:
            return StubEmbeddingBackend().embed(texts)
        return [list(map(float, row)) for row in dense]


class FlagRerankBackend:
    def rerank(self, query: str, texts: list[str]) -> list[float]:
        try:
            reranker = _bge_reranker()
        except ImportError:
            return StubRerankBackend().rerank(query, texts)
        compute = getattr(reranker, "compute_score", None)
        if compute is None:
            return StubRerankBackend().rerank(query, texts)
        pairs = [[query, text] for text in texts]
        scores = compute(pairs, normalize=True)
        if isinstance(scores, float):
            return [float(scores)]
        return [float(s) for s in scores]


def get_embedder() -> EmbeddingBackend:
    if settings.aase_embedding_backend == "flagembedding":
        return FlagEmbeddingBackend()
    return StubEmbeddingBackend()


def get_reranker() -> RerankBackend:
    if settings.aase_embedding_backend == "flagembedding":
        return FlagRerankBackend()
    return StubRerankBackend()


def cosine(left: list[float], right: list[float]) -> float:
    if not left or not right:
        return 0.0
    n = min(len(left), len(right))
    dot = sum(left[i] * right[i] for i in range(n))
    return max(0.0, min(1.0, (dot + 1.0) / 2.0))
