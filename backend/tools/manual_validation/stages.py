"""Fourteen-stage operator checklists — context.md §2 / master doc §4.1."""

from __future__ import annotations

STAGES: list[dict[str, str]] = [
    {
        "name": "Input",
        "prompt": (
            "Record the raw user question, company, product, constraints, files/URLs, "
            "and requested depth. Do not rewrite the user's intent yet."
        ),
    },
    {
        "name": "Normalize",
        "prompt": (
            "Convert the request into a ProblemSpec (objective, mode, domain, geography, "
            "constraints). Reject empty objectives. Record every assumption you invent."
        ),
    },
    {
        "name": "Route",
        "prompt": (
            "Choose Predict / Solve / Strategy / Risk / Research / Combined and a "
            "Fast/Standard/Deep profile. Never silently convert a prediction into a recommendation."
        ),
    },
    {
        "name": "Research",
        "prompt": (
            "Collect public sources only. Respect robots.txt and ToS. Note URLs, dates, "
            "and why each source matters. Do not paste private/authenticated content."
        ),
    },
    {
        "name": "Trust Gate",
        "prompt": (
            "Scan for duplicates, prompt-injection, and secrets. Assign trusted / quarantined / "
            "rejected. Agents must not see untrusted raw content."
        ),
    },
    {
        "name": "Evidence Plane",
        "prompt": ("Index only trusted chunks. Build role-specific context packs. Label unknowns."),
    },
    {
        "name": "Society Formation",
        "prompt": (
            "List the specialist roster you will use (Orchestrator, Market, Competitor, "
            "Marketing, Sales, Final Decision, plus others if needed) and each role's job."
        ),
    },
    {
        "name": "Parallel Exploration",
        "prompt": (
            "Generate genuinely different candidate families: launch now, staged, price change, "
            "partnership, delay-and-learn, do not launch, controlled beta."
        ),
    },
    {
        "name": "Critic Gate",
        "prompt": (
            "Attack every candidate. Each critic pass must record a concrete defect OR "
            "'no defect found under tests X/Y/Z'. Silent approval is forbidden."
        ),
    },
    {
        "name": "Tournament",
        "prompt": (
            "Blind pairwise comparison. Hide author identity. "
            "Reduce to top 3–5. Note disagreements."
        ),
    },
    {
        "name": "Verification",
        "prompt": (
            "Turn decision-critical claims into ClaimChecks. Deterministic checks first "
            "(arithmetic, lookup). Mark unsupported claims Unknown — never invent a success %."
        ),
    },
    {
        "name": "Replay",
        "prompt": (
            "Apply the top options to Base / Optimistic / Adverse branches with explicit shocks "
            "(demand −15%, cost +20%, competitor enters early). Promote second-best if fragile."
        ),
    },
    {
        "name": "Synthesis (DecisionPack)",
        "prompt": (
            "Write the Launch Report: recommendation, second-best, ICS four-part breakdown "
            "(not a probability), 30/60/90-day plan, risks, evidence, flip conditions."
        ),
    },
    {
        "name": "Follow-up",
        "prompt": (
            "What outcome should we record later so calibration can improve? "
            "Who owns the human decision?"
        ),
    },
]
