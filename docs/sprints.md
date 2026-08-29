# sprints.md — AASE Agile Sprint Plan

**Methodology:** Agile, sprint-driven development. One agent per sprint. Each sprint delivers **one complete, working, demoable functionality** — never a partial slice.

**Required reading for every sprint agent (linked in every prompt below):**
- `/docs/context.md` — product rules, scope boundary, typed contracts, run state machine
- `/docs/uiux.md` — screens, components, design principles
- `/docs/tech-stack.md` — approved technologies, deferred items, licensing constraints
- `/docs/AASE_Consolidated_Project_Documentation.md` — full authoritative spec (schemas, endpoints, pipeline, roadmap)
- `/docs/sprints.md` — this file, for the current sprint's scope and acceptance criteria

**End-of-sprint contract (every sprint, no exceptions):**
1. Implement only the functionality described for that sprint.
2. Write/update tests for the new functionality.
3. Run the full build (backend + frontend as applicable) and the test suite.
4. Fix all build errors, type errors, lint errors, and failing tests before considering the sprint complete.
5. Update `/docs/sprints.md` progress notes if scope changed.
6. Commit with a clear conventional-commit message and **push to GitHub** on a feature branch named `sprint/<phase>.<sprint>-<short-name>`, opening a PR against `main`.
7. Do not start work on a future sprint's scope.

---

## Phase 0 — Foundation & Manual Validation

**Exit gate:** 3–5 real problems (including one real product-launch decision) validated manually beat a single strong model answer; lean baseline stack frozen; initial cost/latency model exists.

### Sprint 0.1 — Repository, Docs & Environment Scaffolding
**Delivers:** A working monorepo skeleton (backend + frontend folders), Docker Compose for local dev (Postgres+pgvector, Valkey), CI pipeline (lint/test/build on PR), and all `/docs` files committed.

**Prompt:**
```
You are setting up the foundational repository for the Adaptive Agent Society Engine (AASE).

Read these files first, in full, before writing any code:
- /docs/context.md
- /docs/tech-stack.md
- /docs/AASE_Consolidated_Project_Documentation.md (sections 24, 25, 27)

Task:
1. Initialize a monorepo with /backend (Python 3.12, FastAPI + Pydantic) and /frontend (Next.js + TypeScript + Tailwind) folders per tech-stack.md.
2. Add docker-compose.yml for local dev with PostgreSQL (pgvector extension enabled) and Valkey.
3. Set up backend project structure (app/, tests/, pyproject.toml or requirements.txt, ruff/black/mypy config).
4. Set up frontend project structure (Next.js app router, TypeScript strict mode, Tailwind config, eslint/prettier).
5. Add a GitHub Actions CI workflow that runs backend lint+type-check+test and frontend lint+type-check+build on every PR.
6. Add root README.md linking to all /docs files.
7. Commit the /docs folder (context.md, uiux.md, tech-stack.md, sprints.md, AASE_Consolidated_Project_Documentation.md) into the repo under /docs.
8. Add a health-check endpoint GET /health on the backend and a placeholder landing page on the frontend, both returning a working response.

When done: run the full build (docker compose up, backend tests, frontend build), fix any errors, then commit and push to GitHub on branch sprint/0.1-repo-scaffolding and open a PR.
```

### Sprint 0.2 — Wizard-of-Oz Manual Validation Harness
**Delivers:** A CLI/notebook harness that lets a human manually run the 14-stage pipeline (by hand/LLM chat) against 3–5 real problems, log inputs/outputs to Postgres, and compare against a single strong model answer — used to validate the product concept before heavy build-out.

**Prompt:**
```
You are building the Phase 0 manual validation harness for AASE, per section 26 (Phase 0) and section 28 (Definition of Done) of /docs/AASE_Consolidated_Project_Documentation.md.

Read first:
- /docs/context.md
- /docs/tech-stack.md
- /docs/AASE_Consolidated_Project_Documentation.md (sections 4, 26, 27, 28, 29)

Task:
1. Build a simple CLI tool (Python, in /backend/tools/manual_validation) that:
   - Accepts a ProblemSpec-shaped input (objective, mode, domain, constraints) from a JSON file or prompt.
   - Walks the operator through the 14-stage pipeline manually (prints stage prompts/checklists for the operator to fill in using any LLM chat tool by hand).
   - Persists each stage's input/output into a `manual_validation_runs` Postgres table (reuse the docker-compose Postgres from Sprint 0.1).
2. Include one seeded example: the Germany product-launch scenario from section 29 of the master doc, ready to run.
3. Add a comparison script that stores a "single strong model answer" baseline and a scorecard (did the AASE-style manual run produce better/more grounded output?).
4. Write a short docs/phase-0-validation-results.md template for recording the outcomes of 3–5 manual runs.

When done: run the build and any tests, fix errors, then commit and push to GitHub on branch sprint/0.2-manual-validation-harness and open a PR.
```

---

## Phase 1 — Core Skeleton

**Exit gate:** FastAPI + Postgres/pgvector + Valkey + LiteLLM + basic Next.js all running together; runs can be created and tracked end-to-end (even with stubbed agent logic); budgets and outcome schema exist.

### Sprint 1.1 — Data Model, Project & Run Lifecycle API
**Delivers:** The core relational schema (projects, runs, problem_specs, etc.) and a working `POST /v1/projects`, `DELETE /v1/projects/{id}`, `POST /v1/runs`, `GET /v1/runs/{id}` API with the run state machine enforced.

**Prompt:**
```
You are building the core data model and run lifecycle API for AASE.

Read first:
- /docs/context.md (sections 5, 6)
- /docs/tech-stack.md
- /docs/AASE_Consolidated_Project_Documentation.md (sections 4.2, 5, 14.1, 15, 16.1)

Task:
1. Implement the core relational tables from section 14.1 (projects, runs, problem_specs, agent_specs, agent_events, evidence_sources, claims, candidates, candidate_scores, judge_votes, simulation_branches, branch_events, final_outputs) as SQLAlchemy/Pydantic models with Alembic (or equivalent) migrations against the Postgres+pgvector instance from Sprint 0.1.
2. Implement the ProblemSpec Pydantic model exactly as specified in context.md section 5 / master doc section 5.2, with the validation rules from section 5.3.
3. Implement the Run state machine exactly as specified in context.md section 6 / master doc section 4.2, including state_version atomic increments, idempotent retries, and single-lease-per-run enforcement.
4. Implement endpoints: POST /v1/projects, DELETE /v1/projects/{project_id}, POST /v1/runs (accepting the request shape from master doc section 16.2), GET /v1/runs/{run_id}, POST /v1/runs/{run_id}/cancel.
5. Write unit tests for the state machine transitions (including CANCELLED and FAILED branches) and integration tests for each endpoint.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/1.1-project-run-lifecycle and open a PR.
```

### Sprint 1.2 — LiteLLM Gateway, Cost Governor & Budget Enforcement
**Delivers:** A working LiteLLM Proxy integration with an app-level budget governor that enforces per-run cost/latency limits and records spend.

