from __future__ import annotations

import httpx
import pytest
from app.services.research.extract import ExtractTool
from app.services.research.fetch import FetchError, FetchTool
from app.services.research.search import SearchTool
from app.services.research.source_class import classify_web_url
from app.services.research.ssrf import UnsafeUrl, assert_public_url, pinned_connect_host


def test_ssrf_blocks_loopback_and_link_local() -> None:
    with pytest.raises(UnsafeUrl):
        assert_public_url("http://127.0.0.1/secret")
    with pytest.raises(UnsafeUrl):
        pinned_connect_host("127.0.0.1")
    with pytest.raises(UnsafeUrl):
        assert_public_url("http://169.254.169.254/latest/meta-data")
    with pytest.raises(UnsafeUrl):
        assert_public_url("file:///etc/passwd")
    with pytest.raises(UnsafeUrl):
        assert_public_url("http://user:pass@example.com/")


def test_classify_web_url() -> None:
    assert classify_web_url("https://www.fda.gov/label") == "primary_official"
    assert classify_web_url("https://en.wikipedia.org/wiki/X") == "secondary"
    assert classify_web_url("https://reddit.com/r/x") == "community_social"
    assert classify_web_url("https://random.example/post") == "unknown_web"


def test_fetch_rejects_auth_gated(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.research.fetch.assert_public_url", lambda url: url)
    monkeypatch.setattr("app.services.research.fetch.wait_for_host", lambda host: None)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(401, headers={"www-authenticate": "Basic"}, content=b"nope")

    tool = FetchTool(transport=httpx.MockTransport(handler))
    with pytest.raises(FetchError, match="authentication-gated"):
        tool.fetch("https://example.com/private")


def test_fetch_enforces_size_and_redirect_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.research.fetch.assert_public_url", lambda url: url)
    monkeypatch.setattr("app.services.research.fetch.wait_for_host", lambda host: None)
    monkeypatch.setattr("app.services.research.fetch.settings.aase_http_max_bytes", 32)
    monkeypatch.setattr("app.services.research.fetch.settings.aase_http_max_redirects", 1)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/go":
            return httpx.Response(302, headers={"location": "/next"})
        if request.url.path == "/next":
            return httpx.Response(302, headers={"location": "/too-far"})
        return httpx.Response(200, content=b"x" * 64)

    tool = FetchTool(transport=httpx.MockTransport(handler))
    with pytest.raises(FetchError, match="too many redirects"):
        tool.fetch("https://example.com/go")
    with pytest.raises(FetchError, match="content-length"):
        tool.fetch("https://example.com/big")


def test_ddg_related_topics_parse() -> None:
    from app.services.research.search import _hits_from_ddg

    hits = _hits_from_ddg(
        {
            "AbstractURL": "https://en.wikipedia.org/wiki/Smartwatch",
            "Heading": "Smartwatch",
            "AbstractText": "A wearable computer.",
            "RelatedTopics": [{"FirstURL": "https://example.com/a", "Text": "More"}],
        },
        cap=5,
    )
    assert hits[0].url.endswith("Smartwatch")
    assert any(row.url.endswith("/a") for row in hits)


def test_search_parses_searxng_json() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "results": [
                    {"url": "https://example.com/a", "title": "A", "content": "alpha"},
                    {"url": "https://example.com/b", "title": "B", "content": "beta"},
                ]
            },
        )

    hits = SearchTool(
        base_url="http://searxng.test", transport=httpx.MockTransport(handler)
    ).search("launch germany")
    assert len(hits) == 2
    assert hits[0].url.endswith("/a")


def test_extract_playwright_uses_fetched_html(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.research.extract.settings.aase_playwright_fallback", True)

    def fake_playwright(html: str) -> str:
        assert "client-only" in html
        return "<html><body><p>Rendered after JS hydrate of the launch beta plan.</p></body></html>"

    monkeypatch.setattr("app.services.research.extract._playwright_from_html", fake_playwright)
    text, meta = ExtractTool().extract(
        "<html><body><div id='app'>client-only</div></body></html>",
        url="https://example.com/app",
        allow_playwright=True,
    )
    assert "launch beta plan" in text
    assert meta["provenance"]["extractor"] == "playwright"


def test_extract_main_text_with_provenance() -> None:
    html = """<html><head><title>Launch notes</title></head>
    <body><script>ignore()</script><article><p>The product should launch in a limited beta.</p>
    <p>Pricing stays public on the marketing site.</p></article></body></html>"""
    text, meta = ExtractTool().extract(
        html, url="https://example.com/notes", allow_playwright=False
    )
    assert "limited beta" in text
    assert "ignore()" not in text
    assert meta["provenance"]["url"] == "https://example.com/notes"
    assert meta["title"] == "Launch notes"


@pytest.mark.skipif(
    __import__("os").environ.get("AASE_LIVE_HTTP") != "1",
    reason="live HTTP disabled",
)
def test_live_public_page_extract() -> None:
    tool = FetchTool()
    result = tool.fetch("https://example.com/")
    text, _meta = ExtractTool().extract(
        result.body.decode("utf-8", errors="replace"),
        url=str(result.url),
        allow_playwright=False,
    )
    assert len(text) > 20
