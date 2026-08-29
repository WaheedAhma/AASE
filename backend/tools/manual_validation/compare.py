"""Store a single-strong-model baseline and a groundedness scorecard."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from app.db import SessionLocal, init_db
from app.models import ManualBaseline, ManualValidationRun


def _scorecard(aase: str, baseline: str) -> dict[str, object]:
    aase_l = aase.lower()
    base_l = baseline.lower()
    forbidden = (
        "chance of success",
        "% chance",
        "probability of success",
        "will succeed",
    )
    return {
        "aase_has_evidence_refs": "http" in aase_l or "source" in aase_l,
        "aase_avoids_fake_probability": not any(tok in aase_l for tok in forbidden),
        "baseline_uses_fake_probability": any(tok in base_l for tok in forbidden),
        "aase_mentions_alternative": any(
            tok in aase_l for tok in ("second-best", "alternative", "beta", "staged")
        ),
        "aase_mentions_risks": "risk" in aase_l,
        "aase_has_30_60_90": "30" in aase and "90" in aase,
        "longer_than_baseline": len(aase) > len(baseline),
        "notes": (
            "Manual operators should also judge: more grounded, disagreement visible, "
            "and reconstructible reasoning — not just length."
        ),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Compare AASE manual run vs single strong model")
    parser.add_argument("--run-key", required=True)
    parser.add_argument("--baseline-file", type=Path, required=True)
    parser.add_argument("--aase-file", type=Path, help="Optional AASE synthesis override")
    args = parser.parse_args(argv)

    init_db()
    baseline = args.baseline_file.read_text(encoding="utf-8")
    db = SessionLocal()
    try:
        if args.aase_file:
            aase = args.aase_file.read_text(encoding="utf-8")
        else:
            rows = (
                db.query(ManualValidationRun)
                .filter(
                    ManualValidationRun.run_key == args.run_key,
                    ManualValidationRun.stage_name.ilike("%Synthesis%"),
                )
                .all()
            )
            aase = rows[-1].operator_output if rows else ""
        card = _scorecard(aase or "", baseline)
        better = bool(
            card["aase_avoids_fake_probability"]
            and card["aase_mentions_risks"]
            and card["aase_mentions_alternative"]
        )
        card["aase_style_run_beats_single_model"] = better
        row = ManualBaseline(
            run_key=args.run_key,
            strong_model_answer=baseline,
            aase_answer=aase,
            scorecard=card,
        )
        db.add(row)
        db.commit()
        print(json.dumps({"run_key": args.run_key, "scorecard": card}, indent=2))
    finally:
        db.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