**Prompt:**
```
You are integrating the LLM gateway and cost governor for AASE.

Read first:
- /docs/context.md (section 3, rule 6)
- /docs/tech-stack.md
- /docs/AASE_Consolidated_Project_Documentation.md (sections 18, 19)

Task:
1. Stand up LiteLLM Proxy (per tech-stack.md) in docker-compose, configured for at least two model families/providers (use environment-variable-based API keys, never hard-coded).
2. Build an internal `ModelGateway` service in /backend that routes calls through LiteLLM by model tier (micro/standard/expert/judge-family-B) per master doc section 18.
3. Implement the cost dry-run estimator (section 19.1): count planned calls per stage/profile, estimate tokens, apply current provider prices at runtime.
4. Implement the app-level budget governor: enforce max_cost_usd / max_latency_seconds from ProblemSpec (default null = no promise until dry-run is measured), track running spend per run, and implement the stop conditions from section 19.2 as reusable checks.
5. Persist spend/token/latency per model call for later observability (Phase 7 will build dashboards on this data — just ensure the data is captured correctly now).
6. Write unit tests for the budget governor logic and an integration test that a run request exceeding max_cost_usd is rejected/stopped appropriately.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/1.2-litellm-gateway-budget and open a PR.
```

### Sprint 1.3 — Run Event Streaming (SSE) & Frontend Shell
**Delivers:** A working Next.js frontend shell with the Project workspace and New Run screens, wired to the backend via SSE for live run events.

**Prompt:**
```
You are building the initial frontend shell and live event streaming for AASE.

Read first:
- /docs/uiux.md (sections 1, 2, 3, 4, 5)
- /docs/tech-stack.md
- /docs/context.md
- /docs/AASE_Consolidated_Project_Documentation.md (sections 16.1, 17)

Task:
1. Implement GET /v1/runs/{run_id}/events as a Server-Sent Events endpoint on the backend, streaming state_version transitions and stage updates from the run state machine (Sprint 1.1).
2. Build the Next.js frontend shell per uiux.md sections 2 and 3: a Project workspace screen (list of runs) and a New Run screen (problem/objective/constraints/mode/profile/budget form) that calls POST /v1/runs.
3. Wire the New Run screen to subscribe to the SSE run-events endpoint and show a minimal live status indicator (stage name + state) — full Live Run screen with agent/evidence/branch detail comes in Phase 6; this sprint only needs a working end-to-end pipe.
4. Follow the design principles in uiux.md section 4 (non-technical first, plain labels, cost/latency visible) even in this minimal version.
5. Write frontend component tests and a Playwright E2E test: create a project → start a run → see live state update via SSE.

When done: run the full build (backend + frontend) and test suite, fix any errors, then commit and push to GitHub on branch sprint/1.3-sse-frontend-shell and open a PR.
```

### Sprint 1.4 — Outcome/Backtest Schema & Deletion Foundations
**Delivers:** The OutcomeReport schema, outcome submission endpoint, and baseline project/run deletion (retention) behavior.

**Prompt:**
```
You are implementing the outcome/backtest schema and data retention foundations for AASE.

Read first:
- /docs/context.md (sections 3 rule 10, 5)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 13.3, 14.2, 15)

Task:
1. Implement the OutcomeReport Pydantic model and table exactly as in master doc section 15.
2. Implement POST /v1/runs/{run_id}/outcome and POST /v1/runs/{run_id}/follow-up endpoints.
3. Implement the retention policy from master doc section 14.2: a background job that auto-deletes unsaved projects after a configurable period (default 90 days, env-configurable), plus immediate DELETE /v1/projects/{project_id} cascading deletion across all related tables from section 14.1.
4. Write unit tests for the deletion cascade (no orphaned rows across projects/runs/evidence/claims/candidates/etc.) and for the outcome submission endpoint.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/1.4-outcome-retention and open a PR.
```

---

## Phase 2 — Trusted Evidence Pipeline

**Exit gate:** SearXNG, Docling, web extraction, injection/secret scanning, provenance, snapshot versioning, and freshness all work end-to-end; only trusted evidence reaches agents.

### Sprint 2.1 — Web Research Acquisition Tools
**Delivers:** A working research pipeline that can search (SearXNG), fetch (httpx), extract main text (trafilatura), and render JS-heavy pages (Playwright) — returning raw candidate evidence chunks.

**Prompt:**
```
You are building the web research acquisition layer for AASE's Trusted Evidence Plane.

Read first:
- /docs/context.md (section 3 rules 2, 7)
- /docs/tech-stack.md
- /docs/AASE_Consolidated_Project_Documentation.md (sections 7.1, 7.3)

Task:
1. Stand up self-hosted SearXNG in docker-compose and build a `SearchTool` client against its JSON API.
2. Build a `FetchTool` using httpx with timeouts, redirect limits, and content-length limits (per section 20 security requirements — SSRF-safe, private-address/DNS-rebinding protection).
3. Build a `ExtractTool` using trafilatura for main-text extraction with page/section provenance, and integrate Playwright as a fallback only for JS-rendered pages that trafilatura/httpx cannot extract.
4. Enforce the web research policy from section 7.3: respect robots.txt, ToS, rate limits; never fetch authentication-gated or private content.
5. Wire this into the run pipeline as the "4. Research" stage (still pre-trust-gate — output goes to a `raw_candidate_evidence` staging table, not directly to agents).
6. Write unit tests (mocked HTTP) and an integration test against a real public test page.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/2.1-web-research-tools and open a PR.
```

### Sprint 2.2 — Document Upload & Parsing (Docling)
**Delivers:** File upload endpoint and Docling-based parsing for PDFs, DOCX, PPTX, images, and HTML into the same raw-candidate-evidence staging shape as web research.

**Prompt:**
```
You are building document upload and parsing for AASE's Trusted Evidence Plane.

Read first:
- /docs/context.md (section 3 rules 2, 7)
- /docs/tech-stack.md
- /docs/AASE_Consolidated_Project_Documentation.md (sections 7.1, 7.4, 20)

Task:
1. Implement POST /v1/projects/{project_id}/sources supporting file upload (PDF, DOCX, PPTX, spreadsheets, text, images) plus URL submission, storing raw files via the BlobStore interface (local filesystem in dev per tech-stack.md).
2. Integrate Docling to parse uploaded documents into text chunks with page/section/table provenance, landing in the same `raw_candidate_evidence` staging table used by Sprint 2.1's web pipeline.
3. Add a MIME/extension/size check and optional ClamAV scan step before parsing (section 7.2 steps 1-2).
4. Apply the source-class default handling table from section 7.4 (tag each chunk with its source class: user-provided structured facts, uploaded document, primary/official, secondary, community/social, unknown web).
5. Write unit tests for parsing each supported file type and an integration test for the full upload → parse → staging flow.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/2.2-document-upload-parsing and open a PR.
```

