"""Scan API/UI sources for forbidden raw-probability wording."""

from __future__ import annotations

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCAN_DIRS = (
    ROOT / "app",
    ROOT.parent / "frontend" / "app",
    ROOT.parent / "frontend" / "components",
    ROOT.parent / "frontend" / "lib",
)

FORBIDDEN = (
    re.compile(r"\d+\s*%\s*chance", re.I),
    re.compile(r"estimated success probability", re.I),
    re.compile(r"chance the launch succeeds", re.I),
    re.compile(r"72%\s*chance of success", re.I),
)


def test_api_and_ui_copy_has_no_raw_success_probability() -> None:
    hits: list[str] = []
    for folder in SCAN_DIRS:
        if not folder.exists():
            continue
        for path in folder.rglob("*"):
            if path.suffix.lower() not in {".py", ".ts", ".tsx"}:
                continue
            text = path.read_text(encoding="utf-8")
            for pattern in FORBIDDEN:
                if pattern.search(text):
                    hits.append(f"{path}: {pattern.pattern}")
    assert hits == []
