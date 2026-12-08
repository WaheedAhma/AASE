"""SearXNG JSON API client, with a public-web fallback when SearXNG is down."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import unquote

import httpx

from app.config import settings


@dataclass(frozen=True)
class SearchHit:
    url: str
    title: str
    snippet: str


class SearchUnavailable(RuntimeError):
    """SearXNG or the search transport failed. Master doc §23."""


def _hits_from_ddg(payload: dict[str, Any], cap: int) -> list[SearchHit]:
    hits: list[SearchHit] = []
    abstract = str(payload.get("AbstractURL") or "")
    if abstract:
        hits.append(
            SearchHit(
                url=abstract,
                title=str(payload.get("Heading") or abstract),
                snippet=str(payload.get("AbstractText") or ""),
            )
        )

    def walk(topics: list[Any]) -> None:
        for item in topics:
            if len(hits) >= cap:
                return
            if not isinstance(item, dict):
                continue
            url = str(item.get("FirstURL") or "")
            if url:
                text = str(item.get("Text") or "")
                hits.append(SearchHit(url=url, title=text[:120] or url, snippet=text))
            nested = item.get("Topics")
            if isinstance(nested, list):
                walk(nested)

    walk(list(payload.get("RelatedTopics") or []))
    return hits[:cap]


class SearchTool:
    def __init__(
        self, base_url: str | None = None, transport: httpx.BaseTransport | None = None
    ) -> None:
        self.base_url = (base_url or settings.searxng_url).rstrip("/")
        self._transport = transport

    def _searx_hits(self, query: str, cap: int) -> list[SearchHit]:
        params = {"q": query, "format": "json", "language": "en"}
        with httpx.Client(
            timeout=settings.aase_http_timeout_seconds,
            transport=self._transport,
        ) as client:
            response = client.get(f"{self.base_url}/search", params=params)
            response.raise_for_status()
            payload: dict[str, Any] = response.json()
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

    def _web_fallback(self, query: str, cap: int) -> list[SearchHit]:
        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            )
        }
        hits: list[SearchHit] = []
        seen: set[str] = set()
        try:
            with httpx.Client(timeout=20.0, headers=headers, follow_redirects=True) as client:
                page = client.get("https://html.duckduckgo.com/html/", params={"q": query})
                page.raise_for_status()
                for encoded in re.findall(r"uddg=([^&]+)", page.text):
                    url = unquote(encoded)
                    if not url.startswith("http") or url in seen:
                        continue
                    seen.add(url)
                    hits.append(SearchHit(url=url, title=url.split("/")[2], snippet=""))
                    if len(hits) >= cap:
                        break
                if len(hits) < cap:
                    instant = client.get(
                        "https://api.duckduckgo.com/",
                        params={"q": query, "format": "json", "no_html": "1"},
                    )
                    if instant.status_code < 400:
                        for hit in _hits_from_ddg(instant.json(), cap):
                            if hit.url not in seen:
                                seen.add(hit.url)
                                hits.append(hit)
                            if len(hits) >= cap:
                                break
        except (httpx.HTTPError, ValueError, IndexError, TypeError):
            return hits
        return hits[:cap]

    def search(self, query: str, *, limit: int | None = None) -> list[SearchHit]:
        if not query.strip():
            return []
        cap = limit if limit is not None else settings.aase_search_result_limit
        try:
            hits = self._searx_hits(query, cap)
            if hits:
                return hits
        except (httpx.HTTPError, ValueError) as exc:
            if self._transport is not None:
                raise SearchUnavailable(str(exc)) from exc
            if not settings.aase_live_research:
                raise SearchUnavailable(str(exc)) from exc
        else:
            if self._transport is not None:
                return []
        if not settings.aase_live_research:
            return []
        fallback = self._web_fallback(query, cap)
        if not fallback:
            raise SearchUnavailable("web search fallback returned no hits")
        return fallback