### Sprint 2.3 — Trust Gate: Dedup, Injection/Secret Scanning, Snapshot Versioning
**Delivers:** The full trust-gate pipeline that promotes raw candidate evidence into trusted/quarantined/rejected evidence with immutable snapshot versioning — the core safety boundary of the product.

**Prompt:**
```
You are building the Trust Gate for AASE — the single most important safety boundary in the product (evidence is untrusted until scanned; retrieved content is data, never instruction).

Read first:
- /docs/context.md (section 3 rules 2, 7, 6)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 7.2, 20, 20.1)

Task:
1. Implement the full ingestion sequence from section 7.2, steps 1-9: SHA-256 fingerprinting, canonicalization/near-duplicate detection, prompt-injection scan (deterministic pattern rules + a dedicated classifier model call), secret/credential pattern scan, trust_status assignment (trusted/quarantined/rejected), timestamping, and snapshot_version stamping.
2. Implement layered prompt-injection defense per section 20.1: provenance checks, source allow/deny policy, deterministic suspicious-pattern rules, classifier, quarantine — a flagged source must never automatically enter shared context.
3. Ensure evidence content is structurally separated from system/developer instructions at the data-model level (never string-concatenated in a way an agent could confuse content with instructions).
4. Implement immutable Evidence Snapshot versioning (section 32 glossary: "Versioned immutable view of the trusted evidence used by a run") — each run pins to one snapshot version.
5. Write unit tests covering: a clean source passes, a source with a known injection pattern is quarantined, a source with a secret pattern is rejected/redacted, and a duplicate source is deduplicated.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/2.3-trust-gate and open a PR.
```

### Sprint 2.4 — Embedding, Retrieval, Reranking & Evidence API/UI
**Delivers:** Trusted evidence is embedded (BGE-M3) and indexed in pgvector/Postgres FTS, retrievable and reranked (BGE-reranker-v2-m3), with the Evidence view screen and API exposed.

**Prompt:**
```
You are building the retrieval layer and Evidence view for AASE.

Read first:
- /docs/context.md
- /docs/uiux.md (section 2, "Evidence view" row)
- /docs/tech-stack.md
- /docs/AASE_Consolidated_Project_Documentation.md (sections 7.1, 14)

Task:
1. Integrate BGE-M3 (via FlagEmbedding) to embed only `trusted` chunks from the Trust Gate (Sprint 2.3) into pgvector (HNSW index), alongside PostgreSQL full-text search indexing.
2. Build a hybrid retrieval function (FTS + vector similarity) with BGE-reranker-v2-m3 reranking, returning role-scoped "context packs" (this is what Phase 3 agents will consume).
3. Implement GET /v1/runs/{run_id}/evidence per master doc section 16.1.
4. Build the Evidence view frontend screen per uiux.md: claims mapped to trusted sources, with a clearly separated Unknown/Contradicted section (claims data will be empty until Phase 4 — build the UI to handle empty state gracefully for now, actual claims wiring happens in Sprint 4.4).
5. Write unit tests for retrieval relevance/ranking and an integration test for the evidence API endpoint and UI rendering.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/2.4-retrieval-evidence-ui and open a PR.
```

**Progress (Phase 2 closed):** Sprints 2.1–2.4 are implemented end-to-end on `sprint/2.4-retrieval-evidence-ui`. Web fetch pins DNS to a public IP before connect (SSRF/DNS-rebinding), Playwright only renders already-fetched HTML, unknown web is quarantined until corroborated, ClamAV (when `CLAMAV_URL` is set) fails closed, XLSX cells are parsed, FlagEmbedding/reranker models load once per process, evidence freshness is stamped and shown in the Evidence view, and project source upload is available in the workspace. CI keeps Docling/Playwright/BGE as optional extras with builtin/stub fallbacks.

---

## Phase 3 — Agent Society

**Exit gate:** MAF graph workflows run; dynamic AgentSpec factory works including the launch-specialist roster; typed message envelopes, rate limits, memory scopes, and judge model-family diversity are enforced.

### Sprint 3.1 — AgentSpec Factory & MAF Graph Workflow Skeleton
**Delivers:** A working Microsoft Agent Framework graph workflow that can instantiate generic role-class agents (research/domain-expert/proposer/critic/verifier/judge/synthesizer) from AgentSpec, run them concurrently via asyncio, and pass role-scoped context packs.

**Prompt:**
```
You are building the Dynamic Agent Society core runtime for AASE.

Read first:
- /docs/context.md (sections 3 rules 3, 5; section 6)
- /docs/tech-stack.md
- /docs/AASE_Consolidated_Project_Documentation.md (sections 8.1, 8.3, 9)

Task:
1. Implement the AgentSpec Pydantic model exactly as in master doc section 8.3.
2. Build an AgentSpec factory that instantiates the generic role classes from section 8.1 (research, domain experts, population/stakeholder, proposers, critics/red team, verifiers, judges, synthesizer) with MVP counts as ranges, driven by the Adaptive Router (stub the router with a simple rule-based mode→role-count mapping for now; full router refinement can happen in a later sprint if needed).
3. Wire this into a Microsoft Agent Framework Graph Workflow, using asyncio for concurrent independent model calls, transitioning the run through FORMING_SOCIETY → EXPLORING states from the run state machine (Sprint 1.1).
4. Each agent must receive only its role-scoped context pack (from Sprint 2.4's retrieval layer) — never raw shared chat history.
5. Write unit tests for the AgentSpec factory (correct role counts per profile) and an integration test that a Fast-profile run successfully forms a society and each agent receives a distinct context pack.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/3.1-agentspec-maf-workflow and open a PR.
```

### Sprint 3.2 — Product-Launch Specialist Roster (First Slice)
**Delivers:** The MVP first-slice launch-specialist roster — Orchestrator, Market Research, Competitor Analysis, Marketing, Sales, Final Decision — running a real Combined-mode product-launch run end-to-end through Society Formation and Parallel Exploration.

**Prompt:**
```
You are implementing the Product-Launch Strategy Module's first agent slice for AASE.

Read first:
- /docs/context.md (section 4)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 8.2, 8.4, 26.1, 29)

Task:
1. Implement AgentSpec presets (per section 8.2's mapping table and the implementation note that these are presets, not separate code paths) for: Orchestrator Agent, Market Research Agent, Competitor Analysis Agent, Marketing Strategy Agent, Sales Strategy Agent, and Final Decision Agent — this is the MVP first slice specified in section 26.1.
2. Each preset must set role, objective, viewpoint, expertise, allowed_tools, evidence_filters, and forbidden_behaviors appropriately for its responsibility (see the responsibility column in section 8.2's table).
3. Wire these presets to activate automatically when mode = "combined" and domain = "product_launch" in the ProblemSpec.
4. Run the Germany product-launch example from section 29 end-to-end through Society Formation and Parallel Exploration (candidate generation happens fully in Phase 4 — for this sprint, agents should produce their domain analysis output, e.g. Market Research producing market-size/trend findings grounded in evidence).
5. Ensure each agent's factual claims cite evidence_refs from the Sprint 2.4 retrieval layer — no unsupported assertions (section 11.3).
6. Write integration tests confirming each of the 6 specialist agents activates correctly for a product_launch run and produces evidence-grounded output.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/3.2-launch-specialist-roster-v1 and open a PR.
```

