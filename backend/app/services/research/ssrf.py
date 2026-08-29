"""SSRF controls: scheme, private address, DNS-rebinding checks. Master doc §20."""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse

BLOCKED_HOSTS = {
    "localhost",
    "localhost.localdomain",
    "metadata.google.internal",
    "metadata.google",
    "kubernetes",
    "kubernetes.default",
    "kubernetes.default.svc",
}

LINK_LOCAL_V4 = ipaddress.ip_network("169.254.0.0/16")
METADATA_V4 = ipaddress.ip_address("169.254.169.254")


class UnsafeUrl(ValueError):
    """URL is not safe to fetch (SSRF, scheme, or auth-gated policy)."""


def _is_blocked_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_multicast or ip.is_reserved:
        return True
    if ip.is_unspecified or ip.is_multicast:
        return True
    if isinstance(ip, ipaddress.IPv4Address):
        if ip in LINK_LOCAL_V4 or ip == METADATA_V4:
            return True
        if ip.is_reserved or ip.is_unspecified:
            return True
    if isinstance(ip, ipaddress.IPv6Address):
        mapped = ip.ipv4_mapped
        if mapped is not None:
            return _is_blocked_ip(mapped)
    return False


def resolve_host_ips(hostname: str) -> list[str]:
    results: list[str] = []
    try:
        infos = socket.getaddrinfo(hostname, None, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise UnsafeUrl(f"DNS resolution failed for {hostname}") from exc
    for info in infos:
        sockaddr = info[4]
        results.append(str(sockaddr[0]))
    if not results:
        raise UnsafeUrl(f"no addresses for {hostname}")
    return sorted(set(results))


def assert_public_url(url: str) -> str:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise UnsafeUrl("only http/https URLs are allowed")
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host:
        raise UnsafeUrl("URL is missing a host")
    if host in BLOCKED_HOSTS or host.endswith(".localhost") or host.endswith(".internal"):
        raise UnsafeUrl("host is not allowed")
    if parsed.username or parsed.password:
        raise UnsafeUrl("URLs with credentials are not allowed")
    try:
        literal = ipaddress.ip_address(host)
    except ValueError:
        literal = None
    if literal is not None and _is_blocked_ip(literal):
        raise UnsafeUrl("literal IP is not publicly routable")
    for addr in resolve_host_ips(host):
        ip = ipaddress.ip_address(addr)
        if _is_blocked_ip(ip):
            raise UnsafeUrl("resolved address is not publicly routable")
    return url
