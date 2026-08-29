from __future__ import annotations

import httpx
import pytest
from app.services.clamav import MalwareDetected, ScanUnavailable, scan_bytes


def test_scan_skipped_when_unconfigured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.clamav.settings.clamav_url", None)
    scan_bytes(b"clean", "a.txt")


def test_scan_fail_closed_on_http_error(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.clamav.settings.clamav_url", "http://clam.test")

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, text="down")

    with pytest.raises(ScanUnavailable):
        scan_bytes(b"x", "a.txt", transport=httpx.MockTransport(handler))


def test_scan_rejects_malware(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.clamav.settings.clamav_url", "http://clam.test")

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": "infected"})

    with pytest.raises(MalwareDetected):
        scan_bytes(b"x", "a.txt", transport=httpx.MockTransport(handler))


def test_scan_accepts_clean(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.services.clamav.settings.clamav_url", "http://clam.test")

    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"status": "ok"})

    scan_bytes(b"x", "a.txt", transport=httpx.MockTransport(handler))
