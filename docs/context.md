# context.md — AASE Product Context

> Companion to `AASE_Consolidated_Project_Documentation.md`. This file is the quick-reference brief every sprint agent must read before writing code.

## 1. What we're building
**Adaptive Agent Society Engine (AASE)** — a general-purpose decision/simulation engine that turns a hard question into a temporary society of specialized AI agents, has them research, propose, attack, verify and replay candidate answers, and returns a traceable, evidence-linked `DecisionPack`.

**Flagship use case (build this first):** Product-Launch Strategy Module — user enters a company + product + business question, the engine runs a virtual business-strategy team, and returns a go/no-go **Launch Report** with a 30/60/90-day action plan.

## 2. Core product loop (never break this order)
```
Input → Normalize → Route → Research → Trust Gate → Evidence Plane →
Society Formation → Parallel Exploration → Critic Gate → Tournament →
Verification → Replay → Synthesis (DecisionPack) → Follow-up
```

## 3. Non-negotiable product rules
1. **Never show a raw success probability.** Confidence is always the "Internal Consistency Score" (ICS) with its 4-part breakdown (evidence coverage, judge agreement, branch stability, verification pass rate) — never "72% chance of success."
2. **Evidence is untrusted until it passes the trust gate** (dedupe, prompt-injection scan, secret scan, trust_status assignment). Agents never see raw untrusted web/file content.
3. **No autonomous real-world action execution.** The system recommends; a human approves. Any future action connector needs explicit confirmation.
4. **Consensus is never the only acceptance rule.** Critics must find concrete defects or record "no defect found under tests X/Y/Z." Judges score blind or anonymized candidates.
5. **Deterministic checks before LLM judgment** wherever possible (schema validation, arithmetic, SQL/lookup, HTTP checks) — LLM verification is last resort for ambiguous claims.
6. **Every run must be reconstructible** from: ProblemSpec + evidence snapshot + model/prompt versions + code release + policy versions + random seed.
7. **Respect robots.txt, ToS, rate limits, and privacy law** for all research; never collect private/authenticated data.
8. **Lean MVP first.** Don't add Ray, Neo4j, Kubernetes, OASIS, or Qdrant/Pinecone/Weaviate/Chroma until a measured bottleneck justifies it (see `tech-stack.md`).
9. **Failures degrade explicitly**, never silently corrupt a result (see fallback table in the master doc §23).
10. **Retention & deletion are first-class**: unsaved projects auto-delete after a configurable period; users/admins can delete immediately.

## 4. MVP scope boundary
**In scope for MVP:** Predict + Solve + Combined modes; web + uploaded-file research through the trust pipeline; PostgreSQL + pgvector retrieval; dynamic agent factory (research/proposer/critic/verifier/judge/synthesizer roles) including the Orchestrator, Market Research, Competitor, Marketing, Sales, Final Decision launch-specialist subset first, then Customer/Financial/Trend/Risk; 30–50 active agents (Standard profile); 3 scenario branches; 10–20 candidates reduced to top 3; ≥3 judges from ≥2 model families; 1 counterfactual replay loop; typed DecisionPack/Launch Report output; observability, budgets, cancellation, deletion built in from Phase 1.

**Explicitly NOT in MVP:** 500+ agents, million-agent OASIS simulation, Kubernetes, Ray, Neo4j, external vector DBs, mobile app, custom-trained model, autonomous execution.

## 5. Key typed contracts every sprint should respect
- `ProblemSpec` — normalized user request (see master doc §5.2)
- `AgentSpec` — agent instantiation contract (see master doc §8.3)
- `ClaimCheck` — claim ledger entry (see master doc §11)
- `DecisionPack` — final typed output (see master doc §15, rendered per §30 for launch reports)
- `AgentMessage` — inter-agent envelope, orchestrator-attributed sender identity only (see master doc §15)
- `OutcomeReport` — post-run outcome feedback for future calibration (see master doc §15)

## 6. Run state machine (must be implemented exactly)
```
CREATED → NORMALIZED → RESEARCHING → FORMING_SOCIETY → EXPLORING →
VERIFYING → REPLAYING → SYNTHESIZING
```
Branch/failure states: `CREATED → CANCEL_REQUESTED → CANCELLED`, `NORMALIZED → CANCELLED`, `EXPLORING → FAILED`, `REPLAYING → DEGRADED_COMPLETE`. `state_version` increments atomically; retries are idempotent; one active lease per run.

## 7. Definition of Done reference
Full 14-point Definition of Done lives in master doc §28 — every phase's final sprint should be checked against the relevant subset (evidence trust, agent disagreement visible in trace, verified claims, replay survives, reconstructible run, explicit degradation, retention/deletion, kill switch).

## 8. Documents every sprint prompt must reference
- `context.md` (this file) — product rules and scope boundary
- `uiux.md` — screens, components, and design system
- `tech-stack.md` — approved technologies and what's deferred
- `sprints.md` — the sprint plan and per-sprint prompt
- `AASE_Consolidated_Project_Documentation.md` — full authoritative spec (schemas, endpoints, pipeline detail)
