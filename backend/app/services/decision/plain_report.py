"""Turn a structured pack into short, product-specific copy. Live LLM optional."""

from __future__ import annotations

import json
import re
from typing import Any

import httpx
from sqlalchemy.orm import Session

from app import config as configmod
from app.models import AgentEvent, EvidenceSource, Run
from app.schemas.contracts import DecisionPack, ProblemSpec, RiskItem
from app.services.gateway import ModelGateway
from app.services.society.prompts import REPORT_SYSTEM

FAMILY_PLAIN: dict[str, str] = {
    "launch_now": "Full launch now — sell widely this year.",
    "staged_launch": "Launch in stages — start small, then expand.",
    "price_change": "Launch with a different price plan, not the first price you had in mind.",
    "partnership": "Enter with a partner instead of selling everything yourself.",
    "delay_and_learn": "Wait, gather proof, then decide.",
    "do_not_launch": "Do not launch this product in this market this year.",
    "hybrid_controlled_beta": (
        "Small controlled test (limited users, easy to stop) — not a full launch."
    ),
    "regional_pilot": "Try one region or city first.",
    "enterprise_only": "Sell only to larger companies at first.",
    "self_serve_plg": "Let customers sign up themselves, with light sales.",
    "reseller_channel": "Sell through resellers, not only your own team.",
    "wait_for_regulator": "Wait until the regulatory path is clearer.",
    "cost_plus_pricing": "Price from your costs plus a margin.",
}

_STUB_MARKERS = (
    "Germany AI support TAM",
    "19 EUR per seat",
    "Partner-led CAC",
    "Regulatory filing notes apply",
)


def strip_stub_unknowns(unknowns: list[str], *, has_trusted_evidence: bool) -> list[str]:
    if has_trusted_evidence:
        return unknowns
    cleaned = [row for row in unknowns if not any(marker in row for marker in _STUB_MARKERS)]
    if not cleaned:
        return [
            "Live web search was not used, so this is not a market study of your product.",
            "No trusted sources were attached to this run.",
        ]
    return cleaned


def _content(body: dict[str, Any]) -> str:
    choices = body.get("choices") or []
    if not choices:
        return ""
    message = (choices[0] or {}).get("message") or {}
    return str(message.get("content") or "")


def _parse_object(raw: str) -> dict[str, Any]:
    text = raw.strip()
    fence = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence:
        text = fence.group(1).strip()
    return json.loads(text)


def enrich_pack_plain(
    db: Session,
    run: Run,
    spec: ProblemSpec,
    pack: DecisionPack,
) -> DecisionPack:
    sources = (
        db.query(EvidenceSource)
        .filter(EvidenceSource.run_id == run.id)
        .limit(8)
        .all()
    )
    trusted = sum(1 for row in sources if row.trust_status == "trusted")
    notes: list[str] = []
    for row in sources:
        blob = (row.content or "")[:280].replace("\n", " ")
        notes.append(f"{row.trust_status} | {row.title or row.uri}: {blob}")
    evidence_block = "\n".join(notes) if notes else "(none)"
    talk = (
        db.query(AgentEvent)
        .filter(AgentEvent.run_id == run.id, AgentEvent.event_type == "conversation")
        .order_by(AgentEvent.created_at.asc())
        .all()
    )
    convo_lines = []
    consensus_text = ""
    for row in talk:
        payload = row.payload or {}
        text = str(payload.get("text") or "")[:400]
        convo_lines.append(f"{payload.get('speaker_role') or row.agent_id}: {text}")
        if payload.get("kind") == "consensus":
            consensus_text = str(payload.get("text") or "").strip()
    conversation_block = (
        "\n".join(convo_lines[-48:]) if convo_lines else "(no agent discussion recorded)"
    )
    pack.unknowns = strip_stub_unknowns(pack.unknowns, has_trusted_evidence=trusted > 0)
    family = pack.recommendation
    plain = FAMILY_PLAIN.get(family, family)
    if not pack.rationale or not str(pack.rationale[0]).startswith("In plain words:"):
        pack.rationale = [f"In plain words: {plain}", *pack.rationale]
    if consensus_text and not any(consensus_text[:80] in row for row in pack.rationale):
        pack.rationale = [
            f"From the full-team meeting: {consensus_text}",
            *pack.rationale,
        ]

    if not configmod.settings.aase_live_llm:
        return pack

    prompt = (
        "You write a launch recommendation memo for a human founder. "
        "Do not invent market sizes, prices, or 'chance of success'. "
        "If sources were not gathered, say that clearly. "
        "Return JSON only with keys: rationale (3-5 short sentences about THIS product), "
        "assumptions (2-4 strings), "
        "risks (1-3 objects with title, severity in low|medium|high, mitigation), "
        "unknowns (2-4 strings), "
        "plan (exactly 4 short strings: when to change your mind; 30 days; 60 days; 90 days). "
        "Ground the memo in the agent discussion when it exists.\n"
        f"Founder question: {run.query}\n"
        f"Objective: {spec.objective}\n"
        f"Geography: {spec.geography}\n"
        f"Constraints: {spec.constraints}\n"
        f"Engine family pick: {family} meaning: {plain}\n"
        f"Second best: {pack.second_best}\n"
        f"Trusted source count: {trusted}\n"
        f"Evidence notes:\n{evidence_block}\n"
        f"Agent discussion:\n{conversation_block}\n"
    )
    try:
        gateway = ModelGateway(db)
        body = gateway.complete(
            tier="standard",
            messages=[
                {
                    "role": "system",
                    "content": REPORT_SYSTEM,
                },
                {"role": "user", "content": prompt},
            ],
            run_id=run.id,
            max_tokens=900,
            temperature=0.2,
        )
        parsed = _parse_object(_content(body))
    except (json.JSONDecodeError, TypeError, ValueError, OSError, RuntimeError, httpx.HTTPError):
        return pack

    rationale = [str(row).strip() for row in (parsed.get("rationale") or []) if str(row).strip()]
    if rationale:
        pack.rationale = rationale[:6]
    raw_assumps = parsed.get("assumptions") or []
    assumptions = [str(row).strip() for row in raw_assumps if str(row).strip()]
    if assumptions:
        pack.assumptions = assumptions[:6]
    unknowns = [str(row).strip() for row in (parsed.get("unknowns") or []) if str(row).strip()]
    if unknowns:
        pack.unknowns = unknowns[:8]
    plan = [str(row).strip() for row in (parsed.get("plan") or []) if str(row).strip()]
    if plan:
        pack.decision_flip_conditions = plan[:6]
    risks_in = parsed.get("risks") or []
    risks: list[RiskItem] = []
    for row in risks_in[:4]:
        if not isinstance(row, dict):
            continue
        title = str(row.get("title") or "").strip()
        if not title:
            continue
        severity = str(row.get("severity") or "medium").lower()
        if severity not in {"low", "medium", "high", "critical"}:
            severity = "medium"
        risks.append(
            RiskItem(
                title=title,
                severity=severity,  # type: ignore[arg-type]
                mitigation=str(row.get("mitigation") or "") or None,
            )
        )
    if risks:
        pack.risks = risks
    return pack
