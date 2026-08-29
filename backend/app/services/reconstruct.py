"""Assemble a reconstructible record for a run. Context.md rule 6 / master doc §21."""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app import __version__
from app.config import settings
from app.models import EvidenceSource, ModelCall, Run
from app.policy import (
    ICS_POLICY_VERSION,
    PROMPT_POLICY_VERSION,
    ROUTER_POLICY_VERSION,
    TRUST_POLICY_VERSION,
)
from app.schemas.contracts import ProblemSpec

REQUIRED_KEYS = (
    "problem_spec",
    "evidence_snapshot",
    "model_prompt_versions",
    "code_release",
    "policy_versions",
    "random_seed",
)


def reconstruct_run(db: Session, run: Run) -> dict[str, Any]:
    spec: dict[str, Any]
    if run.problem_spec is not None:
        spec = dict(run.problem_spec.payload)
        ProblemSpec.model_validate(spec)
    else:
        spec = {"objective": run.query, "mode": run.mode, "domain": "product_launch"}

    sources = db.query(EvidenceSource).filter(EvidenceSource.run_id == run.id).all()
    calls = db.query(ModelCall).filter(ModelCall.run_id == run.id).all()
    record = {
        "run_id": run.id,
        "state": run.state,
        "problem_spec": spec,
        "evidence_snapshot": {
            "snapshot_version": run.snapshot_version,
            "sources": [
                {
                    "id": row.id,
                    "uri": row.uri,
                    "trust_status": row.trust_status,
                    "source_class": row.source_class,
                    "fingerprint_sha256": row.fingerprint_sha256,
                }
                for row in sources
            ],
        },
        "model_prompt_versions": {
            "aliases": {
                "micro": settings.aase_model_micro,
                "standard": settings.aase_model_standard,
                "expert": settings.aase_model_expert,
                "judge_family_b": settings.aase_model_judge_b,
            },
            "prompt_policy": PROMPT_POLICY_VERSION,
            "calls": [
                {
                    "tier": row.tier,
                    "model_alias": row.model_alias,
                    "prompt_tokens": row.prompt_tokens,
                    "completion_tokens": row.completion_tokens,
                    "fallback_from": row.fallback_from,
                }
                for row in calls
            ],
        },
        "code_release": __version__,
        "policy_versions": {
            "prompt": PROMPT_POLICY_VERSION,
            "trust": TRUST_POLICY_VERSION,
            "router": ROUTER_POLICY_VERSION,
            "ics": ICS_POLICY_VERSION,
            "injection_classifier": settings.aase_injection_classifier,
            "retention_days": settings.aase_retention_days,
        },
        "random_seed": run.random_seed,
    }
    missing = [key for key in REQUIRED_KEYS if key not in record or record[key] in (None, "")]
    if missing:
        raise ValueError(f"incomplete reconstruction: {missing}")
    return record