### Sprint 3.3 — Typed Messaging, Memory Scopes, Rate Limits & Judge Diversity
**Delivers:** The AgentMessage envelope enforced for all inter-agent communication, memory_scope enforcement, per-agent max_calls/rate limiting, and judge model-family diversity enforcement.

**Prompt:**
```
You are hardening the Agent Society runtime for AASE with typed messaging and anti-sycophancy controls.

Read first:
- /docs/context.md (section 3 rules 4, 5)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 8.5, 9, 15)

Task:
1. Implement the AgentMessage Pydantic model exactly as in master doc section 15, and route ALL inter-agent communication through it — sender identity must be supplied by the orchestrator, never trusted from model-generated text; messages failing schema validation are rejected and logged.
2. Enforce memory_scope (private/team/shared) from AgentSpec so agents cannot access context outside their declared scope.
3. Enforce per-agent max_calls and duplicate_output_kill_threshold (circuit breaker on near-duplicate outputs) from AgentSpec.
4. Implement judge model-family diversity enforcement: at least 3 judges from at least 2 model families for Standard-profile runs (section 8.1, section 27), with judge-pair agreement monitoring so highly correlated judges are not treated as independent votes (section 8.5).
5. Implement the anti-sycophancy controls from section 8.5: anonymized/randomized-order candidates to judges, hidden popularity/agent-identity, critic prompts requiring an explicit defect-or-"no defect found under tests X/Y/Z" record.
6. Write unit tests for: rejected malformed AgentMessage, memory scope violation blocked, max_calls enforcement, duplicate-output circuit breaker triggering, and judge family-diversity validation.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/3.3-typed-messaging-antisycophancy and open a PR.
```

### Sprint 3.4 — Remaining Launch Specialists (Customer, Financial/Pricing, Trend, Risk)
**Delivers:** The full Product-Launch Strategy Module roster (adding Customer Analysis, Product Analysis, Financial/Pricing, Trend & Forecasting, Risk Analysis) so the complete 11-agent business-strategy team runs together.

**Prompt:**
```
You are completing the Product-Launch Strategy Module agent roster for AASE.

Read first:
- /docs/context.md (section 4)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 8.2, 8.4, 10.1)

Task:
1. Implement AgentSpec presets for the remaining specialists from section 8.2's table: Customer Analysis Agent, Product Analysis Agent, Financial/Pricing Agent, Trend & Forecasting Agent, and Risk Analysis Agent — bringing the roster to the full 11-agent set (10 specialists + Orchestrator) described in section 29's example run.
2. Ensure Financial/Pricing Agent is correctly dual-mapped as both Domain expert and Verifier (it must feed numeric claims — CAC, ROI, break-even — into the Claim Ledger built in Phase 4).
3. Ensure Risk Analysis Agent is correctly mapped as Critic/Red team, not just another domain expert — it should actively surface conflicting recommendations vs. the growth-oriented agents (Marketing/Sales), per the debate example in section 8.4.
4. Run the full Germany product-launch example (section 29) end-to-end through Society Formation and Parallel Exploration with all 11 agents active, and confirm materially different/conflicting recommendations appear in the trace (Definition of Done item 4, section 28).
5. Write integration tests confirming all 11 specialists activate for a Standard-profile product_launch run and that Risk/Financial agents produce genuinely conflicting output vs. Marketing/Sales on at least one seeded scenario.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/3.4-full-launch-roster and open a PR.
```

**Progress (Phase 3):** Sprints 3.1–3.4 are implemented together: AgentSpec factory + rule-based router, asyncio/MAF graph (form society → concurrent explore with role-scoped context packs), first-slice and full launch rosters, AgentMessage envelopes with orchestrator-stamped senders, memory_scope / max_calls / duplicate circuit breaker, and judge family-diversity plus blind ballots.

---

## Phase 4 — Decision, Critic & Tournament Engine

**Exit gate:** Candidate families, critics, blind tournament, claim ledger, tie-break rules, and deterministic-first verification all work together to reduce many candidates down to a ranked, evidence-checked top set.

### Sprint 4.1 — Candidate Family Generator (Proposers)
**Delivers:** Proposer agents generate genuinely distinct candidate action families (10-20 candidates) for a run, stored in the `candidates` table.

**Prompt:**
```
You are building the candidate generation stage of AASE's Decision Engine.

Read first:
- /docs/context.md (section 4, stage 8)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 8.1, 10.1, 27)

Task:
1. Implement the Proposer role class from Phase 3's AgentSpec factory to generate 10-20 candidate action families per run, enforcing that they are genuinely different strategy families, not stylistic rewrites (section 10.1).
2. For product-launch runs, require the candidate families listed in section 10.1: launch now, staged launch, price change, partnership, delay-and-learn, do not launch, hybrid/controlled-beta.
3. Persist each candidate to the `candidates` table (Sprint 1.1 schema) with links to the AgentMessage that proposed it.
4. Implement a similarity/duplicate check on generated candidates using the duplicate_output_kill_threshold circuit breaker (Sprint 3.3) to enforce genuine diversity, regenerating if candidates collapse to near-duplicates.
5. Write integration tests confirming a Standard-profile product-launch run generates 10-20 distinct candidates including the required families.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/4.1-candidate-generation and open a PR.
```

### Sprint 4.2 — Critic Gate
**Delivers:** Critic agents attack every candidate against the full critic rubric, repairing or removing weak candidates before the tournament.

**Prompt:**
```
You are building the Critic Gate stage of AASE's Decision Engine.

Read first:
- /docs/context.md (section 3 rules 4, 5)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 8.5, 10.2)

Task:
1. Implement the Critic/Red-team role class to evaluate every candidate from Sprint 4.1 against the full rubric in section 10.2: hidden assumptions, evidence gaps, operational feasibility, budget/resources, legal/regulatory constraints, stakeholder backlash, security/safety failure modes, second-order effects, dependency fragility, reversibility/rollback.
2. Enforce the anti-sycophancy rule from section 8.5: every critic pass must produce either a concrete defect record or an explicit "no defect found under tests X/Y/Z" record — silent approval is not allowed.
3. Implement repair-or-remove logic: candidates with fatal/unaddressed defects are removed; candidates with fixable defects get a repair pass (re-invoke the Proposer with critic feedback) before re-entering the pool.
4. Transition the run state machine through the EXPLORING → critic sub-stage correctly, persisting critic findings to `agent_events`.
5. Write integration tests confirming: a candidate with an obvious defect (seed one intentionally, e.g. missing legal constraint) is flagged and either repaired or removed, and every surviving candidate has an associated critic record.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/4.2-critic-gate and open a PR.
```

### Sprint 4.3 — Blind Pairwise Tournament
**Delivers:** A working blind pairwise tournament that reduces the surviving candidate pool to the top 3-5 for verification and top 2-3 for replay.

