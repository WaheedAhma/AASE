"""Optional ClamAV scan. Skip cleanly when CLAMAV_URL is unset (master doc §7.2 step 2)."""

from __future__ import annotations

import httpx

from app.config import settings


class MalwareDetected(ValueError):
    pass


def scan_bytes(data: bytes, filename: str) -> None:
    url = settings.clamav_url
    if not url:
        return
    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.post(
                url.rstrip("/") + "/scan",
                files={"file": (filename, data)},
            )
            if response.status_code >= 400:
                return
            payload = response.json()
    except (httpx.HTTPError, ValueError):
        return
    status = str(payload.get("status") or payload.get("result") or "").lower()
    if status in {"infected", "found", "virus"}:
        raise MalwareDetected("upload failed malware scan")
