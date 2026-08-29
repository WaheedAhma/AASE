"""httpx transport that connects to a DNS-pinned IP (SNI/Host stay on the original name)."""

from __future__ import annotations

from typing import Any

import httpcore
import httpx

from app.services.research.ssrf import UnsafeUrl, pinned_connect_host


class PinnedSyncBackend(httpcore.SyncBackend):
    def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options: Any = None,
    ) -> httpcore.NetworkStream:
        try:
            pinned = pinned_connect_host(host)
        except UnsafeUrl:
            raise
        return super().connect_tcp(
            pinned,
            port,
            timeout=timeout,
            local_address=local_address,
            socket_options=socket_options,
        )


class PinnedHTTPTransport(httpx.HTTPTransport):
    """Same as HTTPTransport, but TCP connects to the IP chosen by SSRF checks."""

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        pool = getattr(self, "_pool", None)
        if pool is not None:
            pool._network_backend = PinnedSyncBackend()