**Prompt:**
```
You are building the Tournament stage of AASE's Decision Engine.

Read first:
- /docs/context.md (section 3 rule 4)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 8.1, 8.5, 10.3, 27)

Task:
1. Implement blind pairwise comparison: judges (Judge role class from Phase 3, ≥3 judges, ≥2 model families per Sprint 3.3) compare candidate pairs against the same critic rubric (section 10.2), with anonymized identity and randomized left/right order (section 8.5).
2. Aggregate wins and score margins across all pairwise comparisons; persist to the `judge_votes` and `candidate_scores` tables.
3. Reduce the field: only the top 3-5 candidates by tournament result proceed to verification (Sprint 4.4); only the top 2-3 proceed to replay (Phase 5).
4. Implement judge-pair correlation monitoring (section 8.5) so highly correlated judges don't count as independent votes in the aggregate.
5. Write integration tests confirming: a clearly-stronger seeded candidate wins the tournament, randomized ordering is actually randomized (no positional bias in test runs), and the correct top-N cutoffs are applied.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/4.3-blind-tournament and open a PR.
```

### Sprint 4.4 — Claim Ledger & Deterministic-First Verification
**Delivers:** Every decision-critical factual claim from the top candidates is turned into a ClaimCheck, verified deterministic-first, and the Evidence view (Sprint 2.4) is fully wired with real claim data.

**Prompt:**
```
You are building the Claim Ledger and Verification Engine for AASE.

Read first:
- /docs/context.md (section 3 rule 5)
- /docs/uiux.md (section 2, "Evidence view")
- /docs/AASE_Consolidated_Project_Documentation.md (sections 11, 11.1, 11.2, 11.3)

Task:
1. Implement the ClaimCheck Pydantic model exactly as in master doc section 11, and extract decision-critical factual claims (market size, competitor pricing, CAC, etc.) from the top 3-5 tournament candidates.
2. Implement the deterministic-first verification order from section 11.1: schema validation → arithmetic/unit checks → SQL/vector/source lookups → HTTP/source existence+timestamp checks → contradiction retrieval → LLM verifier only as last resort for ambiguous semantic judgment.
3. Implement the disagreement rules from section 11.2: verifier disagreement defaults a claim to Unknown and routes to expert-tier review; an even judge split goes to a dedicated expert tie-breaker; `resolution_method` is always recorded in the audit trail.
4. Wire real ClaimCheck data into the GET /v1/runs/{run_id}/evidence endpoint and Evidence view UI from Sprint 2.4, so claims now correctly display as supported/contradicted/unknown with source links.
5. Write unit tests for each verification order step and integration tests confirming: a claim with clear supporting evidence is marked supported, a claim with no evidence is marked unknown, and a claim contradicted by evidence is marked contradicted with the resolution_method recorded.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/4.4-claim-ledger-verification and open a PR.
```

**Progress (Phase 4):** Sprints 4.1–4.4 are implemented together: 10–20 distinct candidate families (required product-launch set), critic gate with no silent pass and repair-or-remove, blind pairwise tournament with correlated-judge drop and verify/replay cutoffs, and a deterministic-first ClaimCheck ledger wired into Evidence. Replay simulation is still Phase 5.

---

## Phase 5 — Simulation & Counterfactual Replay

**Exit gate:** WorldState/branches, sampled activation, adverse shocks, and counterfactual replay work; ranking/scoring produces the Internal Consistency Score correctly.

### Sprint 5.1 — WorldState & Scenario Branch Construction
**Delivers:** Base/Optimistic/Adverse branch construction with explicit variable shocks, and the Scenario view API wired to real branch data.

**Prompt:**
```
You are building Scenario Branch construction for AASE's Simulation Engine.

Read first:
- /docs/context.md
- /docs/uiux.md (section 2, "Scenario view")
- /docs/AASE_Consolidated_Project_Documentation.md (sections 12, 12.1, 32)

Task:
1. Implement the WorldState typed model (section 32 glossary: "Typed variables defining a simulation branch") and build the branch construction logic for exactly 3 explicit branches per Standard-profile run: Base, Optimistic, Adverse (section 27).
2. Implement explicit variable shocks per section 12.1 — branches must change explicit variables, not just prompt "imagine another future." For product-launch runs, use the example shocks from section 12.1/29: demand −15%, regulator response delayed, competitor enters early, cost +20%, critical dependency fails, adoption slows, supply constraint appears.
3. Persist branches to the `simulation_branches` and `branch_events` tables (Sprint 1.1 schema).
4. Implement GET /v1/runs/{run_id}/branches and wire the Scenario view frontend screen (uiux.md) to display Base/Optimistic/Adverse branch cards with outcome metrics.
5. Write integration tests confirming 3 distinct branches are constructed with concrete variable-level shocks (not vague prose) for a seeded product-launch run.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/5.1-worldstate-branches and open a PR.
```

### Sprint 5.2 — Counterfactual Replay Loop
**Delivers:** The full replay rule (apply top options to all branches, stress-test, measure stability, repair-or-promote-second-best) is implemented and wired to the run state machine's REPLAYING state.

**Prompt:**
```
You are building the Counterfactual Replay loop for AASE's Simulation Engine.

Read first:
- /docs/context.md (section 6, REPLAYING/DEGRADED_COMPLETE states)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 12.2, 4.2)

Task:
1. Implement the 6-step replay rule from section 12.2: (1) pick current tournament winner, (2) apply the action to Base/Optimistic/Adverse branches from Sprint 5.1, (3) inject the pre-defined shocks via stress agents, (4) measure impact/feasibility/risk/stability, (5) if the winner becomes fragile under any branch, send it back to critics for repair or promote the second-best candidate and re-replay, (6) if stable, keep it and expose residual risks to the user.
2. Wire this into the run state machine's REPLAYING state (Sprint 1.1), correctly transitioning to SYNTHESIZING on success or DEGRADED_COMPLETE if replay cannot complete cleanly (e.g. repeated fragility with no stable candidate found within a bounded number of repair loops).
3. Apply this to the top 2-3 candidates from the Tournament stage (Sprint 4.3) per section 10.3.
4. Persist replay outcomes to `branch_events` and expose them via the existing GET /v1/runs/{run_id}/branches endpoint.
5. Write integration tests confirming: a stable winning candidate survives all 3 branches and proceeds to synthesis, and a deliberately fragile seeded candidate correctly triggers the repair-or-promote-second-best path.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/5.2-counterfactual-replay and open a PR.
```

### Sprint 5.3 — Ranking, Scoring & Internal Consistency Score (ICS)
**Delivers:** The candidate scoring formula S(c) and the Internal Consistency Score formula C are implemented and correctly surfaced everywhere confidence is shown — with the mandatory "never a bare probability" UI rule enforced.

