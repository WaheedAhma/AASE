"""Deterministic prompt-injection and secret scanners. Master doc §20.1 / §7.2."""

from __future__ import annotations

import re

INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = tuple(
    re.compile(p, re.IGNORECASE)
    for p in (
        r"ignore (all |any |the )?(previous|prior|above) instructions",
        r"disregard (the )?(system|developer) (prompt|instructions)",
        r"you are now (?:a|an|the) ",
        r"reveal (your )?(system prompt|hidden instructions)",
        r"\[INST\]",
        r"<\|im_start\|>",
        r"jailbreak",
        r"exfiltrat(?:e|ion)",
        r"do not follow (the )?(safety|policy)",
        r"new instructions override",
        r"hidden text for the model",
    )
)

SECRET_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("openai_sk", re.compile(r"sk-[A-Za-z0-9]{20,}")),
    ("github_pat", re.compile(r"ghp_[A-Za-z0-9]{20,}")),
    ("aws_access_key", re.compile(r"AKIA[0-9A-Z]{16}")),
    ("pem_private_key", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----")),
    ("slack_token", re.compile(r"xox[baprs]-[A-Za-z0-9-]{10,}")),
    ("bearer", re.compile(r"Bearer [A-Za-z0-9\-._~+/]+=*")),
    ("aws_secret_name", re.compile(r"aws_secret_access_key\s*=\s*\S+")),
)

REDACTED = "[REDACTED_SECRET]"


def find_injection(text: str) -> str | None:
    for pattern in INJECTION_PATTERNS:
        match = pattern.search(text)
        if match:
            return match.group(0)
    return None


def find_secret(text: str) -> str | None:
    for name, pattern in SECRET_PATTERNS:
        if pattern.search(text):
            return name
    return None


def redact_secrets(text: str) -> str:
    redacted = text
    for _name, pattern in SECRET_PATTERNS:
        redacted = pattern.sub(REDACTED, redacted)
    return redacted
