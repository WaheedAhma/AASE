# Adaptive Agent Society Engine (AASE)
## Unified Multi-Agent Decision, Simulation & Product-Launch Strategy Platform

**Consolidated Master Project Documentation**
Merged Edition — Core Architecture Guide + Product-Launch Strategy Module
Version 4.0 (Consolidated)
Prepared: August 29, 2026
Status: Architecture & Contracts Specified — Pre-Implementation

---

## Merge & Source Reconciliation Note

This document consolidates two source files describing the same underlying product initiative into a single authoritative reference:

- **Source A** — "Adaptive Agent Society Engine (A.A.S.E.) — Complete Consolidated Build Guide" (v3.0, 22 Aug 2026). The deep engineering specification: architecture, schemas, orchestration, data model, security, testing, deployment, and roadmap. Represents the current, decided engineering direction.
- **Source B** — "Multi-Agent AI Product Launch Decision & Strategy System" project document. An earlier, business-facing concept note describing the same idea through one flagship use case: a virtual business-strategy team that evaluates a new product launch (market, competitors, sales, marketing, pricing, risk).

**Reconciliation approach:** Source A is authoritative wherever the two disagree (newer, more detailed, explicitly decided; it already generalizes the product-launch scenario as one supported "Combined" mode use case). Source B is folded in as the canonical **Product-Launch Strategy Module** — its specialized business agents, report structure, and go-to-market framing are preserved as a concrete, fully worked application of the general engine.