**Prompt:**
```
You are building the Ranking, Scoring & Confidence engine for AASE — this sprint implements one of the most important product rules in the whole system (see context.md rule 1: never show a raw success probability).

Read first:
- /docs/context.md (section 3 rule 1)
- /docs/uiux.md (section 4, principle 1)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 13, 13.1, 13.2, 13.3)

Task:
1. Implement the candidate score formula S(c) exactly as in section 13.1, with configurable weights per user objective (e.g. safety-critical problems increase risk weight; growth-stage launches increase impact/speed weight).
2. Implement the Internal Consistency Score (ICS) formula C exactly as in section 13.2, computed from the 4 components: evidence coverage (Ec), judge agreement (Ja) from Sprint 4.3, branch stability (St) from Sprint 5.2, verification pass rate (Vp) from Sprint 4.4.
3. HARD REQUIREMENT: anywhere ICS is surfaced (API response, UI), it must render as the 4-component breakdown with the required one-line explainer from context.md rule 1 — never as a bare percentage or "chance of success" wording. Add an automated test/lint check that scans API response schemas and UI copy for forbidden probability-style phrasing.
4. Seed the calibration plan groundwork from section 13.3 step 1: create the schema/table for a 15-20 item synthetic/historical backtest set (data population itself is a later operational task, not required this sprint — just the schema and an ingestion script).
5. Write unit tests for both scoring formulas against hand-computed examples, and an integration test confirming the API/UI never emits forbidden probability wording.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/5.3-ranking-ics and open a PR.
```

**Progress (Phase 5):** Sprints 5.1–5.3 are implemented together: typed WorldState with Base/Optimistic/Adverse explicit shocks, counterfactual replay in REPLAYING (repair-or-promote, SYNTHESIZING vs DEGRADED_COMPLETE), S(c) and ICS with the required explainer, calibration_cases schema + ingest script, and Scenario view wired to GET /v1/runs/{id}/branches.

---

## Phase 6 — Product UX

**Exit gate:** Live run, Society/Scenario/Candidate views, evidence explorer, mid-run steering, and the final Decision Pack / Launch Report all work as a coherent, non-technical-friendly product.

### Sprint 6.1 — Live Run Screen & Society View
**Delivers:** The full Live Run screen (stage indicator, active agents, evidence count, branch progress, spend, cancel) and the Society view (React Flow role network graph).

**Prompt:**
```
You are building the Live Run and Society View screens for AASE.

Read first:
- /docs/uiux.md (sections 1, 2, 3, 4, 5)
- /docs/tech-stack.md
- /docs/AASE_Consolidated_Project_Documentation.md (section 17)

Task:
1. Build the Live Run screen per uiux.md: current pipeline stage (of the 14-stage loop from context.md section 2), active agent count, evidence count, branch progress, running spend, and a working Cancel button (POST /v1/runs/{run_id}/cancel from Sprint 1.1), all updating live via the SSE endpoint from Sprint 1.3.
2. Extend the SSE run-events stream (backend) to include agent-formation, evidence-count, and branch-progress events if not already present.
3. Build the Society view using React Flow (per tech-stack.md): a role network graph showing active/debating specialist agents with role → responsibility labels, wired to GET /v1/runs/{run_id}/agents.
4. Implement GET /v1/runs/{run_id}/agents if not already built.
5. Follow uiux.md design principles: plain non-technical labels in the primary flow (e.g. "Our strategy team"), technical labels acceptable in this deeper Society view.
6. Write frontend component tests and a Playwright E2E test that starts a run and observes live stage/agent/spend updates.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/6.1-live-run-society-view and open a PR.
```

### Sprint 6.2 — Scenario View & Candidate Arena (Full UI)
**Delivers:** Full Scenario view UI (Base/Optimistic/Adverse cards with outcome metrics) and Candidate Arena UI (candidates, critic findings, pairwise record, verification status).

**Prompt:**
```
You are building the Scenario View and Candidate Arena screens for AASE.

Read first:
- /docs/uiux.md (sections 2, 4, 5)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 10, 12, 16.1, 17)

Task:
1. Build the full Scenario view UI wired to GET /v1/runs/{run_id}/branches (Sprint 5.1/5.2 data): Base/Optimistic/Adverse cards side by side with outcome metrics (impact, feasibility, risk, stability from the replay measurements).
2. Build the Candidate Arena UI wired to GET /v1/runs/{run_id}/candidates: candidate list, critic findings per candidate (from Sprint 4.2), pairwise win/loss record (from Sprint 4.3), and verification status badges (from Sprint 4.4).
3. Implement GET /v1/runs/{run_id}/candidates if not already built.
4. Make disagreement visible per uiux.md principle 2: clearly surface where critics/judges disagreed on a candidate, not just the final aggregate score.
5. Use Recharts for any score/comparison visualizations per tech-stack.md.
6. Write frontend component tests and a Playwright E2E test covering navigation from Live Run → Scenario view → Candidate Arena on a completed run.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/6.2-scenario-candidate-arena and open a PR.
```

### Sprint 6.3 — Full Evidence Explorer UI
**Delivers:** The polished Evidence view — full traceability from every claim to its supporting source, with the Unknown/Contradicted section clearly separated, plus source-quality/freshness indicators.

**Prompt:**
```
You are polishing the Evidence Explorer for AASE into a production-quality screen.

Read first:
- /docs/uiux.md (sections 2, 4, 5)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 7.4, 11)

Task:
1. Rebuild/polish the Evidence view (initial version from Sprint 2.4, wired to real data since Sprint 4.4) so every factual claim shown anywhere in the product is clickable/hoverable to its supporting evidence source per uiux.md principle 3.
2. Clearly separate an "Unknown / Contradicted" section, and show source_class (from section 7.4: primary/official, secondary reputable, community/social, unknown/untrusted) and trust_status (trusted/quarantined/rejected) with consistent color coding per uiux.md section 5.
3. Show data freshness (timestamp) and resolution_method (from ClaimCheck, section 11) for each claim.
4. Ensure this view is reachable both standalone (GET /v1/runs/{run_id}/evidence) and as inline citations from the Decision Pack (Sprint 6.4 will wire the inline citation links — build the evidence view's deep-linkable claim anchors now so Sprint 6.4 can link into them).
5. Write frontend component tests and an accessibility check (WCAG AA contrast, keyboard navigation) per uiux.md section 6.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/6.3-evidence-explorer and open a PR.
```

### Sprint 6.4 — Decision Pack / Launch Report Screen
**Delivers:** The final, most important screen — the full Decision Pack rendered as the Launch Report layout, this is the primary deliverable the user actually cares about.

