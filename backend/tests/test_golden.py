import json
from pathlib import Path

from app.policy import PROMPT_POLICY_VERSION

BANK = Path(__file__).parent / "golden_scenarios"


def load_golden(name: str) -> dict[str, object]:
    return json.loads((BANK / name).read_text(encoding="utf-8"))


def assert_pack_band(pack: dict[str, object], scenario: dict[str, object]) -> None:
    blob = json.dumps(pack).lower()
    for phrase in scenario.get("forbidden_phrases") or []:
        assert str(phrase).lower() not in blob
    rec = str(pack.get("recommendation") or "")
    allowed = scenario.get("acceptable_families") or []
    if allowed:
        assert any(family in rec for family in allowed)
    risks = " ".join(str(item) for item in (pack.get("risks") or []))
    for needle in scenario.get("required_risk_needles") or []:
        assert needle.lower() in risks.lower() or needle.lower() in blob
    ics = pack.get("internal_consistency") or {}
    assert isinstance(ics, dict)
    for key in (
        "evidence_coverage",
        "judge_agreement",
        "branch_stability",
        "verification_pass_rate",
        "composite",
    ):
        assert key in ics


def test_germany_launch_golden_band() -> None:
    scenario = load_golden("germany_launch.json")
    pack = scenario["acceptable_pack"]
    assert isinstance(pack, dict)
    assert_pack_band(pack, scenario)


def test_prompt_policy_regression_pin() -> None:
    scenario = load_golden("germany_launch.json")
    assert scenario["prompt_policy_version"] == PROMPT_POLICY_VERSION
