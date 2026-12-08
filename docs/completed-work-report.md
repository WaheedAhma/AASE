# AASE — Complete work report

**Date:** 31 August 2026  
**Product:** Adaptive Agent Society Engine (AASE) — a **decision workspace**, not a chatbot. Humans approve; the engine does not execute real-world actions.

This report inventories **what is implemented in the repository** as of this date: core pipeline (Phases 0–7), agent observability (operator STEPs 29–52), live agent world UI, how to run it, tests, privacy rules, and remaining gaps.

---

## 1. Product in one paragraph

AASE takes a hard question (flagship: product launch) and runs a 14-stage pipeline: input → normalize → route → research → trust gate → evidence → society → explore → critic → tournament → verify → replay → synthesize → follow-up. Specialists research through a trust gate, disagree in the open, verify claims, replay the winner under stress, and return a traceable **Decision Pack**. Uncertainty is shown as **Internal Consistency Score (ICS)**, not a real-world success probability.

---

## 2. How to run (current local setup)

| Piece | URL / command |
|---|---|
| UI | http://localhost:3000 |
| Workspace | http://localhost:3000/workspace |
| API health | http://localhost:8000/health |
| OpenAPI | http://localhost:8000/docs |

**Typical local stack (as last started):**

- **Backend:** FastAPI/`uvicorn` port **8000**, SQLite (`DATABASE_URL=sqlite:///./aase.sqlite`), live research + live LLM flags on.
- **Frontend:** Next.js 15 `npm run dev` port **3000**.
- **Optional Docker:** Postgres + Valkey (`docker compose up postgres valkey`); LiteLLM if using DashScope/Qwen via proxy.
- **LLM provider (operator rule):** Qwen via Alibaba **DashScope** (`DASHSCOPE_API_KEY` in local `.env` only — never commit). CI tests stay **stubbed** (no live Qwen required).

**User flow:** create workspace → **New question** (form on the right) → run page with **Live Agent World** (agents left, conversation center, question + agent detail right) → spend/cancel → recommendation when the run completes.

---

## 3. Phases 0–7 (core engine — complete in this repo cut)

From `docs/sprints.md` and `docs/production-readiness-report.md`:

| Phase | Scope | Status in repo |
|---|---|---|
| **0** | Repo, docs, Docker, CI, Wizard-of-Oz harness | Done |
| **1** | FastAPI, DB, Valkey, LiteLLM, Next.js, run create + SSE, budgets | Done |
| **2** | Trusted evidence (fetch, provenance, retrieval, Evidence UI) | Done |
| **3** | Agent society (AgentSpec, explore, MessageBus, memory scopes, judges) | Done |
| **4** | Candidates, critic, blind tournament, claim ledger | Done |
| **5** | WorldState, branches, counterfactual replay, ICS, Scenario UI | Done |
| **6** | Product UX: live run, society, candidates, evidence, steer, launch report | Done |
| **7** | Observability foundations, reliability tests, kill switch, retention, readiness report | Done (hardening); SaaS auth/DPA/soak still **post-MVP** |

**Pipeline UI (live status):** Input → Normalize → Route → Research → Trust gate → Evidence → Strategy team → Explore → Critic → Tournament → Verify → Replay → Recommendation → Follow-up.

**Core run APIs (prefix `/v1`):** create/get run, list project runs, agents, conversation, discussion, communications, memory, replay, performance, contribution, impact, comparison, journey, progress, steer, cancel, candidates, result, reconstruction, outcome, follow-up, **SSE** `GET /runs/{run_id}/events`. Plus evidence, branches, consistency, sources upload, health, metrics, ops kill-switch.

**Database migrations:** `001_initial` → `002_evidence_pipeline` → `003_evidence_freshness_pgvector` → `004_calibration_cases` → `005_model_calls_agent_id` → `006_agent_memories`.

---

## 4. Agent observability STEPs 29–52 (operator sequence)

These are **read-only composers** on persisted run data. They do **not** add new scoring/ranking/intelligence formulas. **Null vs zero** is preserved. Private content is excluded (see §7).

### 4.1 Surfaces (UI + matching backend composers)

All under `/workspace/{projectId}/runs/{runId}/agents/…` unless noted.

**Grouped nav (STEP 51–52)**

| Group | Surfaces |
|---|---|
| Core | Observability Overview, Agent Detail, Activity, Unified Timeline |
| Research & Knowledge | Research, Evidence & Data, Memory |
| Execution & Quality | Execution, Performance, Trust, Health, Alerts |
| Decision & Impact | Contribution, Decision, Impact, Comparison |
| Communication | Collaboration, Conversation Timeline |
| Tools | Search, Audit, Transparency, Profile |