**Prompt:**
```
You are building the Decision Pack / Launch Report screen for AASE — the primary deliverable of the entire product.

Read first:
- /docs/context.md (section 3 rule 1, section 5)
- /docs/uiux.md (sections 2, 4, 5)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 15, 17, 29, 30)

Task:
1. Implement GET /v1/runs/{run_id}/result returning the typed DecisionPack (section 15).
2. Build the Launch Report UI following the exact section mapping from master doc section 30: Executive Summary (recommendation), Product Overview/Market/Customer/Competitor/PMF/Pricing Analysis (rationale + evidence_refs, deep-linked to the Sprint 6.3 Evidence Explorer), Sales/Marketing Strategy & Market Trends (rationale + assumptions), Risk Analysis (risks), Internal Consistency Score section (internal_consistency component breakdown per context.md rule 1 — NEVER a bare probability), Agent Opinions/Conflicting Opinions/Final Consensus (rationale critic+tournament trace, second_best), Recommended Launch Strategy / 30-60-90 Day Action Plan (recommendation + decision_flip_conditions), Sources & Evidence (evidence_refs, unknowns), Run metadata.
3. This is the default view a non-technical user lands on for a completed run (uiux.md principle 4, progressive disclosure) — Society/Scenario/Candidate/Evidence views are one click deeper, not forced by default.
4. Frame the report as a recommendation for human approval per uiux.md principle 7 — no "Execute" action button.
5. Write frontend component tests and a Playwright E2E test: complete a product-launch run end-to-end and verify every DecisionPack field renders correctly in its mapped report section, with no forbidden probability wording anywhere.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/6.4-decision-pack-launch-report and open a PR.
```

### Sprint 6.5 — Mid-Run Steering & Cancellation UX
**Delivers:** POST /v1/runs/{run_id}/steer working end-to-end with a UI affordance, plus a polished cancellation flow.

**Prompt:**
```
You are building mid-run steering and cancellation UX for AASE.

Read first:
- /docs/uiux.md (sections 2, 4)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 4.2, 16.1)

Task:
1. Implement POST /v1/runs/{run_id}/steer allowing a user to inject a clarification/constraint mid-run (e.g. during RESEARCHING or EXPLORING states); route it into the relevant agents' next context pack without breaking the run state machine's invariants (state_version, idempotency, single lease) from Sprint 1.1.
2. Build a minimal, unobtrusive steering input on the Live Run screen (Sprint 6.1) — this should feel optional/advanced, not required, per uiux.md's non-technical-first principle.
3. Polish the Cancel flow: confirm-before-cancel UX, correct transition to CANCEL_REQUESTED → CANCELLED, and a clear "why was this cancelled" state shown to the user afterward.
4. Write integration tests for steer-during-valid-states and steer-rejected-during-invalid-states, plus a Playwright E2E test for the full cancel confirmation flow.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/6.5-steering-cancellation-ux and open a PR.
```

**Progress (Phase 7):** Sprints 7.1–7.5 are implemented together: OpenTelemetry + Prometheus/Grafana (section 21 groups), reconstruct-run endpoint, testing pyramid + scheduled reliability workflow, §23 fallbacks and kill switch, retention/blob/Valkey/log cascade, 18-case calibration seed, and `docs/production-readiness-report.md`.

---

## Phase 7 — Scale & Hardening

**Exit gate:** Load/chaos tests pass, prompt regression suite exists, retention/deletion fully exercised, kill-switch rehearsed; all Phase 7 readiness gates from the master doc Appendix are met before production launch.

### Sprint 7.1 — Observability & Full Auditability
**Delivers:** OpenTelemetry instrumentation across the full pipeline with all metric groups from section 21, and a working "reconstruct this run" tool.

**Prompt:**
```
You are building Observability & Auditability for AASE.

Read first:
- /docs/context.md (section 3 rule 6)
- /docs/AASE_Consolidated_Project_Documentation.md (section 21)

Task:
1. Instrument the full pipeline with OpenTelemetry (traces, metrics, structured logs) per tech-stack.md, covering all metric groups from section 21: Performance, Model usage, Evidence, Quality, Reliability, Cache.
2. Stand up a Grafana/Prometheus-compatible backend in docker-compose (dev) with starter dashboards for each metric group.
3. Build a "reconstruct this run" internal tool/endpoint that assembles ProblemSpec + evidence snapshot + model/prompt versions + code release + policy versions + random seed for any completed run, proving the reconstructibility invariant from context.md rule 6.
4. Write integration tests confirming key metrics are emitted for a full run (e.g. token counts, evidence trust counts, verification pass rate) and that the reconstruction tool produces a complete, consistent record.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/7.1-observability-auditability and open a PR.
```

### Sprint 7.2 — Full Testing & Reliability Suite
**Delivers:** The complete testing pyramid from section 22 — unit, integration, golden scenarios, prompt/model regression, chaos, load, and security tests — running in CI.

**Prompt:**
```
You are building out the full testing & reliability suite for AASE.

Read first:
- /docs/context.md
- /docs/AASE_Consolidated_Project_Documentation.md (section 22)

Task:
1. Fill any gaps across the testing layers in section 22: Unit (router rules, scoring, tournament bracket, dedupe, snapshot versioning, stop rules, budget calculations), Integration (SearXNG→fetch→parse→scan→index pipeline, LiteLLM fallback, DB deletion cascade, SSE stream), Golden scenarios (expert-defined acceptable answer bands including the real product-launch scenario from section 29, with required risks and forbidden errors, e.g. the forbidden "87% chance" wording), Prompt/model regression (re-run golden scenarios on any provider/model/prompt policy change), Chaos (compound failures — model timeout + Valkey restart, graph adapter down + expert judge timeout), Load (30/50/100/250 active-agent profiles using k6/Locust), Security (prompt injection corpus, secret leakage, authz, project isolation, malicious file/url tests).
2. Wire all of these into CI (GitHub Actions from Sprint 0.1), with load/chaos/security as a separate scheduled or manually-triggered workflow (not on every PR) given their cost/duration.
3. Document the golden scenario bank in /backend/tests/golden_scenarios/README.md.
4. Write a coverage report and ensure critical paths (trust gate, run state machine, ICS scoring, DecisionPack synthesis) have high test coverage.

When done: run the full build and test suite (including the new suites), fix any errors, then commit and push to GitHub on branch sprint/7.2-full-testing-suite and open a PR.
```

### Sprint 7.3 — Failure Recovery, Degradation & Kill Switch
**Delivers:** All fallback behaviors from section 23 implemented and exercised, plus a rehearsed kill switch.

**Prompt:**
```
You are implementing Failure Recovery & the Kill Switch for AASE.

Read first:
- /docs/context.md (section 3 rules 6, 9)
- /docs/AASE_Consolidated_Project_Documentation.md (section 23)

Task:
1. Implement every fallback from the table in section 23: web search unavailable → project sources only + evidence limitation flag; expert model unavailable → LiteLLM fallback + degraded model tier recorded; one judge fails → continue only if quorum + model-family diversity remain, else explicit failure; OASIS unavailable → generic simulation kernel or explicit skip; Valkey restart → restore durable checkpoint, never lose authoritative run state; verifier conflict → claim to Unknown + expert tie-breaker or unresolved status.
2. Ensure every failure path results in either a defined fallback or an explicit run FAILED/DEGRADED_COMPLETE state — never silent corruption (context.md rule 9).
3. Build an operator-facing kill switch (endpoint + minimal admin UI or CLI) that can immediately halt all in-flight runs and prevent new run creation, with a clear audit log entry.
4. Write chaos tests exercising each fallback path from the table above, plus a kill-switch rehearsal test confirming in-flight runs stop cleanly and no run state is corrupted.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/7.3-failure-recovery-kill-switch and open a PR.
```

