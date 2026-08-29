from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from uuid import uuid4

from app.db import SessionLocal, init_db
from app.models import ManualValidationRun
from app.schemas.contracts import ProblemSpec
from sqlalchemy.orm import Session

from tools.manual_validation.stages import STAGES

EXAMPLES = Path(__file__).resolve().parent / "examples"


def _load_spec(path: Path | None, prompt: bool) -> tuple[str, ProblemSpec]:
    if path:
        raw = json.loads(path.read_text(encoding="utf-8"))
        key = raw.get("run_key") or path.stem
        spec = ProblemSpec.model_validate(raw["problem_spec"] if "problem_spec" in raw else raw)
        return key, spec
    if not prompt:
        raise SystemExit("provide --input JSON or --prompt")
    print("Interactive ProblemSpec")
    objective = input("objective: ").strip()
    mode = input("mode [combined]: ").strip() or "combined"
    domain = input("domain [product_launch]: ").strip() or "product_launch"
    spec = ProblemSpec(objective=objective, mode=mode, domain=domain)  # type: ignore[arg-type]
    return f"interactive-{uuid4().hex[:8]}", spec


def _persist(
    db: Session, run_key: str, index: int, name: str, spec: ProblemSpec, inp: str, out: str
) -> None:
    db.add(
        ManualValidationRun(
            run_key=run_key,
            stage_index=index,
            stage_name=name,
            problem_spec=spec.model_dump(),
            operator_input=inp,
            operator_output=out,
        )
    )
    db.commit()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="AASE Wizard-of-Oz 14-stage manual validation harness"
    )
    parser.add_argument("--input", type=Path, help="ProblemSpec JSON file")
    parser.add_argument("--prompt", action="store_true", help="Collect ProblemSpec interactively")
    parser.add_argument("--example", choices=["germany"], help="Seeded scenario")
    parser.add_argument("--run-key", help="Override persistence key")
    args = parser.parse_args(argv)

    init_db()
    path = args.input
    if args.example == "germany":
        path = EXAMPLES / "germany_product_launch.json"
    key, spec = _load_spec(path, args.prompt)
    if args.run_key:
        key = args.run_key

    print(f"\nAASE manual validation  ·  run_key={key}")
    print(f"objective: {spec.objective}")
    print(f"mode={spec.mode}  domain={spec.domain}  profile={spec.requested_profile}")
    print("Paste outputs from any LLM chat tool. Finish a stage with a line containing only END.\n")

    db = SessionLocal()
    try:
        for i, stage in enumerate(STAGES, start=1):
            print("=" * 72)
            print(f"Stage {i}/14 — {stage['name']}")
            print(stage["prompt"])
            print("-" * 72)
            print("Enter operator notes/output. Finish with a line: END")
            lines: list[str] = []
            while True:
                try:
                    line = input()
                except EOFError:
                    break
                if line.strip() == "END":
                    break
                lines.append(line)
            output = "\n".join(lines).strip()
            _persist(db, key, i, stage["name"], spec, stage["prompt"], output)
            print(f"saved stage {i}\n")
    finally:
        db.close()

    print("Run complete. Compare with: python -m tools.manual_validation.compare")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
