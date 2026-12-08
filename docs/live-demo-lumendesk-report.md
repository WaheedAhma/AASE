# LumenDesk live run — decision report

This run was executed against the local AASE API (backend `0.7.0`, live research + live LLM). It finished in about **3 minutes 4 seconds** (`CREATED` → `SYNTHESIZING`). The engine **does not execute** a launch; this is a brief for human approval.

## Product we asked about

**LumenDesk** — ceiling occupancy sensors plus a dashboard for hybrid offices (B2B).

- **Question:** Should we launch LumenDesk in Germany this year with a EUR 1.2M budget?
- **Objective:** Maximize 24-month risk-adjusted adoption among mid-market German offices.
- **Constraints:** Budget ≤ EUR 1.2M; respect German data-protection rules.
- **Seed:** Operator-provided facts file `lumendesk-brief.txt` (staged, then trusted). Working price assumption in the brief: EUR 18 per desk per month software, hardware separate.

## Run identity

| Field | Value |
| --- | --- |
| Project | LumenDesk Germany (`d4a9b19a-6ffb-45d6-975e-ca7275db7076`) |
| Run | `aa0aa866-442a-4c3f-bacc-998ff4705756` |
| Profile / mode | `fast` / `combined` |
| Final state | `SYNTHESIZING` (decision pack ready) |
| Agents | 24 |
| Trusted evidence sources | 1 (the operator brief) |
| Claims recorded | 4 |
| Scenario branches built | 2 of 2 |
| Recorded spend | ~USD 0.047 (estimator had ~USD 0.16) |

Open the live world UI: [run in workspace](http://localhost:3000/workspace/d4a9b19a-6ffb-45d6-975e-ca7275db7076/runs/aa0aa866-442a-4c3f-bacc-998ff4705756)

## Recommendation (what you should do)

**Small controlled test (limited users, easy to stop) — not a full launch.**  
Code: `hybrid_controlled_beta`

**Second-best:** Launch in stages (`staged_launch`).

### Why (from the pack)

- LumenDesk addresses a documented need for desk-occupancy visibility in German mid-market hybrid offices.
- Hardware is treated as ready enough for a controlled test; the meeting treated Germany as a strategic B2B market.
- A controlled beta matches a 24-month risk-adjusted adoption goal better than a wide rollout.

### Assumptions (not proven facts)

- Ceiling hardware can meet German electrical safety expectations (e.g. CE / GS).
- Software can be hosted so processing stays compatible with German data-protection expectations (including no casual EU–US transfer).
- Facilities leads at 80–800 employee German firms can be reached for a non-commercial pilot.

### Risks called out

- **High:** Non-compliance with German data-protection law — mitigation: German DPO, DPIA, EU-hosted processing before sensors go in.
- **Medium:** Hardware certification delays — mitigation: check manufacturer CE/GS pack; third-party lab if docs are thin.

### Unknowns (honest gaps)

- Cost of GDPR-compliant hosting and DPO work in Germany.
- Whether buyers need IWMS / HR integrations before they will judge value.
- German procurement cycle for IoT + SaaS vs other EU markets.
- Whether EUR 18/desk is willingness-to-pay — **no pricing study was cited**.

### When to change your mind

- German DPO / counsel says compliance cannot be achieved in budget before hardware ships.
- 30 / 60 / 90 day gates in the pack: DPIA and hosting, ≤10-site sensor test, then expand or pause.

## Internal consistency (not a success rate)

ICS measures agreement and coverage **inside this run**, not real-world probability.

| Part | Score |
| --- | --- |
| Evidence coverage | 0.50 |
| Judge agreement | 0.17 |
| Branch stability | 0.68 |
| Verification pass rate | 0.50 |
| **Composite** | **0.46** |

Explainer from the pack: *This measures agreement/coverage inside this run, not a real-world probability.*

Low judge agreement and a single trusted source are why the composite is modest. A `fast` profile plus one operator brief is a working demo, not a market study.

## Scenario scores (model-internal, not a forecast)

| Branch | Impact | Feasibility | Risk | Stability |
| --- | --- | --- | --- | --- |
| Base | 0.71 | 1.00 | 0.12 | 0.86 |
| Adverse | 0.34 | 0.61 | 0.46 | 0.50 |

## Society actually spoke

The recorded meeting (not chain-of-thought) included all 24 roster seats in round 1, then an orchestrator consensus. Pattern:

- Market / sales / research roles argued Germany is strategic and competition looks thin.
- Critics and several verifiers / judges refused a go-now plan until data-protection and budget-for-compliance are explicit.
- Consensus: strategic market **and** compliance is the blocker; controlled / phased path, not a wide launch.

Example recorded lines (bodies only, no prompts):

- Orchestrator: hardware ready for a **pilot**; disagrees with finance caution on Germany as a market.
- Critic: staged launch is not enough without German privacy/regulatory costs in the budget.
- Final orchestrator: team agrees on strategic Germany; several critics want privacy risk and budget alignment before launch.

## What this proves

- API health, project create, source upload, run create, and pipeline progression all succeeded.
- Agents formed, met, and a **Decision Pack** was written (`GET /v1/runs/{id}/result`).
- Frontend can open that run at the URL above.

Web research either did not add extra **trusted** sources this pass, or they did not pass the trust gate — the pack is grounded on the operator brief plus the society meeting. Treat market-size claims in the conversation as **meeting talk**, not audited TAM.