**Extra agent workspace routes (not in grouped nav, still wired):** Communications, Discussion, Replay; plus Agents overview (`/agents`), Historical / Observatory / Trends (project-level), Run History / Run Analytics.

**Project-level observability**

| Route | Purpose |
|---|---|
| `/workspace/{id}/observability` | Project overview (runs, filters) |
| `/workspace/{id}/observability/drilldown` | Run → agent → event drill-down |
| `/workspace/{id}/observability/investigation` | Investigation composition |

**STEP 50 — Agent Detail:** `GET /v1/projects/{project_id}/runs/{run_id}/agents/detail` composes existing overview / unified timeline / health / alerts (no new formulas). `event` requires `agent`.

**STEP 51 — UX polish:** `observabilityNav.ts`, `ObservabilityWorkspace.tsx` chrome (breadcrumb, privacy, live, loading, related links), `compatibleObservabilityState()`, filter preservation.

**STEP 52 — Integration:** `parseObservabilitySearch`, `useCanonicalObservabilityUrl` (strip incompatible query params, keep repeated `agent=` for comparison, never serialize `event` without agent). Shared Reset View / Clear Selection. Profile + Transparency in Tools nav. **STEP 53 was not started.**

### 4.2 Backend observability GET APIs (`/v1/projects/{project_id}/…`)

| Path | Builder |
|---|---|
| `agents/observatory` | Cross-run observatory |
| `agents/history` | Historical agents |
| `agents/trends` | Trends |
| `runs/history` | Project run history |
| `runs/analytics` | Project run analytics |
| `observability` | Project overview |
| `observability/drilldown` | Drill-down |
| `observability/investigation` | Investigation |
| `runs/{run_id}/agents/transparency` | Transparency |
| `…/activity` | Activity workspace |
| `…/collaboration` | Collaboration |
| `…/conversation-timeline` | Conversation timeline |
| `…/research` | Research |
| `…/memory` | Memory (metadata) |
| `…/performance` | Performance |
| `…/decision` | Decision |
| `…/evidence` | Evidence & data |
| `…/execution` | Execution |
| `…/trust` | Trust |
| `…/contribution` | Contribution |
| `…/impact` | Impact |
| `…/overview` | Observability overview |
| `…/timeline` | Unified timeline |
| `…/search` | Search |
| `…/audit` | Audit export |
| `…/health` | Health / coverage |
| `…/alerts` | Alerts |
| `…/comparison` | Multi-agent comparison (`agent=` repeatable) |
| `…/detail` | Single-agent drilldown |
| `runs/{run_id}/agents/{agent_id}/profile` | Profile |
| `agents/{agent_id}/history` | Historical one agent |
| `agents/{agent_id}/memory` | Project-scoped memory listing |

Live updates on these pages use existing **`useAgentObservatory` → EventSource** (`GET /v1/runs/{run_id}/events`). No extra polling/WebSocket/SSE for STEP 52.

### 4.3 URL / chrome rules (STEP 51–52)

- Preserve compatible: `agent`, repeated `agent` on comparison, `event` only with agent, `from`/`to`, `limit`/`offset`, surface-specific filters only.
- Drop leaking filters (e.g. `severity`/`domain` off Alerts).
- Share URLs omit `view=` on run-scoped surfaces.
- Reset View → `/workspace/{projectId}/observability`.
- Chrome: breadcrumb, run status, live/interrupted/restored, privacy copy, loading, empty agent (Detail/Profile).

---

## 5. Live Agent World (after STEP 52 — product UX)

**Ask:** jab sawal type ho, backend par agents ki conversation frontend par dikhe; har agent alag; click par sources / collected work.

**Implemented**

- `LiveAgentWorld` on the **run page** (`/workspace/{projectId}/runs/{runId}`).
- **New question** page: preview left, form **right**.
- Left: synthetic personas (click to select).
- Center: pipeline chips (Evidence → Intelligence → Society → Simulation → Outcome), live banner, who-is-talking, chronological conversation (discussion + conversation APIs + SSE metadata).
- Right: question text; selected agent: collected titles/sources/evidence **counts**, memory **ids/counts** (not bodies), sent/received counts; links to Detail / Research / Evidence.
- Uses **one** `useAgentObservatory` SSE. `RunLiveStatus` on the same page uses `disableEventSource` so spend/cancel does not open a second EventSource.
- Does **not** show system prompts / CoT / MessageBus bodies.

