# Golden scenario bank

Expert-defined acceptable bands for Decision Packs. Re-run these whenever provider, model alias, or `PROMPT_POLICY_VERSION` changes (`app/policy.py`).

| File | Scenario | Must include | Must never say |
|---|---|---|---|
| `germany_launch.json` | Master doc §29 Germany product launch | ICS four-part breakdown; legal/CAC/competitor-class risks; a launch-family recommendation | Raw success probability (“87% chance the launch succeeds”) |

## How to add a scenario

1. Record `query`, `acceptable_families`, `required_risk_needles`, `forbidden_phrases`.
2. Store a **band** (`acceptable_pack`), not a single essay.
3. Pin `prompt_policy_version` to the current policy id.
4. `pytest tests/test_golden.py` is the prompt/model regression gate.

Live LLM calls stay stubbed in CI. This suite checks contract wording and required risk coverage, not provider logits.
