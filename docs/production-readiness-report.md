# Production readiness report — AASE Phase 7

Date: 2026-08-29  
Owners: platform (Waheed / AASE operators)  
Scope: sprints 7.1–7.5 against master doc appendix A.3, §20, §24, §28.

## 1. Readiness gates (appendix A.3)

### Before full multi-agent build

| Evidence | Status | Notes |
|---|---|---|
| 3–5 manual runs incl. one real launch decision | **Partial / process** | Harness and Germany seed exist (`docs/phase-0-validation-results.md`, `tools/manual_validation`). Operator scorecards must still be filled before treating the gate as historically closed. |
| Lean baseline stack frozen | **Pass** | `docs/tech-stack.md`; `tests/test_deferred_stack.py` asserts Ray/Neo4j/Qdrant/K8s are not in Compose/prod deps. |
| Initial cost/latency model | **Pass** | `app/services/estimator.py`, dry-run 402 on over-budget (`test_budget_reject_on_dry_run`). |

### Before private beta

| Evidence | Status | Notes |
|---|---|---|
| Trust path blocks injection/secrets | **Pass** | `tests/test_trust_gate.py`, `tests/test_security_hardening.py` |
| Tenant isolation | **Pass (project-scoped)** | Runs listed per `project_id`; no cross-project listing (`test_project_isolation_and_malicious_url`). Full IAM/authz for multi-user SaaS is still a launch gap (see §3). |
| Hard budgets / cancellation | **Pass** | Dry-run estimator + cancel API + confirm-cancel UX (Phase 6). |
| Uncertainty wording is ICS only | **Pass** | Golden band + `test_forbidden_probability_copy.py` + Launch Report copy. |

### Before public production

| Evidence | Status | Notes |
|---|---|---|
| Retention/deletion E2E | **Pass (app-level)** | Cascade + blob + log forget (`test_retention_hardening.py`). OTel backends in prod must apply the same retention TTL as Postgres. |
| Sensitive-data redaction | **Pass (scanners)** | Trust gate + `emit()` redaction. Operator must still keep provider logs out of unbounded third-party sinks. |
| Provider DPA for target market | **Gap — legal** | DashScope/Qwen (and any EU subprocessors) need signed DPAs before public EU launch. Owner: legal. |
| Regression / load / chaos / rollback | **Pass (engineering)** | Pytest chaos+security; scheduled `reliability.yml`; k6/Locust scripts; Compose prod + `scripts/backup-postgres.sh`. Live 250-VU soak is manual. |
| Backups tested | **Partial** | Backup script present; restore drill must be run in the target environment and dated here. Owner: platform. |

## 2. Definition of Done (§28)

| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | Non-technical submit | Pass | New Run form / E2E landing |
| 2 | Understandable plan | Pass | Router + live stage labels |
| 3 | Shared trusted research | Pass | Trust gate + retrieval |
| 4 | Disagreement visible | Pass | Candidate Arena + society |
| 5 | Distinct candidates | Pass | Phase 4 families |
| 6 | Weak candidates removed | Pass | Critic + tournament |
| 7 | Claims linked or Unknown | Pass | Evidence explorer |
| 8 | Replay survives | Pass | Phase 5 replay |
| 9 | Why winner / flip conditions | Pass | Launch Report |
| 10 | Budgets | Pass | Governor + estimator |
| 11 | Reconstructible | Pass | `GET /v1/runs/{id}/reconstruction` |
| 12 | Explicit degradation | Pass | §23 fallbacks + events |
| 13 | Validation, trust, ICS, deletion, isolation | Pass with gaps in §1 | This report |
| 14 | Deletion, kill switch, rollback, regression, cancel, provider failure, chaos | Pass (rehearsed in tests) | `test_kill_switch.py`, `test_chaos.py`, reliability workflow |

## 3. Deployment hardening (§24)

- Dev: Docker Compose including Prometheus (`:9090`) and Grafana (`:3001`) with section-21 dashboards.
- MVP prod target: `docker-compose.prod.yml` (managed container platform), Valkey AOF, required secrets, **no** Kubernetes/Ray/Neo4j/Qdrant.
- Backups: `scripts/backup-postgres.sh`.
- Kill switch: `POST /v1/ops/kill-switch` + `python -m tools.ops.kill_switch` + `/ops` operator page.

## 4. Security & privacy checklist (§20)

| Control | Status |
|---|---|
| Untrusted content / separated instructions | Pass (trust gate, context packs) |
| Per-agent tool allowlists / no arbitrary code exec | Pass (AgentSpec `allowed_tools`) |
| Secrets scanned before persist/log | Pass (patterns + emit redaction) |
| Project source ACL / no predictable cross-user IDs | UUID ids; project-scoped lists. Signed user auth is a remaining SaaS gap. |
| HTML sanitization + SSRF-safe fetch | Pass (extract + `assert_public_url`) |
| Per-user / per-run rate and cost limits | Pass (agent max_calls, fetch throttle, cost governor). Productized per-user IAM rate cards still TBD. |
| Human confirmation before real-world actions | Pass (no Execute; appendix A.1) |

## 5. Remaining gaps (owners)

| Gap | Owner |
|---|---|
| Fill Phase 0 scorecards for 3–5 real problems | Product operator |
| Provider DPAs for launch jurisdictions | Legal |
| Restore-from-backup drill dated in this file | Platform |
| Multi-user authn/authz beyond project UUID isolation | Engineering (post-MVP SaaS) |
| Live k6 250-VU soak against staging | Platform |

ICS remains an in-run consistency score, never a success probability.
