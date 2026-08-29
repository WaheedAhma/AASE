"""SearXNG JSON API client."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import httpx

from app.config import settings


@dataclass(frozen=True)
class SearchHit:
    url: str
    title: str
    snippet: str


class SearchUnavailable(RuntimeError):
    """SearXNG or the search transport failed. Master doc §23."""


class SearchTool:
    def __init__(
        self, base_url: str | None = None, transport: httpx.BaseTransport | None = None
    ) -> None:
        self.base_url = (base_url or settings.searxng_url).rstrip("/")
        self._transport = transport

    def search(self, query: str, *, limit: int | None = None) -> list[SearchHit]:
        if not query.strip():
            return []
        cap = limit if limit is not None else settings.aase_search_result_limit
        params = {"q": query, "format": "json", "language": "en"}
        try:
            with httpx.Client(
                timeout=settings.aase_http_timeout_seconds,
                transport=self._transport,
            ) as client:
                response = client.get(f"{self.base_url}/search", params=params)
                response.raise_for_status()
                payload: dict[str, Any] = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise SearchUnavailable(str(exc)) from exc
        hits: list[SearchHit] = []
        for row in payload.get("results") or []:
            url = str(row.get("url") or "")
            if not url:
                continue
            hits.append(
                SearchHit(
                    url=url,
                    title=str(row.get("title") or url),
                    snippet=str(row.get("content") or ""),
                )
            )
            if len(hits) >= cap:
                break
        return hits
