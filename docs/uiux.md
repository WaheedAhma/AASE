# uiux.md — AASE Design Requirements

> Companion to `AASE_Consolidated_Project_Documentation.md` §17. This file is the design reference every frontend sprint agent must read before building UI.

## 1. Product framing
The user sees a **decision workspace**, not a wall of raw agent chat logs. Every screen should feel like a professional analyst tool (think: Notion x Linear x a BI dashboard), not a chatbot transcript.

## 2. Required screens

| Screen | Purpose | Key elements |
|---|---|---|
| Project workspace | Home for a company/project | List of sources, previous runs, saved assumptions, outcome follow-ups |
| New run | Start a run | Problem/question textarea, objective field, constraints, mode selector (Predict/Solve/Strategy/Risk/Research/Combined), depth/profile selector (Fast/Standard/Deep), budget controls; for launch runs — company profile, product info, business question fields |
| System plan (pre-flight) | Confirm before spend | Auto-selected mode, evidence plan, agent roster preview (incl. launch-specialist roster when relevant), estimated cost/time, Start/Cancel |
| Live run | Real-time progress | Current pipeline stage (of the 14-stage loop), active agent count, evidence count, branch progress, running spend, Cancel button, optional mid-run steer input |
| Society view | Transparency into the agent roster | Role network graph (React Flow) showing which specialists are active/debating, role → responsibility labels |
| Scenario view | Simulation results | Base / Optimistic / Adverse branch cards with outcome metrics side by side |
| Candidate arena | Show the competition, not just the winner | Candidate list, critic findings per candidate, pairwise win/loss record, verification status badges |
| Evidence view | Trust and traceability | Claims mapped to trusted sources; clearly separated "Unknown / Contradicted" section |
| Decision pack / Launch report | Final deliverable | Executive summary, market/competitor/customer/product/pricing analysis, sales & marketing strategy, risk analysis, **Internal Consistency Score breakdown (never a bare %)**, agent opinions/conflicts, recommended strategy + 30/60/90-day action plan, sources & evidence, run metadata |

## 3. Component stack (must match `tech-stack.md`)
- **Framework:** Next.js + TypeScript + Tailwind CSS
- **Agent/role network graphs:** React Flow
- **Charts (scores, branch outcomes, disagreement, cost):** Recharts
- **Streaming updates:** Server-Sent Events (SSE) by default; WebSocket only where the UI needs to send bidirectional control (e.g. mid-run steering, cancel)
- Streamlit is allowed **only** for an internal rapid prototype, never for the shipped product UI.

## 4. Design principles
1. **Confidence is never a bare probability.** Anywhere ICS appears, show the 4-component breakdown (evidence coverage, judge agreement, branch stability, verification pass rate) with a one-line explainer: "This measures agreement/coverage inside this run, not a real-world probability." Never render copy like "72% chance of success."
2. **Disagreement is a feature, not noise.** The Candidate Arena and Society view should make visible that agents disagree (e.g. Marketing recommends launch now, Risk recommends a beta) — this builds user trust that the system isn't just agreeing with itself.
3. **Evidence traceability everywhere.** Every factual claim shown to the user (market size, competitor pricing, CAC, etc.) must be clickable/hoverable to its supporting evidence source, or explicitly labeled "Unknown."
4. **Progressive disclosure.** Default view = the Decision Pack / Launch Report. Society/Scenario/Candidate/Evidence views are one click deeper for users who want to inspect the reasoning trace — not forced on every user by default.
5. **Non-technical first.** A non-technical business user must be able to submit a plain-language product-launch question without understanding "agents," "critics," or "tournaments." Use plain labels (e.g. "Our strategy team" instead of "agent society") in the primary flow; technical labels are fine in the deeper trace views.
6. **Cost/latency transparency.** Live run screen always shows running spend and a Cancel button — never let a run be a silent black box.
7. **Human-in-the-loop is visible.** The Decision Pack is framed as a recommendation for human approval, not an automated action — no "Execute" button that performs a real-world action in MVP.

## 5. Visual/UX tone
- Clean, data-dense but uncluttered — favor cards and tables over walls of prose.
- Use color sparingly and consistently: one accent for "supported/trusted," one warning color for "unknown/contradicted/quarantined," one for risk severity.
- Every long-running screen (Live run, Scenario view) needs a clear stage indicator so users always know where they are in the 14-stage pipeline.
- Mobile responsiveness is a nice-to-have for MVP, not a hard requirement — prioritize desktop/tablet since this is an analyst tool.

## 6. Accessibility baseline
- All interactive elements keyboard-navigable.
- Color is never the only signal (trust/risk states also use icons/labels).
- Sufficient contrast ratios (WCAG AA) for all text and status badges.

## 7. Frontend design skill
When building any component or screen, consult the `frontend-design` skill (if available in the coding environment) for design-token and styling constraints before writing UI code.
