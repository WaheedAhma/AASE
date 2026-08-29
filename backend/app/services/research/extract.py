"""Main-text extraction: trafilatura first, Playwright on already-fetched HTML only."""

from __future__ import annotations

from typing import Any

from app.config import settings

MIN_TEXT_CHARS = 80


def _trafilatura_extract(html: str, url: str) -> str:
    try:
        import trafilatura
    except ImportError:
        return _naive_extract(html)
    text = trafilatura.extract(html, url=url, include_comments=False, include_tables=True) or ""
    return text.strip()


def _naive_extract(html: str) -> str:
    import re

    cleaned = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", html)
    cleaned = re.sub(r"(?s)<[^>]+>", " ", cleaned)
    return " ".join(cleaned.split())


def _playwright_from_html(html: str) -> str | None:
    """Render JS in already-fetched markup. Never navigates a URL (avoids DNS rebinding)."""
    if not settings.aase_playwright_fallback:
        return None
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        return None
    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            page = browser.new_page()
            page.set_content(html, wait_until="domcontentloaded", timeout=15_000)
            rendered = page.content()
            browser.close()
            return str(rendered)
    except Exception:
        return None


class ExtractTool:
    def extract(
        self,
        html: str,
        *,
        url: str,
        allow_playwright: bool = True,
    ) -> tuple[str, dict[str, Any]]:
        text = _trafilatura_extract(html, url)
        used = "trafilatura"
        if len(text) < MIN_TEXT_CHARS and allow_playwright:
            rendered = _playwright_from_html(html)
            if rendered:
                text = _trafilatura_extract(rendered, url) or _naive_extract(rendered)
                used = "playwright"
        if not text:
            text = _naive_extract(html)
            used = "naive"
        title = ""
        lower = html.lower()
        start = lower.find("<title>")
        end = lower.find("</title>")
        if start != -1 and end != -1 and end > start:
            title = html[start + 7 : end].strip()
        provenance = {
            "extractor": used,
            "url": url,
            "section": "main",
            "page": 1,
        }
        return text.strip(), {"title": title, "provenance": provenance}