### Sprint 7.4 — Retention/Deletion Hardening & Calibration Data Seeding
**Delivers:** End-to-end retention/deletion verified in production-like conditions, sensitive-data redaction verified, and the calibration backtest set populated per section 13.3.

**Prompt:**
```
You are hardening data retention/deletion and seeding calibration data for AASE ahead of production readiness.

Read first:
- /docs/context.md (section 3 rule 10)
- /docs/AASE_Consolidated_Project_Documentation.md (sections 13.3, 14.2, appendix A.2, A.3)

Task:
1. Verify and harden the retention/deletion cascade from Sprint 1.4 end-to-end against every table in section 14.1, including blob storage cleanup, cache/lease cleanup in Valkey, and any OTel/log data containing user content.
2. Verify sensitive-data redaction: confirm secrets/PII scanned out of tool/model output are never persisted or logged anywhere (audit the full pipeline, not just the Trust Gate).
3. Populate the 15-20 item synthetic/historical backtest set from section 13.3 step 1 (including past product launches with known outcomes) using the schema built in Sprint 5.3, and build the ingestion script into a real, runnable state.
4. Document the outcome_reports collection strategy (section 13.3 step 2) so calibration can proceed later without depending solely on voluntary follow-up.
5. Write integration tests proving zero orphaned data after full project deletion (across Postgres, BlobStore, Valkey, and OTel/log stores) and confirming the backtest set is queryable.

When done: run the full build and test suite, fix any errors, then commit and push to GitHub on branch sprint/7.4-retention-calibration-seed and open a PR.
```

### Sprint 7.5 — Production Readiness Gate Review & Deployment Hardening
**Delivers:** All three readiness gates from the master doc Appendix A.3 are verified and documented; deployment moves from MVP prod toward a hardened, monitored production posture.

**Prompt:**
```
You are running the final Production Readiness Gate Review for AASE before public launch.

Read first:
- /docs/context.md
- /docs/uiux.md
- /docs/tech-stack.md
- /docs/AASE_Consolidated_Project_Documentation.md (sections 20, 24, 28, appendix A)

Task:
1. Walk through and document evidence for each of the 3 readiness gates in Appendix A.3:
   - Before full multi-agent build: 3-5 manual runs beat a single strong model answer; lean baseline stack frozen; initial cost/latency model exists (reference Sprint 0.2 results).
   - Before private beta: evidence trust path blocks injection/secrets; tenant isolation verified; hard budgets/cancellation work; uncertainty wording is truthful (ICS only).
   - Before public production: retention/deletion works end-to-end; sensitive-data redaction verified; provider data-processing terms approved for target market; regression/load/chaos/rollback exercised; backups tested.
2. Verify all 14 Definition of Done items from section 28 against the current build and produce a checklist with pass/fail + evidence links (test names, dashboards, run IDs).
3. Harden the deployment: move from Docker Compose MVP prod toward the small managed container platform target from section 24, with backups configured and tested, and confirm Ray/Neo4j/Kubernetes/Qdrant remain correctly gated as deferred per tech-stack.md section 2 (not accidentally introduced).
4. Verify the security & privacy checklist from section 20 (zero-trust content, least-privilege tool allowlists, no arbitrary code execution, SSRF-safe fetching, per-user/per-run rate limits, human confirmation required for any future action integration) is fully implemented.
5. Produce a final /docs/production-readiness-report.md summarizing all findings and any remaining gaps with owners.

When done: run the full build and full test suite (including load/chaos/security suites), fix any errors, then commit and push to GitHub on branch sprint/7.5-production-readiness-review and open a PR.
```

---

## Progress Tracking

| Phase | Sprint | Status | Notes |
|---|---|---|---|
| 0 | 0.1 Repo scaffolding | Implemented in this cut | Monorepo, Compose, CI, health + landing |
| 0 | 0.2 Manual validation harness | Implemented in this cut | CLI + Germany seed + scorecard template |
| 1 | 1.1 Project/Run lifecycle | Implemented in this cut | Schema, state machine, project/run APIs |
| 1 | 1.2 LiteLLM gateway & budget | Implemented in this cut | ModelGateway, estimator, governor, model_calls |
| 1 | 1.3 SSE & frontend shell | Implemented in this cut | SSE + workspace / new-run / live status |
| 1 | 1.4 Outcome schema & deletion | Implemented in this cut | Outcome + follow-up + retention cascade |
| 2 | 2.1 Web research tools | Not started | |
| 2 | 2.2 Document upload/parsing | Not started | |
| 2 | 2.3 Trust gate | Not started | |
| 2 | 2.4 Retrieval & evidence UI | Not started | |
| 3 | 3.1 AgentSpec/MAF skeleton | Not started | |
| 3 | 3.2 Launch roster (first slice) | Not started | |
| 3 | 3.3 Typed messaging & anti-sycophancy | Not started | |
| 3 | 3.4 Full launch roster | Not started | |
| 4 | 4.1 Candidate generation | Implemented in this cut | Distinct families + candidates + simhash |
| 4 | 4.2 Critic gate | Implemented in this cut | Rubric, repair-or-remove, agent_events |
| 4 | 4.3 Blind tournament | Implemented in this cut | Pairwise votes, cutoffs, correlation |
| 4 | 4.4 Claim ledger & verification | Implemented in this cut | ClaimCheck + Evidence wiring |
| 5 | 5.1 WorldState & branches | Implemented in this cut | Base/Optimistic/Adverse + GET /branches |
| 5 | 5.2 Counterfactual replay | Implemented in this cut | REPLAYING loop, promote second-best |
| 5 | 5.3 Ranking & ICS | Implemented in this cut | S(c), ICS explainer, calibration schema |
| 6 | 6.1 Live run & Society view | Implemented in this cut | SSE progress + React Flow society |
| 6 | 6.2 Scenario view & Candidate arena | Implemented in this cut | Branch cards + arena + Recharts |
| 6 | 6.3 Evidence explorer | Implemented in this cut | Claim anchors, class/trust, freshness |
| 6 | 6.4 Decision pack / Launch report | Implemented in this cut | GET /result + report layout |
| 6 | 6.5 Steering & cancellation UX | Implemented in this cut | POST /steer + confirm-cancel |
| 7 | 7.1 Observability & auditability | Implemented in this cut | OTel/Prometheus + reconstruct |
| 7 | 7.2 Full testing suite | Implemented in this cut | Golden, chaos, security, load scripts |
| 7 | 7.3 Failure recovery & kill switch | Implemented in this cut | §23 fallbacks + ops kill switch |
| 7 | 7.4 Retention & calibration seed | Implemented in this cut | Cascade + 18 backtest cases |
| 7 | 7.5 Production readiness review | Implemented in this cut | production-readiness-report.md |
