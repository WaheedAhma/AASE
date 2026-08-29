"""Ingest calibration backtest cases (schema groundwork for §13.3)."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from app import db as dbmod
from app.models import CalibrationCase

DEFAULT_SEED = Path(__file__).with_name("seed.json")


def ingest(path: Path) -> int:
    dbmod.init_db()
    rows = json.loads(path.read_text(encoding="utf-8"))
    db = dbmod.SessionLocal()
    inserted = 0
    try:
        for raw in rows:
            key = str(raw["case_key"])
            existing = db.query(CalibrationCase).filter_by(case_key=key).one_or_none()
            if existing is not None:
                continue
            db.add(
                CalibrationCase(
                    case_key=key,
                    domain=str(raw["domain"]),
                    problem_summary=str(raw["problem_summary"]),
                    known_outcome=str(raw["known_outcome"]),
                    source=str(raw.get("source") or "synthetic"),
                    payload=dict(raw.get("payload") or {}),
                )
            )
            inserted += 1
        db.commit()
    finally:
        db.close()
    return inserted


def main() -> None:
    parser = argparse.ArgumentParser(description="Load calibration_cases from JSON")
    parser.add_argument("--file", type=Path, default=DEFAULT_SEED)
    args = parser.parse_args()
    count = ingest(args.file)
    print(f"inserted {count} calibration cases from {args.file}")


if __name__ == "__main__":
    main()