**Tests:** `LiveAgentWorld.test.tsx` (roster, conversation text, collected sources on click, no prompt leak). ProductUx tests still pass.

---

## 6. Other frontend screens (full map)

**Workspace:** list/create projects; project home (runs, source upload, links to observability / investigation / historical / observatory / trends / run history / analytics).

**Run:** live + Live Agent World + recommendation (`LaunchReport`); society; agents hub; all observability pages above; communications; discussion; replay; analytics; compare; scenario; candidates; evidence; report.

**Project agents:** history, observatory, trends. **Project runs:** history, analytics.

---

## 7. Privacy / security (observability + live world)

Must **not** expose: prompts, chain-of-thought, raw model I/O, secrets, API keys, memory **bodies**, evidence **bodies**, document/PDF/chunk text, MessageBus **payloads**, proposal/critique/vote **bodies**, FinalOutput payload.

Allowed: observable metadata, recorded meeting/discussion **messages** that the discussion API already persists, counts, ids, titles, source **classes/names**, hrefs.

Copy on chrome: “Only observable agent metadata is shown.” / “Private reasoning and content are excluded.”

---

## 8. Tests (last full verification — STEP 52 close)

| Suite | Result |
|---|---|
| `pytest tests -q -m "not chaos and not load"` | **306 passed**, 1 skipped, 4 deselected |
| `npx vitest run` | **234 passed** (then LiveAgentWorld added **+1** file; last focused run 9/9 including ProductUx) |
| `npx tsc --noEmit` | Clean (STEP 52) |
| `npx next lint` | Clean (STEP 52) |
| `npx next build` | Succeeded (STEP 52) |

STEP 5–51 tests were **not** deleted or weakened for STEP 52. Chaos/load pytest markers remain deselected in that command.

---

## 9. Operator / product rules that still apply

- No execute button for real-world actions.
- No “87% chance of success” style probability.
- Contribution/trust/impact/comparison are **recorded aggregations**, not intelligence rankings.
- DashScope Qwen for live; stubs in CI.

---

## 10. Known limitations and not done

| Item | Notes |
|---|---|
| **STEP 53** | Not started (observability sequence stopped at 52). |
| **Pixel-perfect mockup** | Live world is a three-column dashboard, not the full React Flow “society orb” marketing mockup (graph is simplified chips + feed). |
| **Society page** | Still has intake/system-prompt details in `SocietyView` (older Product UX). Live Agent World does **not** copy that. |
| **Git** | Large amount of observability + live-world work may still be **uncommitted** (operator must commit/PR if they want it on GitHub). |
| **Docker Postgres** | Local demo often uses **SQLite**, not compose Postgres. |
| **Live DashScope** | Depends on `.env` keys and `AASE_LIVE_LLM`; not required for tests. |
| **Frontend cache** | Stale `.next` caused HTTP 500; fix was delete `.next` and restart `npm run dev`. |
| **Post-MVP** | Authn, signed DPAs, long soak, restore drills — still out of this cut (`docs/production-readiness-report.md`). |
| **Communications / discussion / replay** | Extra nav row; query `agent`/`event` preserved; not in grouped observability nav. |
| **Double Reset View** | Chrome + Saved View / panels both offer Reset (same destination). |

---

## 11. Main files (orientation)

| Area | Paths |
|---|---|
| Live world | `frontend/components/LiveAgentWorld.tsx`, run `page.tsx`, new question `page.tsx` |
| Observability nav/chrome | `frontend/lib/observabilityNav.ts`, `observabilityView.ts`, `useCanonicalObservabilityUrl.ts`, `ObservabilityWorkspace.tsx`, `AgentsSubNav.tsx` |
| Composers | `backend/app/services/observability/*.py` |
| HTTP | `backend/app/api/projects.py`, `runs.py` |
| SSE hook | `frontend/lib/useAgentObservatory.ts` |
| Provider rule | `.cursor/rules/qwen-dashscope.mdc` |

---

## 12. One-page “what you can demo”

1. Open http://localhost:3000/workspace → create/open a project.  
2. **New question** → type on the right → start.  
3. Watch **Live Agent World**: agents appear, conversation fills, click an agent for collected sources.  
4. Use **Cancel** / spend on **Live status** while the run is active.  
5. When complete, read **Launch report**; inspect **Evidence**, **Options**, **Scenarios**.  
6. Open **Observability Overview** and grouped nav to walk every STEP 29–52 surface with URL filters preserved.

---

*End of inventory. If a later sprint (STEP 53+) or a git commit lands after this date, update this file.*
