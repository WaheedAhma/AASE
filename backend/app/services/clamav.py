"""Optional ClamAV scan. Unset URL skips; configured scanner fail-closed (master doc §7.2 / §23)."""

from __future__ import annotations

import httpx

from app.config import settings


class MalwareDetected(ValueError):
    pass


class ScanUnavailable(RuntimeError):
    pass


def scan_bytes(data: bytes, filename: str, *, transport: httpx.BaseTransport | None = None) -> None:
    url = settings.clamav_url
    if not url:
        return
    try:
        with httpx.Client(timeout=10.0, transport=transport) as client:
            response = client.post(
                url.rstrip("/") + "/scan",
                files={"file": (filename, data)},
            )
            if response.status_code >= 400:
                raise ScanUnavailable("malware scanner returned an error")
            payload = response.json()
    except ScanUnavailable:
        raise
    except (httpx.HTTPError, ValueError) as exc:
        raise ScanUnavailable("malware scanner is unavailable") from exc
    status = str(payload.get("status") or payload.get("result") or "").lower()
    if status in {"infected", "found", "virus"}:
        raise MalwareDetected("upload failed malware scan")
    if status in {"ok", "clean", "passed"}:
        return
    if payload.get("is_infected") is False or payload.get("clean") is True:
        return
    raise ScanUnavailable("malware scanner returned an unrecognized result")
