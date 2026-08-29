"""Default source-class tags from master doc §7.4."""

from __future__ import annotations

from urllib.parse import urlparse

PRIMARY_SUFFIXES = (
    ".gov",
    ".gov.uk",
    ".gouv.fr",
    ".bund.de",
    ".gc.ca",
)
PRIMARY_HOSTS = {
    "europa.eu",
    "who.int",
    "oecd.org",
    "sec.gov",
    "fda.gov",
}
COMMUNITY_MARKERS = (
    "reddit.com",
    "twitter.com",
    "x.com",
    "facebook.com",
    "tiktok.com",
    "trustpilot.com",
    "medium.com",
    "quora.com",
    "stackoverflow.com",
    "news.ycombinator.com",
)


def classify_web_url(url: str) -> str:
    host = (urlparse(url).hostname or "").lower().rstrip(".")
    if not host:
        return "unknown_web"
    if any(host == h or host.endswith("." + h) for h in PRIMARY_HOSTS):
        return "primary_official"
    if any(host.endswith(suffix) for suffix in PRIMARY_SUFFIXES):
        return "primary_official"
    if host.endswith(".edu") or host.endswith(".ac.uk"):
        return "secondary"
    if "wikipedia.org" in host:
        return "secondary"
    if any(marker in host for marker in COMMUNITY_MARKERS):
        return "community_social"
    return "unknown_web"
