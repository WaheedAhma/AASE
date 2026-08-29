"""robots.txt policy for public web research. context.md §3 rule 7 / master doc §7.3."""

from __future__ import annotations

from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

from app.services.research.ssrf import UnsafeUrl, assert_public_url

_cache: dict[str, RobotFileParser] = {}
USER_AGENT = "AASEResearchBot/0.1"


def robots_allowed(url: str, fetch_bytes) -> bool:  # type: ignore[no-untyped-def]
    """Return False when robots.txt disallows this path. Fail closed on parse errors."""
    parsed = urlparse(url)
    origin = f"{parsed.scheme}://{parsed.netloc}"
    robots_url = urljoin(origin + "/", "robots.txt")
    parser = _cache.get(origin)
    if parser is None:
        parser = RobotFileParser()
        parser.set_url(robots_url)
        try:
            assert_public_url(robots_url)
            body, status, _ctype = fetch_bytes(robots_url)
            if status >= 400:
                # Missing robots.txt → allow public pages (standard crawler behavior).
                parser.parse([])
            else:
                parser.parse(body.decode("utf-8", errors="replace").splitlines())
        except (UnsafeUrl, OSError, UnicodeError, ValueError):
            return False
        _cache[origin] = parser
    return bool(parser.can_fetch(USER_AGENT, url))
