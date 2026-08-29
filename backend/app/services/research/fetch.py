"""httpx fetch with timeouts, redirect/size limits, and DNS-pinned SSRF checks. Master doc §20."""

from __future__ import annotations

from dataclasses import dataclass
from urllib.parse import urljoin, urlparse

import httpx

from app.config import settings
from app.services.research.pinning import PinnedHTTPTransport
from app.services.research.rate_limit import wait_for_host
from app.services.research.ssrf import UnsafeUrl, assert_public_url

AUTH_STATUSES = {401, 403}


class FetchError(ValueError):
    pass


@dataclass(frozen=True)
class FetchResult:
    url: str
    body: bytes
    content_type: str
    status_code: int
    last_modified: str | None = None


class FetchTool:
    def __init__(self, transport: httpx.BaseTransport | None = None) -> None:
        self._transport = transport

    def fetch_bytes(self, url: str) -> tuple[bytes, int, str]:
        result = self.fetch(url)
        return result.body, result.status_code, result.content_type

    def fetch(self, url: str) -> FetchResult:
        current = url
        seen: set[str] = set()
        transport = self._transport or PinnedHTTPTransport()
        with httpx.Client(
            timeout=settings.aase_http_timeout_seconds,
            follow_redirects=False,
            transport=transport,
            headers={"User-Agent": "AASEResearchBot/0.1"},
        ) as client:
            for _ in range(settings.aase_http_max_redirects + 1):
                try:
                    assert_public_url(current)
                except UnsafeUrl:
                    raise
                host = urlparse(current).hostname or ""
                wait_for_host(host)
                if current in seen:
                    raise FetchError("redirect loop")
                seen.add(current)
                try:
                    with client.stream("GET", current) as response:
                        if response.status_code in AUTH_STATUSES or response.headers.get(
                            "www-authenticate"
                        ):
                            raise FetchError("authentication-gated or private content is forbidden")
                        if response.status_code in {301, 302, 303, 307, 308}:
                            location = response.headers.get("location")
                            if not location:
                                raise FetchError("redirect without location")
                            current = urljoin(current, location)
                            continue
                        if response.status_code >= 400:
                            raise FetchError(f"http {response.status_code}")
                        content_length = response.headers.get("content-length")
                        if content_length:
                            try:
                                if int(content_length) > settings.aase_http_max_bytes:
                                    raise FetchError("content-length exceeds limit")
                            except ValueError:
                                pass
                        chunks: list[bytes] = []
                        total = 0
                        for piece in response.iter_bytes():
                            total += len(piece)
                            if total > settings.aase_http_max_bytes:
                                raise FetchError("content-length exceeds limit")
                            chunks.append(piece)
                        body = b"".join(chunks)
                        content_type = response.headers.get(
                            "content-type", "application/octet-stream"
                        )
                        last_modified = response.headers.get("last-modified")
                        return FetchResult(
                            url=str(response.url),
                            body=body,
                            content_type=content_type,
                            status_code=response.status_code,
                            last_modified=last_modified,
                        )
                except UnsafeUrl:
                    raise
                except FetchError:
                    raise
                except httpx.HTTPError as exc:
                    raise FetchError(f"fetch failed: {exc}") from exc
        raise FetchError("too many redirects")