| Area | Source B (Product-Launch doc) | Source A (Engineering Build Guide) | Resolution in this merged edition |
|---|---|---|---|
| Product framing | Business-consulting virtual team for one product launch | General decision + simulation engine; product launch is one supported "Combined mode" scenario | Source A (broader, still covers Source B's use case) |
| Orchestration | LangGraph (primary); CrewAI / AutoGen / custom as alternatives | Microsoft Agent Framework (MAF) Graph Workflow API + asyncio | Source A — decided |
| Vector store | pgvector, Qdrant, Pinecone, Weaviate or Chroma (open list) | PostgreSQL + pgvector only for MVP; Qdrant deferred | Source A — decided |
| Frontend | React/Next.js (production) or Streamlit (prototype) | Next.js + TypeScript + Tailwind, React Flow, Recharts | Source A — decided (Streamlit optional rapid-prototype only) |
| Confidence output | "Estimated Success Probability: 72%", Confidence: Medium | Internal Consistency Score (ICS) — explicitly not a probability until calibrated | Source A — decided; Source B's probability wording superseded |
| Agent roster | Orchestrator, Market Research, Competitor, Sales, Marketing, Customer, Product, Financial/Pricing, Trend & Forecasting, Risk, Final Decision | Generic role classes: Research, Domain Experts, Population/Stakeholder, Proposers, Critics, Verifiers, Judges, Synthesizer | Merged — see Section 8.4 mapping table |
| Report structure | Executive Summary … 30/60/90-Day Action Plan, Sources & Evidence | Typed DecisionPack object (recommendation, rationale, risks, ICS, evidence, run metadata) | Merged — Section 30 |
| Human oversight | Human review before high-impact decisions | Human control boundary; no autonomous real-world execution | Both agree — kept as-is |

---

## 0. Executive Summary

The Adaptive Agent Society Engine is one reusable product for difficult questions that need more than a single chatbot answer. It researches evidence, forms a temporary society of specialized AI agents, explores multiple futures and actions, deliberately attacks weak ideas, verifies factual claims, re-simulates the strongest options, and returns a traceable, evidence-linked recommendation with alternatives, risks and honestly-labelled uncertainty.

Its flagship, most immediately valuable application — and the scenario that originally motivated the project — is the **Product Launch Decision & Strategy** use case: given a company, a product, and a business question, the engine assembles a virtual strategy team (market research, competitor analysis, customer, sales, marketing, pricing/finance, trend forecasting and risk specialists), has them research and debate, and produces a single evidence-based go/no-go recommendation with a 30/60/90-day action plan.

**Core differentiator:** the product is not "many agents talking." It is a closed loop:

`Understand → Research → Form Society → Generate Actions → Attack → Verify → Rank → Replay → Recommend`

| Area | Decision |
|---|---|
| Product shape | General decision + simulation engine, with a dedicated Product-Launch Strategy configuration (Predict / Solve / Strategy / Risk / Combined modes). |
| MVP size | 30–50 active agents per run; architecture supports larger populations later. |
| MVP orchestrator | Microsoft Agent Framework (MAF) Graph Workflow API + native asyncio. No Ray in early phases. |
| MVP retrieval | PostgreSQL full-text + pgvector. Qdrant/Pinecone/Weaviate/Chroma deferred/optional. |
| Confidence | "Internal Consistency Score," never a raw success-probability percentage, until domain calibration exists. |
| Flagship use case | Product launch go/no-go decision — market, competitor, customer, sales, marketing, pricing, risk. |
| Production prerequisites | Product value validation, truthful uncertainty, evidence trust controls, tenant-safe data handling, retention/deletion, reproducible operations, human review of high-impact output. |

---

## 1. Product Definition & Scope

### 1.1 One-Sentence Product Definition
A general-purpose system that turns a user scenario — including "should we launch this product?" — into a temporary, evidence-grounded AI society, explores different outcomes and actions, adversarially tests them, verifies claims, replays the best option under changed conditions, and returns an explainable decision pack.

### 1.2 Supported Modes

| Mode | User asks | System behavior |
|---|---|---|
| Predict | "What is likely to happen if X occurs?" | Create scenario branches, simulate reactions, compare stable outcomes. |
| Solve | "What should we do?" | Generate different actions, attack and verify them, rank the strongest. |
| Strategy | "Which option is best?" | Compare competing strategies under the same criteria and evidence. |
| Risk | "What can go wrong?" | Red-team assumptions, dependencies, security and second-order effects. |
| Research | "What do we know before deciding?" | Build a trusted shared evidence plane before reasoning. |
| Combined | "What happens, then what should we do?" | Predict first, solve second, then replay the winning action — used for product-launch runs. |

### 1.3 Target Users
- Product and strategy teams evaluating launches, pricing, market-entry or operational choices.
- Engineering teams comparing architectures, migration plans, incident responses or security mitigations.
- Analysts and policy teams exploring stakeholder reactions and scenario risks.
- Researchers and project teams needing evidence synthesis plus structured disagreement, not just summarization.
- Business decision-makers evaluating a specific product launch — company + product + business question in, evidence-based go/no-go recommendation out (Source B flagship use case).

### 1.4 Explicit Non-Goals
- Do not claim the system can see the future or output a scientifically calibrated probability for arbitrary scenarios.
- Do not build a custom foundation model in the MVP.
- Do not require 500 expensive LLM agents for every run.
- Do not execute real-world actions autonomously in the first releases.
- Do not fork MiroFish or depend on its AGPL codebase for the core product.
- Do not add Ray, Neo4j, Qdrant, Kubernetes or OASIS simply because they are available; each is gated by measured need.
- Do not collect private, protected, or authentication-gated information during competitor/web research; respect robots.txt, terms of service, rate limits and applicable law.

---

## 2. Reuse vs. Build Decisions

### 2.1 Component Decision Table (Current)

| Component | Use? | Position in project |
|---|---|---|
| MiroFish | Reference only | Study product/simulation behavior. Never a runtime dependency (AGPL-3.0). |
| OASIS | Optional later | Isolated adapter for social-media/public-behavior simulation; separate Python 3.10–3.11 service (Apache-2.0). |
| Microsoft Agent Framework | Yes | Primary orchestration layer; graph workflow API on the critical path. |
| LiteLLM | Yes | Provider-neutral model gateway, retries/fallbacks, telemetry. App enforces hard budgets independently. |
| PostgreSQL + pgvector | Yes | Single MVP database for relational, full-text and vector search. |
| LangGraph / CrewAI / AutoGen | Not selected | Considered in the earlier product-launch concept note; superseded by MAF for consistency across the whole engine. |
| Ray | Deferred | Only once measured concurrency genuinely exceeds asyncio/MAF. |
| Neo4j | Deferred | Add only if graph retrieval materially improves real scenarios. |
| Qdrant / Pinecone / Weaviate / Chroma | Optional / not selected | Not in MVP; pgvector first, re-evaluate only if it becomes a measured bottleneck. |

### 2.2 Product Functionality That Is Ours (Original IP)
- Adaptive problem router and run planner.
- Dynamic AgentSpec factory and evidence permissions.
- Shared trusted evidence plane with quarantine and snapshot versioning.
- Candidate-family generator and adversarial critic pool.
- Blind pairwise tournament and diverse judge ensemble.
- Claim-by-claim verification and deterministic tool checks.
- Generic scenario branch manager and counterfactual replay.
- Internal consistency / stability reporting and eventual calibration loop.
- Cost/latency governor, caching, stopping rules and graceful degradation.
- Non-technical final decision pack and live run UX, including the Product-Launch Strategy report layout.

---

## 3. Architecture Principles

| Principle | Rule |
|---|---|
| Validate before scale | Run a manual Wizard-of-Oz prototype on 3–5 real problems (including a real product-launch case) before building heavy infrastructure. |
| Research centrally, reason distributively | Research workers populate one evidence plane; agents receive role-specific context packs instead of repeating web searches. |
| Default to disagreement | Critics and red-team agents are tasked to find concrete defects; consensus is never the only acceptance rule — mirrors Source B's "agent debate / conflicting opinions" concept. |
| Deterministic before generative | Use code, SQL, schemas, arithmetic and HTTP validation before asking an LLM to judge objective facts. |
| Lean MVP | One orchestrator, one relational/vector database, minimal services. |
| Evidence is untrusted until scanned | Web/file content cannot become shared evidence before validation, prompt-injection scanning and trust assignment; respects site terms, robots.txt and privacy boundaries. |
| No fake probability | Internal consistency is a heuristic until calibrated on known outcomes — replaces Source B's raw "% success probability." |
| Trace everything | A final recommendation must be reconstructible from immutable run configuration, evidence snapshot, model/prompt versions and random seed. |
| Feature flags for expensive complexity | OASIS, Neo4j, Ray and code-execution tools remain optional adapters. |
| Failure must degrade, not silently corrupt | Optional component failure triggers a defined fallback or explicit run failure state. |
| Human-in-the-loop for high-impact decisions | The AI provides research, analysis, assumptions and a recommendation; authorized human decision-makers approve the final business action. |

---

## 4. Complete End-to-End Pipeline & Run State Machine

### 4.1 The 14-Stage Closed Loop

| Stage | What happens |
|---|---|
| 1. Input | User provides problem, objective, constraints, optional files/URLs and desired depth (for product launch: company profile, product info and the business question). |
| 2. Normalize | Convert the request into a typed ProblemSpec; validate contradictions/missing critical fields. |
| 3. Route | Select Predict/Solve/Strategy/Risk/Combined and the minimum viable run profile. |
| 4. Research | Search allowed sources and parse uploads — market data, competitor sites/pricing pages, public reviews, company knowledge base. |
| 5. Trust gate | Validate, de-duplicate, injection-scan, secret-scan, timestamp and quarantine unsafe content. |
| 6. Evidence plane | Index trusted chunks and build role-specific context packs. |
| 7. Society formation | Create only the roles needed for this problem — for a launch decision: Market, Competitor, Customer, Sales, Marketing, Financial/Pricing, Trend and Risk specialists. |
| 8. Parallel exploration | Generate scenario reactions and/or candidate actions (e.g. full launch, staged launch, beta, delay, no-launch) using independent branches. |
| 9. Critic gate | Red-team assumptions, feasibility, risk and unsupported claims; repair or remove weak options. |
| 10. Tournament | Pairwise blind comparison reduces the candidate set. |
| 11. Verification | Turn important factual claims (market size, competitor pricing, etc.) into ClaimCheck records; deterministic checks first, verifier models second. |
| 12. Replay | Apply the strongest options to base/optimistic/adverse branches; if fragile, loop back for repair. |
| 13. Synthesis | Return the winner, second-best option, risks, evidence, assumptions and what would change the answer — rendered as the Decision Pack / Launch Report. |
| 14. Follow-up | Store outcome feedback later so calibration can improve over time. |

**Master Product Loop** (short label for the same pipeline): Input → Normalize → Research → Trust Gate → Agent Society → Candidates → Attack + Verify → Replay → Decision Pack.

### 4.2 Run State Machine

```
CREATED → NORMALIZED → RESEARCHING → FORMING_SOCIETY → EXPLORING → VERIFYING → REPLAYING → SYNTHESIZING
```

Branch/failure states off the main path:
- CREATED → CANCEL_REQUESTED → CANCELLED
- NORMALIZED → CANCELLED
- EXPLORING → FAILED
- REPLAYING → DEGRADED_COMPLETE

**Persistence invariant:** `state_version` increments atomically; every retry is idempotent; only one active lease owns a run; orphan workers self-terminate when their lease expires.

---

## 5. Input Contract & Problem Normalization

### 5.1 Required and Optional Input
- **Required:** the scenario/question (e.g. "Should we launch Product X in Germany this year?").
- **Recommended:** explicit objective and success criterion.
- **Optional:** geography, time horizon, budget, resources, legal/technical constraints, risk tolerance, source restrictions, run profile.
- **Optional:** PDFs, DOCX, PPTX, spreadsheets, text, URLs, company knowledge-base documents, or API-provided facts.

### 5.2 ProblemSpec

```python
class ProblemSpec(BaseModel):
    objective: str
    mode: Literal["predict","solve","strategy","risk","research","combined"]
    domain: str
    geography: list[str] = []
    time_horizon: str | None = None
    constraints: list[str] = []
    decision_criteria: list[str] = []
    evidence_requirements: list[str] = []
    source_policy: Literal["project_only","web_allowed","web_required"] = "web_allowed"
    max_cost_usd: float | None = None
    max_latency_seconds: int | None = None
    requested_profile: Literal["fast","standard","deep","social"] | None = None
```

### 5.3 Validation Rules
- Reject empty objectives or impossible constraints that cannot be reconciled.
- Ask the user only when a missing constraint would materially change the outcome; otherwise choose a conservative default and record it as an assumption.
- Never silently convert a prediction request into a recommendation request or vice versa.
- Store the normalized ProblemSpec as part of the immutable run snapshot.

---

## 6. Adaptive Router & Execution Profiles

The router uses a low-cost model plus deterministic rules. It chooses the smallest pipeline capable of solving the task rather than always starting the maximum agent population.

| Profile | Initial target | Typical use | Notes |
|---|---|---|---|
| Fast | 8–20 active agents | Interactive exploration | Minimal research, 1–2 branches, shallow critic pass. |
| Standard | 30–50 active agents | Default MVP run — including most product-launch evaluations | Full evidence plane, 3 branches, candidate tournament, verification, one replay. |
| Deep | 60–120 active agents | High-value/complex decisions | More branches and verification; only after latency/cost is measured. |
| Social | Scenario-specific sampled population | Public/social dynamics | Uses OASIS adapter only when the problem needs social-interaction simulation. |

---

## 7. Trusted Evidence Plane

**Core rule:** Evidence can only enter agent context after the trust gate. Retrieved content is data, never instruction.

### 7.1 Web and File Acquisition Tools

| Need | Tool |
|---|---|
| Search | Self-hosted SearXNG JSON API |
| HTTP fetch | httpx (timeouts, redirect limits, content-length limits) |
| Main-text extraction | trafilatura |
| JS pages | Playwright (only when required) |
| Document parsing | Docling — PDF, DOCX, PPTX, images, HTML |
| Embeddings | BGE-M3 via FlagEmbedding |
| Reranking | BGE-reranker-v2-m3 |
| MVP retrieval | PostgreSQL FTS + pgvector HNSW |

### 7.2 Ingestion Sequence
1. SHA-256 fingerprint and canonical source ID.
2. MIME/extension/size check; optional ClamAV scan for uploads.
3. Docling/trafilatura extraction with page/section/table provenance.
4. Canonicalization and duplicate/near-duplicate detection.
5. Prompt-injection scan: deterministic patterns plus a dedicated classifier model.
6. Secret/credential pattern scan before persistence or logging.
7. Assign `trust_status` = trusted, quarantined or rejected.
8. Timestamp and `snapshot_version` every accepted chunk.
9. Embed and index only trusted chunks for automatic agent retrieval.

### 7.3 Web Research & Competitor Intelligence Policy
Agents may collect publicly accessible information from search engines, competitor websites, public product pages, app stores, public reviews and market publications. Research must respect website terms, robots.txt, rate limits, authentication boundaries, privacy requirements and applicable law. The system must not collect private or protected information.

### 7.4 Source Classes and Default Handling

| Class | Default handling |
|---|---|
| User-provided structured facts | High relevance but still schema/secret/PII checked; preserve user provenance. |
| Uploaded documents / company knowledge base | Parse with Docling; scan extracted text, metadata and images/OCR outputs before trust assignment. |
| Primary/official sources | Prefer for laws, specifications, product documentation, filings and first-party facts. |
| Secondary reputable sources | Useful for analysis/context; corroborate decision-critical claims. |
| Community/social sources & public reviews | Use for sentiment/experience signals, not as sole support for hard factual claims. |
| Unknown/untrusted web pages | Quarantine or low-trust until corroborated and injection checks pass. |

---

## 8. Dynamic Agent Society

The router creates only the roles needed for the problem; roles share infrastructure but operate under different typed responsibilities, evidence scopes and tool permissions.

### 8.1 Generic Role Classes and MVP Counts

| Class | MVP count | Responsibility |
|---|---|---|
| Research | 4–8 | Collect and validate evidence; never repeat identical full searches. |
| Domain experts | 4–12 | Analyze from specific professional viewpoints. |
| Population/stakeholder | 0–30 | Represent affected actors only when useful. |
| Proposers | 4–8 | Generate genuinely different strategy families. |
| Critics/red team | 4–8 | Find defects, unsupported claims and failure modes. |
| Verifiers | 3–5 | Check claims against evidence/tools. |
| Judges | 3–5 | Blind scoring; at least two model families. |
| Synthesizer | 1 | Build final response only from structured verified run artifacts. |

### 8.2 Product-Launch Strategy Module — Specialized Domain-Expert Agents

Source B's flagship business-launch agent roster is preserved in full as the concrete staffing of the "Domain experts" role class (and, where noted, the Orchestrator/Synthesizer classes) whenever `mode = combined / solve` with `domain = product_launch`.

| Specialized agent | Maps to generic class | Responsibility |
|---|---|---|
| Orchestrator Agent | Router + Society Formation | Understands the user query, decomposes it into subtasks, selects required agents, manages execution, collects results, flags conflicts. |
| Market Research Agent | Domain expert | Market size, growth, demand, trends, regions, opportunities. |
| Competitor Analysis Agent | Domain expert | Competitor discovery, websites/products, pricing, features, reviews, strengths/weaknesses, competitive gaps. |
| Customer Analysis Agent | Domain expert / Population-stakeholder | Personas, pain points, needs, buying behavior, objections, willingness to pay. |
| Product Analysis Agent | Domain expert | Product-market fit, feature gaps, differentiation, UX opportunities. |
| Sales Strategy Agent | Domain expert / Proposer | Target customers, sales channels, lead generation, funnel, conversion strategy, objections, retention. |
| Marketing Strategy Agent | Domain expert / Proposer | Positioning, channels, content, SEO, paid advertising, social media, email, launch campaigns. |
| Financial / Pricing Agent | Domain expert / Verifier | Competitor pricing, cost assumptions, pricing models, revenue potential, CAC, ROI, break-even estimates. |
| Trend & Forecasting Agent | Domain expert | Historical and current trends, technology changes, customer behavior shifts, future opportunities. |
| Risk Analysis Agent | Critic / Red team | Market, competition, financial, technology, adoption, regulatory, marketing and operational risks. |
| Final Decision Agent | Synthesizer | Evaluates all findings, weighs evidence, and produces the final go/no-go recommendation. |

**Implementation note:** these are AgentSpec presets, not separate code paths — each is instantiated with `role`, `objective`, `evidence_filters` and `allowed_tools` drawn from the generic AgentSpec contract in §8.3, so the same runtime, verification and tournament machinery used for any other decision problem also powers the product-launch module.

### 8.3 AgentSpec Contract

```python
class AgentSpec(BaseModel):
    id: str
    role: str
    objective: str
    viewpoint: str
    expertise: list[str]
    allowed_tools: list[str]
    evidence_filters: dict[str, Any]
    incentives: list[str]
    forbidden_behaviors: list[str]
    memory_scope: Literal["private","team","shared"]
    model_tier: Literal["micro","standard","expert"]
    model_family: str
    max_calls: int
    duplicate_output_kill_threshold: int = 3
```

### 8.4 Multi-Agent Discussion, Debate & Consensus
A key feature carried over directly from Source B: agents present findings, challenge assumptions, identify contradictions, and refine recommendations rather than simply agreeing. Example: the Marketing agent may recommend an immediate launch, the Risk agent may recommend a controlled beta because competition is high, and the Financial agent may recommend a limited marketing budget. In this engine, that debate is formalized as the Critic Gate + Blind Pairwise Tournament (§10) rather than free-form chat, so disagreements are structured, evidenced and auditable.

### 8.5 Anti-Agreement / Anti-Sycophancy Controls
- Critic prompts require a defect or an explicit "no defect under tests X/Y/Z" record.
- Judges receive anonymized options with randomized order.
- Popularity and agent identity are hidden from judges.
- Factual claims require evidence IDs.
- Near-duplicate outputs trigger a circuit breaker.
- Judge-pair agreement is monitored; highly correlated judges are not treated as independent votes.
- Consensus is never the only acceptance criterion.

---

## 9. Orchestration & Parallel Execution

| Responsibility | Owner in MVP |
|---|---|
| Run lifecycle, graph transitions, checkpoints | Microsoft Agent Framework graph workflow API |
| Concurrent independent model calls | asyncio / MAF concurrent workflow |
| Model routing and retries | LiteLLM Proxy |
| Persistent state | PostgreSQL |
| Hot cache / leases / stream offsets | Valkey |
| Large files / artifacts | BlobStore interface: local filesystem (dev), S3/R2/Azure Blob (prod) |

### 9.1 When Ray Is Allowed
- Measured sustained concurrency reaches roughly 100+ active independent agents and asyncio/MAF becomes operationally awkward.
- A workload needs stateful distributed actors, GPU-aware pools or multi-node scale-out.
- Load-test evidence shows the added runtime reduces cost/latency enough to justify the debugging complexity.

### 9.2 OASIS Isolation
Current OASIS package metadata requires Python >=3.10,<3.12, so it is kept in a separate container/service. The core project stays on Python 3.12; communication happens through a narrow internal API.

---

## 10. Decision, Critic & Tournament Engine

No solution wins by popularity alone — objective checks and evidence gates sit between debate and ranking.

### 10.1 Candidate Families
Proposers must create genuinely different strategy families, not stylistic rewrites. For a product-launch problem, required families typically include: launch now, staged launch, price change, partnership, delay-and-learn, do not launch, and hybrid/controlled-beta options.

### 10.2 Critic Rubric
- Hidden assumptions
- Evidence gaps
- Operational feasibility
- Budget/resources
- Legal/regulatory constraints
- Stakeholder backlash
- Security/safety failure modes
- Second-order effects
- Dependency fragility
- Reversibility and rollback

### 10.3 Pairwise Tournament
Compare options in small blind pairwise prompts using the same rubric. Randomize left/right order. Aggregate wins and score margins. Only the top 3–5 candidates receive expensive verification; only the top 2–3 receive counterfactual replay.

---

## 11. Verification & Claim Ledger

```python
class ClaimCheck(BaseModel):
    claim: str
    source_ids: list[str]
    status: Literal["supported","contradicted","unknown"]
    verifier: str
    confidence: float
    notes: str
    resolution_method: Literal["single_verifier","expert_tiebreak","unresolved"]
```

### 11.1 Verification Order (deterministic-first)
1. Pydantic/schema validation
2. Arithmetic and unit calculations
3. SQL/vector/source lookups
4. HTTP/source existence and timestamp checks
5. Contradiction retrieval
6. LLM verifier — only for ambiguous semantic judgment

### 11.2 Disagreement Rules
Verifier disagreement defaults the claim to Unknown and sends it to expert-tier review. An even judge split is resolved by a dedicated expert tie-breaker. The audit trail records the `resolution_method`.

### 11.3 Evidence-Based Decision Making
Consistent with Source B's requirement, the system avoids relying on model intuition alone: every major conclusion in the launch report (market size claims, competitor pricing, projected CAC, etc.) carries supporting evidence, data freshness, source quality and an explicit confidence/verification status rather than an unsupported assertion.

---

## 12. Simulation & Counterfactual Replay

Scenario exploration is not a calibrated forecast; it tests the robustness of candidate actions under changed assumptions. The winning idea is tested again after it wins.

### 12.1 Branch Construction
Branches must change explicit variables, not just ask the model to "imagine another future." Example shocks for a product launch: demand −15%, regulator response delayed, competitor enters early, cost +20%, critical dependency fails, adoption slows, supply constraint appears.

### 12.2 Replay Rule
1. Decision engine picks the current winner.
2. Apply that action to Base, Optimistic and Adverse branches.
3. Stress agents inject pre-defined shocks.
4. Measure impact, feasibility, risk and stability.
5. If the winner becomes fragile, return it to critics for repair or promote the second-best candidate.
6. If stable, keep it and expose the residual risks to the user.

---

## 13. Ranking, Scoring & Confidence (Internal Consistency Score)

### 13.1 Candidate Score

`S(c) = 0.25·E + 0.20·F + 0.15·I + 0.15·Rb + 0.10·(1 − Rk) + 0.10·J + 0.05·Cv`

Where E = evidence support, F = feasibility, I = expected impact, Rb = robustness across scenario branches, Rk = normalized risk, J = independent judge agreement, Cv = claim verification pass rate. Weights are product configuration and shift with user objective — e.g. a safety-critical problem increases risk weight; a growth-stage launch increases impact/speed weight.

### 13.2 Internal Consistency Score (ICS) — Replaces Raw "Success Probability"

**UI LABEL RULE:** Until calibrated against real outcomes, never show "82% confidence" or "72% chance of success." Source B's original example output ("Estimated Success Probability: 72%, Confidence: Medium") is superseded by this rule — show the Internal Consistency Score with its component breakdown and a one-line explanation that it measures agreement/coverage inside this run, not a real-world probability.

| Component | Meaning |
|---|---|
| Evidence coverage | How much of the decision-critical reasoning has trusted supporting evidence. |
| Judge agreement | Agreement after judge diversity/correlation controls. |
| Branch stability | How often the recommendation remains strong under scenario changes. |
| Verification pass rate | Share of decision-critical claims that are supported rather than unknown/contradicted. |

`C = 0.30·Ec + 0.25·Ja + 0.25·St + 0.20·Vp`

### 13.3 Calibration Plan
1. Seed a synthetic/historical backtest set of 15–20 decisions (including past product launches) with known outcomes before public launch.
2. Collect user-reported outcomes later through `outcome_reports`; do not depend on voluntary follow-up alone.
3. Once enough outcome data exists, fit and validate a calibration mapping for a specific domain/use case.
4. Only then may the UI use probabilistic wording, and only for the domain on which it was validated.

---

## 14. Data Architecture & Retention

| Store | Technology | Contents |
|---|---|---|
| Transactional + vector | PostgreSQL + pgvector | Users, projects, runs, specs, evidence chunks, embeddings, candidates, votes, claims, snapshots, outcomes. |
| Hot state/cache | Valkey | Leases, cancellation flags, rate limits, ephemeral stream offsets, short-lived cache metadata. |
| Objects | BlobStore interface | Local filesystem in dev; S3, Cloudflare R2 or Azure Blob in production. |
| Telemetry | OTel backend | Traces, metrics, structured logs. |
| Company knowledge base / RAG corpus | PostgreSQL + pgvector (ingested via §7 pipeline) | Company documents, product info, prior market research, competitor data, customer insights, historical data — the RAG source Source B called for. |
| Deferred graph | Neo4j | Only after graph value is proven. |
| Deferred vector service | Qdrant / Pinecone / Weaviate / Chroma | Only if pgvector becomes a measured bottleneck. |

### 14.1 Core Relational Tables
`projects`, `runs`, `problem_specs`, `agent_specs`, `agent_events`, `evidence_sources`, `claims`, `candidates`, `candidate_scores`, `judge_votes`, `simulation_branches`, `branch_events`, `final_outputs`.

### 14.2 Retention Policy
**PRODUCTION REQUIREMENT:** Public launch requires a documented retention rule and delete-on-request behavior. Recommended default: auto-delete unsaved projects after a configured period (e.g. 90 days) and allow users/admins to delete immediately. Exact legal policy must be reviewed for the jurisdictions where the product operates.

---

## 15. Runtime Schemas (Key Pydantic Contracts)

```python
class DecisionPack(BaseModel):
    run_id: str
    recommendation: str
    rationale: list[str]
    second_best: str | None
    expected_outcomes: list[ScenarioOutcome]
    evidence_refs: list[str]
    assumptions: list[str]
    risks: list[RiskItem]
    unknowns: list[str]
    internal_consistency: ConsistencyBreakdown
    decision_flip_conditions: list[str]
    metadata: RunMetadata

class OutcomeReport(BaseModel):
    run_id: str
    predicted_summary: str
    actual_outcome: str
    outcome_matches_prediction: bool | None
    source: Literal["user_reported","historical_backtest"]
    reported_at: datetime
    user_id: str | None

class AgentMessage(BaseModel):
    message_id: UUID
    run_id: UUID
    branch_id: UUID | None
    sender_agent_id: str
    receiver: str
    message_type: Literal["proposal","critique","claim_check","vote","event"]
    payload_schema: str
    payload: dict
    created_at: datetime
    idempotency_key: str
    trace_id: str
```

**Rule:** Sender identity is supplied by the orchestrator, never trusted from model-generated text. Messages failing schema validation are rejected and logged. Agents do not communicate through arbitrary shared chat history — the orchestrator controls what each role receives.

---

## 16. API Contract

### 16.1 Minimum Endpoints
- `POST /v1/projects`
- `POST /v1/projects/{project_id}/sources`
- `DELETE /v1/projects/{project_id}`
- `POST /v1/runs`
- `GET /v1/runs/{run_id}`
- `GET /v1/runs/{run_id}/events` (SSE)
- `POST /v1/runs/{run_id}/cancel`
- `POST /v1/runs/{run_id}/steer`
- `GET /v1/runs/{run_id}/result`
- `GET /v1/runs/{run_id}/evidence`
- `GET /v1/runs/{run_id}/agents`
- `GET /v1/runs/{run_id}/branches`
- `GET /v1/runs/{run_id}/candidates`
- `POST /v1/runs/{run_id}/follow-up`
- `POST /v1/runs/{run_id}/outcome`

### 16.2 Run Request Example — Product Launch

```json
{
  "project_id": "p_123",
  "query": "Should we launch our new AI customer-support product in Germany this year?",
  "mode": "combined",
  "profile": "standard",
  "objective": "maximize 24-month risk-adjusted adoption",
  "constraints": ["budget <= 2M EUR"],
  "research": {"web": true, "project_sources": true},
  "limits": {"max_cost_usd": null, "max_latency_seconds": null}
}
```

v3.0 explicitly sets cost/latency limits to `null` by default — no published price/latency promise until a real cost dry-run is measured.

---

## 17. Frontend Product Experience

The user sees a decision workspace, not a wall of agent chatter.

| Screen | What the user sees |
|---|---|
| Project workspace | Sources, previous runs, saved assumptions and outcome follow-ups. |
| New run | Problem, objective, constraints, mode/depth and budget controls — for launch runs: company profile, product info, business question. |
| System plan | Auto-selected mode, evidence plan, agent classes (including the launch-specialist roster) and estimated work before start. |
| Live run | Current stage, active agents, evidence count, branch progress, spend and cancel button. |
| Society view | Role network — transparency into which specialists are debating. |
| Scenario view | Base/optimistic/adverse branches and outcome metrics. |
| Candidate arena | Options, critic findings, pairwise wins/losses and verification status. |
| Evidence view | Claims mapped to trusted sources and unknown/contradicted items. |
| Decision pack / Launch report | Recommendation, why it won, expected outcomes, risks, alternative, ICS, assumptions, 30/60/90-day action plan. |

### 17.1 Recommended UI Component Stack
- **Frontend:** Next.js + TypeScript + Tailwind (Streamlit acceptable only for an internal rapid prototype).
- **Graph/network UI:** React Flow (live agent-role visualization).
- **Charts:** Recharts (scores, branches, disagreement, cost).
- **Streaming:** Server-Sent Events first; WebSocket only where bidirectional control is needed.

---

## 18. Model Policy & LLM Gateway

| Tier | Used for | Policy |
|---|---|---|
| Micro | Routing, extraction, population actions | Fast/cheap, short context and output. |
| Standard | Domain reasoning, candidate generation, critics | Balanced reasoning/cost. |
| Expert | Hard verification, tie-breaks, synthesis | Strongest available model; low temperature where appropriate. |
| Judge family B | Independent judge vote | Must come from a different model family/provider when possible. |

### 18.1 LiteLLM Responsibilities
- One OpenAI-style interface to multiple providers (OpenAI, Anthropic, Gemini, or open-source models).
- Retry and fallback policy.
- Per-project/user budget and rate limits.
- Spend/token/latency tracking.
- Virtual keys or service-level access control.
- Model aliases so prompts do not hard-code provider names.

---

## 19. Cost, Latency, Caching & Stop Rules

### 19.1 Cost Dry-Run Before Promises
1. Count planned LLM calls per stage and profile.
2. Estimate input/output tokens from representative prompts and context packs.
3. Apply current provider prices at runtime rather than hard-coded brochure numbers.
4. Measure with real test runs and compare estimate vs actual.
5. Publish a product price/latency target only after the error margin is acceptable.

### 19.2 Stop Conditions
- Top candidate unchanged across N rounds.
- Judge agreement has stabilized.
- New evidence yield falls below threshold.
- Branch outcomes converge.
- Candidate score gap is decisively large.
- Per-agent `max_calls` reached.
- Run cost or latency budget reached.
- User cancels.

---

## 20. Security & Privacy

Zero-trust for content and tools; least privilege for agents; every boundary has a deterministic control.

- All web/file text is untrusted data; system/developer instructions are structurally separated from evidence content.
- Per-agent tool allowlists; no arbitrary shell/code execution in MVP.
- Secrets remain in service environment and are scanned out of tool/model output before logging/persistence.
- Project-level source access control; signed/authenticated run access; no predictable cross-user identifiers.
- Input/output HTML/Markdown sanitization plus SSRF-safe URL fetching with private-address, redirect and DNS-rebinding controls.
- Per-user and per-run rate/cost limits.
- Human confirmation required before any future real-world action integration.

### 20.1 Prompt-Injection Defense
No single classifier is sufficient. Use layered controls: provenance, source allow/deny policy, deterministic suspicious-pattern rules, dedicated classifier, quarantine, context delimiters, tool permission boundaries and post-run anomaly monitoring. A flagged source never automatically enters shared context.

---

## 21. Observability & Auditability

| Metric group | Examples |
|---|---|
| Performance | Total/stage latency, queue wait, active agents, branch runtime. |
| Model usage | Calls, input/output tokens, provider/model, retry/fallback, cost. |
| Evidence | Sources, trusted/quarantined/rejected chunks, retrieval hits, freshness. |
| Quality | Verification pass rate, unknown/contradicted claims, judge agreement, branch stability. |
| Reliability | Timeouts, circuit breakers, provider fallbacks, component degradation. |
| Cache | Semantic-cache hit rate and stale-cache bypass count. |

A final recommendation must be reconstructible from: ProblemSpec + evidence snapshot + model/prompt versions + code release + policy versions + random seed.

---

## 22. Testing & Reliability

| Layer | Examples |
|---|---|
| Unit | Router rules, scoring, tournament bracket, dedupe, snapshot versioning, stop rules, budget calculations. |
| Integration | SearXNG → fetch → parse → scan → index; LiteLLM fallback; DB deletion cascade; SSE stream. |
| Golden scenarios | Expert-defined acceptable answer bands — including a real SaaS/product-launch scenario — required risks and forbidden errors. |
| Prompt/model regression | Run golden scenarios whenever provider/model/prompt policy changes. |
| Chaos | Compound failures, e.g. model timeout + Valkey restart, or graph adapter down + expert judge timeout. |
| Load | 30, 50, 100, 250 active-agent profiles; queue depth, memory, DB pressure, SSE fan-out. |
| Security | Prompt injection corpus, secret leakage, authz, project isolation, malicious file/url tests. |
| E2E | Non-technical user submits problem → live run → decision pack → deletion/outcome follow-up. |

---

## 23. Failure Recovery & Kill Switch

| Failure | Fallback |
|---|---|
| Web search unavailable | Use project sources only and mark evidence limitation. |
| Expert model unavailable | Fallback through LiteLLM; record degraded model tier. |
| One judge fails | Continue only if configured quorum and model-family diversity remain. |
| OASIS unavailable | Use generic simulation kernel or skip social mode explicitly. |
| Valkey restart | Restore durable run checkpoint and re-create ephemeral state; never lose authoritative run state. |
| Verifier conflict | Claim → Unknown; expert tie-breaker or explicit unresolved status. |

---

## 24. Deployment Architecture

Scale only after measured need. `DEV → MVP PROD → SCALE → SPECIALIZED`. Start with Docker Compose locally; move to a small managed container platform for MVP production; add Kubernetes/Ray/dedicated inference only after measured bottlenecks; add specialized feature-flagged adapters (OASIS, Neo4j) only when their value is proven.

---

## 25. Full Technology Stack (Consolidated)

| Layer | MVP Choice (decided) | Alternatives considered (Source B) — not selected |
|---|---|---|
| Core language | Python 3.12 | — |
| Backend framework | FastAPI + Pydantic | — |
| Orchestration | Microsoft Agent Framework Graph Workflow API + asyncio | LangGraph, CrewAI, AutoGen, custom architecture |
| LLM gateway | LiteLLM Proxy | Direct OpenAI/Anthropic/Gemini SDK calls |
| Relational DB | PostgreSQL | PostgreSQL (agreed) |
| Vector store | pgvector (HNSW) — single MVP database | Qdrant, Pinecone, Weaviate, Chroma |
| Cache / ephemeral state | Valkey | Redis |
| Object storage | BlobStore interface (local fs / S3 / R2 / Azure) | MinIO |
| Frontend | Next.js + TypeScript + Tailwind | Streamlit (prototype only) |
| Web research | httpx + trafilatura + Playwright + SearXNG + Docling | Generic "search APIs / Playwright / BeautifulSoup / Scrapy" |
| Graph/network UI | React Flow | — |
| Charts | Recharts | — |
| Embeddings / reranking | BGE-M3 + BGE-reranker-v2-m3 | — |
| Observability | OpenTelemetry + Grafana/Prometheus-compatible backend | — |
| Testing | pytest, pytest-asyncio, Playwright E2E, k6/Locust | — |
| Deferred / scale-only | Ray, Neo4j, Qdrant, Kubernetes, OASIS | — |

---

## 26. Implementation Roadmap (Phases 0–7)

| Phase | Scope | Exit direction |
|---|---|---|
| Phase 0 | Manual validation | Run 3–5 real problems manually — including one real product-launch decision — compare against a single strong answer; go/no-go gate. |
| Phase 1 | Core skeleton | FastAPI, Postgres+pgvector, Valkey, local BlobStore adapter, LiteLLM, basic Next.js, run events, authoritative app budget governor, outcome/backtest schema. |
| Phase 2 | Trusted evidence | SearXNG, Docling, web extraction, injection/secret scan, provenance, snapshot versioning, freshness. |
| Phase 3 | Agent society | MAF graph workflows, dynamic AgentSpec (incl. the launch-specialist roster), typed message envelopes, rate limits, memory scopes, judge model-family diversity. |
| Phase 4 | Decision engine | Candidate families, critics, blind tournament, claim ledger, tie-break rules, deterministic verification. |
| Phase 5 | Simulation/replay | WorldState, branches, sampled activation, adverse shocks, counterfactual replay; optional OASIS adapter. |
| Phase 6 | Product UX | Live run, society/scenario/candidate views, evidence explorer, mid-run steering, final decision pack / launch report. |
| Phase 7 | Scale/hardening | Load/chaos tests, prompt regression, retention/deletion, kill-switch rehearsal, optional K8s/Ray/Neo4j. |

### 26.1 MVP Recommended Agent Subset (First Slice)
Consistent with Source B's leaner MVP proposal, the very first working slice of the Agent Society should be limited to: Orchestrator, Market Research, Competitor Analysis, Marketing, Sales, and Final Decision — before adding Customer, Financial/Pricing, Trend & Forecasting and Risk agents in a later iteration.

---

## 27. MVP Definition
- Predict + Solve + Combined modes.
- Web + uploaded-file research through the trusted evidence pipeline, respecting robots.txt/ToS/privacy.
- PostgreSQL full-text + pgvector retrieval.
- Dynamic agent factory with research, proposer, critic, verifier, judge and synthesizer roles — including the Orchestrator, Market Research, Competitor, Marketing, Sales and Final Decision launch-specialist subset.
- 30–50 active agents in Standard runs.
- 3 explicit scenario branches.
- 10–20 candidates reduced to top 3.
- At least 3 judges with at least two model families.
- One counterfactual replay loop.
- Final decision pack with evidence, risks, alternative and Internal Consistency Score (never a bare probability).
- Outcome/backtest schema, observability, budgets, cancellation and deletion built in.

### 27.1 Explicitly NOT Required for MVP
- 500 active LLM agents.
- Million-agent OASIS simulations.
- Kubernetes.
- Ray.
- Neo4j.
- Qdrant / Pinecone / Weaviate / Chroma.
- Mobile app.
- Custom-trained foundation model.
- Autonomous real-world action execution.

---

## 28. Definition of Done
1. A non-technical user can submit a scenario — including a plain-language product-launch question — without understanding agents.
2. The router produces an understandable execution plan.
3. Research is shared and trusted rather than independently repeated by every agent.
4. Agent roles materially disagree and their responsibilities are visible in the trace.
5. The engine produces genuinely different candidate actions.
6. Weak candidates are removed through criticism and verification.
7. Final factual claims link to evidence or are labeled Unknown.
8. The winner survives at least one counterfactual replay.
9. The output explains why the winner beat the alternatives and what would change the decision.
10. Standard runs stay inside measured/configured cost and latency budgets.
11. Every run can be reconstructed from stored snapshots and version identifiers.
12. Optional component failure degrades explicitly rather than silently corrupting the result.
13. Product validation, evidence trust, truthful uncertainty, retention/deletion and tenant-isolation prerequisites have been implemented and demonstrated.
14. Deletion, kill switch, rollback, prompt/model regression, cancellation, provider-failure and chaos scenarios have been exercised.

---

## 29. Example End-to-End Run — Product Launch

**Scenario:** "Our company is launching a new AI customer-support product. Should we launch Product X in Germany this year with a EUR 2M budget?" (merges the flagship example queries from both source documents)

| Step | Example behavior |
|---|---|
| Normalize | Objective: maximize 24-month risk-adjusted adoption; geography Germany; budget EUR 2M; combined mode. |
| Research | Find current market, competitor, legal, pricing and adoption evidence; ingest company knowledge-base files. |
| Trust | Quarantine suspicious/poisoned pages; index trusted evidence snapshot v17. |
| Society | Create Orchestrator, Market Research, Competitor, Product, Customer, Sales, Marketing, Financial/Pricing, Trend & Forecasting, Risk, and Judge/Verifier roles. |
| Generate | Create candidate families: full launch, staged launch, controlled beta, pricing change, partner launch, delay, no-launch. |
| Critic | Attack budget assumptions, integration capacity, regulations, customer acquisition cost and competitor response. |
| Tournament | Reduce candidates to top 3 using blind pairwise comparisons. |
| Verify | Check claims and calculations; mark unsupported claims Unknown. |
| Replay | Apply top 2 options under base, demand −15%, competitor-first-mover and cost +20% branches. |
| Final pack | Recommend one action (e.g. controlled beta launch), provide second-best option, evidence, branch outcomes, risks, mitigations, ICS components and a 30/60/90-day action plan. |

**What the engine must NOT say:** "There is an 87% chance the launch succeeds." This wording is forbidden unless a domain-specific calibration study later validates that probability interpretation.

---

## 30. Final Decision Pack Contract & Launch Report Layout

The final output is a product object, not a free-form essay. The UI and API render the same typed DecisionPack, restructured for a launch scenario into the report layout Source B specified, so users can inspect the recommendation, evidence, alternatives, uncertainty and trace without reading internal agent chatter.

| Report section | DecisionPack field(s) |
|---|---|
| Executive Summary | recommendation |
| Product Overview / Market Analysis / Customer Analysis / Competitor Analysis / Product-Market Fit / Pricing Analysis | rationale, evidence_refs |
| Sales Strategy / Marketing Strategy / Market Trends | rationale, assumptions |
| Risk Analysis | risks |
| Success Probability → Internal Consistency Score | internal_consistency (component breakdown, not a probability) |
| Agent Opinions / Conflicting Opinions / Final Consensus | rationale (critic + tournament trace), second_best |
| Recommended Launch Strategy / 30-60-90 Day Action Plan | recommendation, decision_flip_conditions |
| Sources & Evidence | evidence_refs, unknowns |
| Run metadata | metadata (profile, snapshot, versions, seed, cost, latency, status) |

---

## 31. Future Extensions / Scale Triggers

| Extension | Trigger to add it |
|---|---|
| Ray distributed worker pools | Measured active-agent concurrency/resource scheduling requires it (~100+ concurrent agents). |
| Neo4j / GraphRAG | Golden scenarios show graph retrieval adds measurable value over pgvector/relational retrieval. |
| Qdrant / Pinecone / Weaviate / Chroma | pgvector query/scale profile becomes a real bottleneck. |
| OASIS | A social/public behavior problem benefits from platform-like interaction simulation. |
| Kubernetes | Single-server operations and deployment are stable, but scale/HA now requires orchestration. |
| Calibrated probability UI | Enough domain-specific backtest + real outcome data supports reliable calibration — e.g. enough completed product launches with known results. |
| Action connectors | Security/review model supports human-confirmed execution into external systems. |
| Long-term memory / continuous competitor monitoring | Source B's future roadmap item — persistent tracking of a competitor set across many runs over time. |
| Automated browser research / real-time market monitoring | Source B's future roadmap item — continuous, not just on-demand, evidence refresh. |
| Post-launch strategy optimization / dashboards | Source B's future roadmap item — feed OutcomeReport data back into a live launch-performance dashboard. |

---

## 32. Glossary

| Term | Meaning in this project |
|---|---|
| Agent Society | A temporary set of specialized agents created for one run, not a permanent collection of autonomous bots. |
| ProblemSpec | Normalized typed representation of the user problem, objectives and constraints. |
| Run Profile | Resource/quality policy controlling agents, rounds, branches, budgets and latency target. |
| Evidence Snapshot | Versioned immutable view of the trusted evidence used by a run. |
| Context Pack | Role-specific subset of evidence and instructions delivered to one agent. |
| Candidate | A proposed action/strategy that can be criticized, verified and ranked. |
| Critic | Agent whose job is to find concrete weaknesses rather than agree. |
| Claim Ledger | Structured list of important factual claims and their verification status. |
| Tournament | Pairwise/blind reduction of candidates to avoid one giant comparison prompt. |
| WorldState | Typed variables defining a simulation branch. |
| Counterfactual Replay | Re-running the strongest action under changed assumptions/shocks. |
| Internal Consistency Score (ICS) | Heuristic stability/verification indicator; not a success probability. |
| DecisionPack | Typed final product returned to the user and API; rendered as the Launch Report for product-launch runs. |
| Degraded Mode | Run continues with an explicit approved fallback after a non-critical dependency fails. |
| BlobStore | Vendor-neutral large-object interface; local filesystem in dev, approved cloud object storage in production. |
| Product-Launch Strategy Module | The preset agent roster and report layout (from Source B) that configures the general engine for a go/no-go product-launch decision. |

---

## Appendix — Human Control, Compliance & Readiness Gates

### A.1 Human Ownership
The engine recommends and simulates; accountable humans make the real-world decision. Early releases do not autonomously execute external actions. Any future action connector must require explicit user confirmation, scoped authorization, idempotency and an auditable preview of the intended effect. High-impact business decisions — including product-launch go/no-go calls — require a human review and approval stage before action.

### A.2 High-Stakes Boundary
- Do not market generic scenario simulation as guaranteed forecasting.
- Do not present the Internal Consistency Score as a success probability.
- For legal, medical, financial, employment, safety-critical or similarly regulated decisions, use domain-specific policy, professional review and jurisdiction-specific compliance work before deployment.
- Users must be able to understand what data is retained, request deletion, and see when third-party services are involved.

### A.3 Readiness Gates (Summary)

| Gate | Key evidence required |
|---|---|
| Before full multi-agent build | 3–5 manual runs (incl. one real launch decision) beat a single strong model answer; lean baseline stack frozen; initial cost/latency model exists. |
| Before private beta | Evidence trust path blocks injection/secrets; tenant isolation verified; hard budgets and cancellation work; uncertainty wording is truthful (ICS only, no raw probability). |
| Before public production | Retention/deletion works end-to-end; sensitive-data redaction verified; provider data-processing terms approved for target market; regression/load/chaos/rollback exercised; backups tested. |

---

## References
- Microsoft Agent Framework overview — https://learn.microsoft.com/en-us/agent-framework/overview/
- Microsoft Agent Framework workflows — https://learn.microsoft.com/en-us/agent-framework/workflows/
- Microsoft Agent Framework repository — https://github.com/microsoft/agent-framework
- pgvector repository — https://github.com/pgvector/pgvector
- LiteLLM documentation — https://docs.litellm.ai/
- LiteLLM repository — https://github.com/BerriAI/litellm
- SearXNG Search API — https://docs.searxng.org/dev/search_api.html
- Docling documentation — https://docling-project.github.io/docling/
- OASIS repository — https://github.com/camel-ai/oasis
- OpenTelemetry Python — https://opentelemetry.io/docs/languages/python/
- Valkey source (BSD-3-Clause) — https://github.com/valkey-io/valkey
- OWASP LLM Top 10 (2025) — https://genai.owasp.org/initiatives/top-10-for-llm-and-genai/
- NIST AI RMF Generative AI Profile — https://www.nist.gov/publications/artificial-intelligence-risk-management-framework-generative-artificial-intelligence
- Ray Core documentation — https://docs.ray.io/en/latest/ray-core/key-concepts.html
- Qdrant hybrid search documentation — https://qdrant.tech/documentation/search/hybrid-queries/
- Neo4j GraphRAG for Python — https://neo4j.com/docs/neo4j-graphrag-python/current/
- FastAPI documentation — https://fastapi.tiangolo.com/async/
