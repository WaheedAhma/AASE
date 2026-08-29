# Outcome reports collection strategy (master doc §13.3 step 2)

Do not depend on voluntary follow-up alone.

## Channels

1. **In-product prompt (primary).** After a run reaches `SYNTHESIZING` or `DEGRADED_COMPLETE`, the workspace shows a dated reminder to file an `OutcomeReport` via `POST /v1/runs/{run_id}/outcome` (`source=user_reported`). Store predicted summary from the Decision Pack automatically.
2. **Scheduled operator sweep.** Weekly job lists completed product-launch runs older than 30/90/180 days with no outcome row and creates an operator task (not an email blast to customers).
3. **Historical backtest ingest.** `python -m tools.calibration.ingest` loads `tools/calibration/seed.json` (18 cases) into `calibration_cases`. Pair known outcomes with packs using `source=historical_backtest` on `outcome_reports` when a matching run exists.
4. **Contracted customers (later).** For private beta, outcome filing is a success-criteria item in the SOW, not an optional NPS-style survey.

## Fields to keep stable

`predicted_summary`, `actual_outcome`, `outcome_matches_prediction`, `source`, `reported_at`, optional `user_id`.

## Calibration gate

Probabilistic UI wording stays forbidden until a domain-specific mapping is validated on this set plus live outcomes (context.md rule 1 / appendix A.2).
