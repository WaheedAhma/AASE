# Adaptive Agent Society Engine (AASE)

A **decision workspace**, not a chatbot. AASE turns a hard question — flagship: *should we launch this product?* — into a temporary society of specialists that research through a trust gate, disagree in the open, verify claims, replay the winner under stress, and return a traceable **Decision Pack**.

Humans approve. The engine does not execute real-world actions.

```
Input → Normalize → Route → Research → Trust Gate → Evidence Plane →
Society → Explore → Critic → Tournament → Verify → Replay → Synthesize → Follow-up
```

## Status

**Phase 0–7 (this repository cut):** runnable monorepo through evidence, society, decision, replay, product UX, and hardening (observability, reliability tests, kill switch, retention, readiness report).

Later work is post-MVP SaaS (authn, signed DPAs, live soak, restore drills) — see `docs/production-readiness-report.md`.

## Documentation

| Document | What it is |
|---|---|
| [docs/context.md](docs/context.md) | Product rules, scope, typed contracts, run state machine |
| [docs/tech-stack.md](docs/tech-stack.md) | Decided stack and deferred items |
| [docs/uiux.md](docs/uiux.md) | Screens, design principles, ICS wording |
| [docs/sprints.md](docs/sprints.md) | Sprint plan and acceptance criteria |
| [docs/AASE_Consolidated_Project_Documentation.md](docs/AASE_Consolidated_Project_Documentation.md) | Authoritative architecture, schemas, APIs |
| [docs/production-readiness-report.md](docs/production-readiness-report.md) | Phase 7 gates, DoD, remaining gaps |
| [docs/outcome-reports-collection.md](docs/outcome-reports-collection.md) | Calibration follow-up without voluntary-only data |

## Quick start

Prerequisites: **Python 3.12**, **Node.js 20+**, **Docker Desktop**.

```bash
copy .env.example .env
docker compose up postgres valkey
```

Backend:

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -e ".[dev]"
uvicorn app.main:app --reload --port 8000
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

- UI: http://localhost:3000  
- API health: http://localhost:8000/health  
- OpenAPI: http://localhost:8000/docs  

Optional (model calls): `docker compose up litellm` after setting provider keys in `.env`. Keys are never committed.

## Phase 0 — Wizard-of-Oz harness

```bash
cd backend
python -m tools.manual_validation.cli --example germany
python -m tools.manual_validation.compare --run-key germany-product-launch-section-29 --baseline-file path\to\single-model.txt
```

Record outcomes in `docs/phase-0-validation-results.md`. **Forbidden output:** a raw success probability (“87% chance the launch succeeds”).

## Confidence rule

Anywhere uncertainty is shown, AASE uses an **Internal Consistency Score** (evidence coverage, judge agreement, branch stability, verification pass rate). That is agreement *inside this run*, not a real-world probability.

## Layout

```
/backend     FastAPI · Pydantic · SQLAlchemy · Alembic
/frontend    Next.js (App Router) · TypeScript strict · Tailwind
/docs        Product + engineering source of truth
/infra       Postgres init, LiteLLM, Prometheus, Grafana dashboards
```

## Tests

```bash
cd backend && pytest -q
cd frontend && npm test && npm run build
```

CI (GitHub Actions) runs backend lint/typecheck/test and frontend lint/typecheck/build on every pull request.
