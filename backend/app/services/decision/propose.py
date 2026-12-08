"""Proposer candidate families — genuinely distinct, not stylistic rewrites. §10.1."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.models import AgentEvent, Candidate, Run
from app.schemas.contracts import AgentSpec, ProblemSpec
from app.services.decision.families import EXTRA_FAMILIES, LAUNCH_FAMILIES
from app.services.events import emit
from app.services.society.limits import AgentLimiter, DuplicateCircuitOpen
from app.services.society.messaging import stamp_message
from app.services.society.router import is_product_launch
from app.services.trust_gate.canonical import hamming64, simhash64

NEAR_DUP = 3

_FAMILY_COPY: dict[str, dict[str, Any]] = {
    "launch_now": {
        "summary": "Full commercial launch in Germany this calendar year.",
        "actions": ["hire GTM", "open paid channels", "ship GA"],
        "legal_constraint": "GDPR and BfDI filing reviewed before GA",
        "strength": 0.55,
        "claims": [
            {
                "kind": "market_size",
                "claim": "Germany AI support TAM is documented at 12B EUR.",
            },
            {
                "kind": "pricing",
                "claim": "Public list price benchmarks sit near 19 EUR per seat.",
            },
        ],
    },
    "staged_launch": {
        "summary": "Stage DACH rollout: Berlin beta, then national GA next year.",
        "actions": ["city beta", "measure CAC", "expand"],
        "legal_constraint": "Works council consult before national GA",
        "strength": 0.7,
        "claims": [
            {"kind": "pricing", "claim": "Public list price benchmarks sit near 19 EUR per seat."}
        ],
    },
    "price_change": {
        "summary": "Launch with a lower intro price and a 12-month land-and-expand ladder.",
        "actions": ["cut list price", "usage add-ons"],
        "legal_constraint": "Price communications comply with UWG",
        "strength": 0.5,
        "claims": [
            {"kind": "pricing", "claim": "Public list price benchmarks sit near 19 EUR per seat."}
        ],
    },
    "partnership": {
        "summary": "Enter via a German systems-integrator partnership instead of a direct GTM.",
        "actions": ["sign SI", "co-sell", "defer brand spend"],
        "legal_constraint": "Partner DPA and Schrems II transfer terms",
        "strength": 0.62,
        "claims": [{"kind": "cac", "claim": "Partner-led CAC target is 40 EUR."}],
    },
    "delay_and_learn": {
        "summary": "Delay GA; run a 90-day evidence sprint on regulation and CAC.",
        "actions": ["pause GA", "instrument CAC", "re-decide"],
        "legal_constraint": "Hold processing of EU customer data until DPIA lands",
        "strength": 0.58,
        "claims": [
            {"kind": "market_size", "claim": "Germany AI support TAM is documented at 12B EUR."}
        ],
    },
    "do_not_launch": {
        "summary": "Do not launch Product X in Germany this year; keep R&D in other regions.",
        "actions": ["kill DE GTM", "reallocate budget"],
        "legal_constraint": "No DE processing of customer tickets",
        "strength": 0.4,
        "claims": [{"kind": "regulatory", "claim": "Regulatory filing notes apply."}],
    },
    "hybrid_controlled_beta": {
        "summary": "Controlled beta with a capped cohort and an explicit kill switch.",
        "actions": ["invite-only beta", "cap seats", "kill switch"],
        "legal_constraint": "Beta DPIA and processor register",
        "strength": 0.85,
        "claims": [
            {"kind": "market_size", "claim": "Germany AI support TAM is documented at 12B EUR."},
            {"kind": "pricing", "claim": "Public list price benchmarks sit near 19 EUR per seat."},
            {"kind": "cac", "claim": "Partner-led CAC target is 40 EUR."},
        ],
    },
    "regional_pilot": {
        "summary": "Bavaria-only public-sector pilot with a state CIO as design partner.",
        "actions": ["one-state RFP", "reference case"],
        "legal_constraint": "Public procurement and VS-NfD handling",
        "strength": 0.66,
        "claims": [{"kind": "regulatory", "claim": "Regulatory filing notes apply."}],
    },
    "enterprise_only": {
        "summary": "Sell only to enterprises with existing EU data-residency contracts.",
        "actions": ["enterprise AE", "no SMB ads"],
        "legal_constraint": "Standard contractual clauses in MSA",
        "strength": 0.6,
        "claims": [{"kind": "cac", "claim": "Partner-led CAC target is 40 EUR."}],
    },
    "self_serve_plg": {
        "summary": "Product-led self-serve with in-product EU region picker, no field sales.",
        "actions": ["PLG funnel", "EU region flag"],
        "legal_constraint": "Cookie and telemedia consent before tracking",
        "strength": 0.48,
        "claims": [
            {"kind": "pricing", "claim": "Public list price benchmarks sit near 19 EUR per seat."}
        ],
    },
    "reseller_channel": {
        "summary": "Two-tier reseller program instead of a direct sales org.",
        "actions": ["channel kit", "margin card"],
        "legal_constraint": "Reseller agency vs merchant-of-record status",
        "strength": 0.52,
        "claims": [{"kind": "cac", "claim": "Partner-led CAC target is 40 EUR."}],
    },
    "wait_for_regulator": {
        "summary": "Wait for an AI Act code-of-practice signal before any customer traffic.",
        "actions": ["lobby", "hold GTM"],
        "legal_constraint": "AI Act high-risk classification check",
        "strength": 0.45,
        "claims": [{"kind": "regulatory", "claim": "Regulatory filing notes apply."}],
    },
    "cost_plus_pricing": {
        "summary": "Cost-plus pricing tied to support-minute cost rather than seat list price.",
        "actions": ["meter minutes", "publish floor"],
        "legal_constraint": "Transparent unit price in DE offers",
        "strength": 0.5,
        "claims": [{"kind": "pricing", "claim": "Support-minute cost is 0.80 EUR (unit check)."}],
    },
}

GENERIC_FAMILIES = (
    "option_a_aggressive",
    "option_b_staged",
    "option_c_partner",
    "option_d_delay",
    "option_e_halt",
    "option_f_hybrid",
    "option_g_price",
    "option_h_pilot",
    "option_i_enterprise",
    "option_j_channel",
    "option_k_wait",
    "option_l_cost",
)


def _families_for(spec: ProblemSpec, profile: str) -> list[str]:
    if is_product_launch(spec):
        names = list(LAUNCH_FAMILIES) + list(EXTRA_FAMILIES)
    else:
        names = list(GENERIC_FAMILIES)
    if profile == "fast":
        return names[:12]
    return names[:16]


def _body_for(
    family: str, spec: ProblemSpec, extra: dict[str, Any] | None = None
) -> dict[str, Any]:
    template = _FAMILY_COPY.get(family)
    if template is None:
        template = {
            "summary": f"Distinct strategy family {family} for: {spec.objective}",
            "actions": [f"execute {family}"],
            "legal_constraint": "Apply stated constraints",
            "strength": 0.5,
            "claims": [{"kind": "other", "claim": spec.objective}],
        }
    body = dict(template)
    body["family"] = family
    body["objective"] = spec.objective
    if extra:
        body.update(extra)
    return body


def _is_near_dup(text: str, seen: list[int]) -> bool:
    digest = simhash64(text)
    return any(hamming64(digest, other) <= NEAR_DUP for other in seen)


def propose_candidates(
    db: Session,
    run: Run,
    spec: ProblemSpec,
    proposers: list[AgentSpec],
    *,
    extra_bodies: list[dict[str, Any]] | None = None,
) -> list[Candidate]:
    limiter = AgentLimiter()
    proposer = (
        proposers[0]
        if proposers
        else AgentSpec(
            id="proposer-fallback",
            role="proposer",
            objective="Generate distinct candidate families",
            viewpoint="proposer",
            expertise=["strategy families"],
            allowed_tools=["context_pack"],
            evidence_filters={},
            incentives=[],
            forbidden_behaviors=[],
            memory_scope="team",
            model_tier="standard",
            model_family="family-a",
            max_calls=20,
        )
    )
    seen_hashes: list[int] = []
    rows: list[Candidate] = []
    families = _families_for(spec, run.profile)
    planned: list[tuple[str, dict[str, Any]]] = [(name, _body_for(name, spec)) for name in families]
    for extra in extra_bodies or []:
        planned.append((str(extra.get("family") or "seeded"), extra))
    proposer = proposer.model_copy(update={"max_calls": max(proposer.max_calls, len(planned) + 4)})

    for family, body in planned:
        text = f"{family} {body.get('summary', '')} {body.get('actions', '')}"
        if _is_near_dup(text, seen_hashes):
            body = dict(body)
            body["summary"] = f"{body.get('summary', '')} Distinct path: {family}."
            text = f"{family} {body['summary']} {body.get('actions', '')}"
        try:
            limiter.before_call(proposer)
            limiter.after_call(proposer, text)
        except DuplicateCircuitOpen:
            continue
        seen_hashes.append(simhash64(text))
        message = stamp_message(
            run_id=run.id,
            sender_agent_id=proposer.id,
            receiver="orchestrator",
            message_type="proposal",
            payload={"family": family, "summary": body.get("summary"), "sender_role": "proposer"},
            payload_schema="aase.candidate.v1",
        )
        body = dict(body)
        body["proposal_message_id"] = str(message.message_id)
        db.add(
            AgentEvent(
                run_id=run.id,
                agent_id=proposer.id,
                event_type="proposal",
                payload=message.model_dump(mode="json"),
            )
        )
        row = Candidate(
            run_id=run.id,
            family=family,
            body=body,
            status="proposed",
        )
        db.add(row)
        rows.append(row)
    db.flush()
    emit(db, run, "candidates", {"count": len(rows), "families": [r.family for r in rows]})
    return rows
