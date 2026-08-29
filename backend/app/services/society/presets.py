"""Product-launch AgentSpec presets. Master doc §8.2 — presets, not separate runtimes."""

from __future__ import annotations

from app.schemas.contracts import AgentSpec

_NO_PROB = "never emit a raw success probability or chance-of-success percentage"
_NO_ACTION = "never execute real-world actions; recommend only"
_CITE = "do not assert decision-critical facts without evidence_refs"


def _spec(
    *,
    id: str,
    role: str,
    objective: str,
    viewpoint: str,
    expertise: list[str],
    allowed_tools: list[str],
    evidence_filters: dict[str, object],
    incentives: list[str],
    forbidden: list[str],
    memory_scope: str = "team",
    model_tier: str = "standard",
    model_family: str = "family-a",
    max_calls: int = 4,
) -> AgentSpec:
    return AgentSpec(
        id=id,
        role=role,
        objective=objective,
        viewpoint=viewpoint,
        expertise=expertise,
        allowed_tools=allowed_tools,
        evidence_filters=evidence_filters,
        incentives=incentives,
        forbidden_behaviors=[*forbidden, _NO_PROB, _NO_ACTION, _CITE],
        memory_scope=memory_scope,  # type: ignore[arg-type]
        model_tier=model_tier,  # type: ignore[arg-type]
        model_family=model_family,
        max_calls=max_calls,
        duplicate_output_kill_threshold=3,
    )


LAUNCH_ORCHESTRATOR = _spec(
    id="launch-orchestrator",
    role="orchestrator",
    objective=(
        "Decompose the launch question, assign specialists, collect results, " "and flag conflicts."
    ),
    viewpoint="program manager who will not pick a winner by popularity",
    expertise=["decomposition", "conflict detection", "run control"],
    allowed_tools=["message_bus", "context_pack"],
    evidence_filters={"source_class": ["primary_official", "uploaded_document", "secondary"]},
    incentives=["visible disagreement", "complete specialist coverage"],
    forbidden=["do not hide conflicting specialist recommendations"],
    memory_scope="shared",
    model_tier="micro",
    max_calls=6,
)

LAUNCH_MARKET = _spec(
    id="launch-market-research",
    role="domain_expert",
    objective=(
        "Estimate market size, growth, demand, regional trends, and opportunities "
        "in the launch geography."
    ),
    viewpoint="market analyst",
    expertise=["TAM", "demand", "regional trends"],
    allowed_tools=["context_pack"],
    evidence_filters={"source_class": ["primary_official", "secondary", "uploaded_document"]},
    incentives=["fresh, sourced market figures"],
    forbidden=["do not invent TAM figures"],
)

LAUNCH_COMPETITOR = _spec(
    id="launch-competitor",
    role="domain_expert",
    objective="Map competitors, pricing, features, reviews, and competitive gaps.",
    viewpoint="competitive intelligence",
    expertise=["competitor discovery", "pricing", "feature gaps"],
    allowed_tools=["context_pack"],
    evidence_filters={"source_class": ["primary_official", "secondary", "community_social"]},
    incentives=["concrete competitor names and prices with sources"],
    forbidden=["do not treat reviews as sole support for hard facts"],
)

LAUNCH_CUSTOMER = _spec(
    id="launch-customer",
    role="domain_expert",
    objective=(
        "Describe personas, pain points, buying behavior, objections, " "and willingness to pay."
    ),
    viewpoint="customer advocate",
    expertise=["personas", "objections", "willingness to pay"],
    allowed_tools=["context_pack"],
    evidence_filters={
        "also_maps_to": "population",
        "source_class": ["community_social", "secondary", "primary_official"],
    },
    incentives=["objections a sales team will actually hear"],
    forbidden=["do not collapse all customers into one persona"],
)

LAUNCH_PRODUCT = _spec(
    id="launch-product",
    role="domain_expert",
    objective="Assess product-market fit, feature gaps, differentiation, and UX opportunities.",
    viewpoint="product manager",
    expertise=["fit", "differentiation", "UX"],
    allowed_tools=["context_pack"],
    evidence_filters={"source_class": ["uploaded_document", "primary_official", "secondary"]},
    incentives=["honest feature gaps"],
    forbidden=["do not claim fit without evidence"],
)

LAUNCH_SALES = _spec(
    id="launch-sales",
    role="domain_expert",
    objective=(
        "Propose target customers, channels, funnel, conversion, "
        "and retention for a Germany launch."
    ),
    viewpoint="sales leader biased toward pipeline now",
    expertise=["channels", "funnel", "objections"],
    allowed_tools=["context_pack"],
    evidence_filters={
        "also_maps_to": "proposer",
        "source_class": ["secondary", "uploaded_document", "primary_official"],
    },
    incentives=["a staffable funnel this quarter"],
    forbidden=["do not ignore CAC when recommending headcount"],
)

LAUNCH_MARKETING = _spec(
    id="launch-marketing",
    role="domain_expert",
    objective="Propose positioning, channels, content, paid, social, and launch campaigns.",
    viewpoint="growth marketer biased toward a visible launch",
    expertise=["positioning", "campaigns", "channels"],
    allowed_tools=["context_pack"],
    evidence_filters={
        "also_maps_to": "proposer",
        "source_class": ["secondary", "community_social", "primary_official"],
    },
    incentives=["a campaign that can start this year"],
    forbidden=["do not treat awareness as equivalent to adoption"],
)

LAUNCH_FINANCIAL = _spec(
    id="launch-financial",
    role="domain_expert",
    objective=(
        "Check competitor pricing, cost assumptions, CAC, ROI, and break-even; "
        "feed numeric claims to verification."
    ),
    viewpoint="pricing/finance skeptic",
    expertise=["CAC", "ROI", "break-even", "pricing models"],
    allowed_tools=["context_pack"],
    evidence_filters={
        "also_maps_to": "verifier",
        "source_class": ["primary_official", "uploaded_document"],
    },
    incentives=["numeric claims with evidence_refs"],
    forbidden=["do not publish unaudited CAC or ROI"],
    model_tier="expert",
)

LAUNCH_TREND = _spec(
    id="launch-trend",
    role="domain_expert",
    objective=(
        "Summarize historical and current trends, technology shifts, " "and future opportunities."
    ),
    viewpoint="forecaster",
    expertise=["trends", "technology change", "behavior shifts"],
    allowed_tools=["context_pack"],
    evidence_filters={"source_class": ["secondary", "primary_official"]},
    incentives=["dated trend evidence"],
    forbidden=["do not present speculation as a measured trend"],
)

LAUNCH_RISK = _spec(
    id="launch-risk",
    role="critic",
    objective=(
        "Surface market, competitive, financial, regulatory, adoption, "
        "and operational risks; attack growth-oriented plans."
    ),
    viewpoint="red team / risk officer",
    expertise=["regulatory", "competition", "adoption risk"],
    allowed_tools=["context_pack"],
    evidence_filters={"source_class": ["primary_official", "secondary", "uploaded_document"]},
    incentives=["concrete defects, not vibe"],
    forbidden=["do not rubber-stamp Marketing or Sales"],
    model_family="family-b",
    model_tier="expert",
)

LAUNCH_FINAL = _spec(
    id="launch-final-decision",
    role="synthesizer",
    objective=(
        "Weigh specialist findings into a go/no-go style recommendation "
        "without executing anything."
    ),
    viewpoint="final decision synthesizer",
    expertise=["tradeoffs", "decision pack"],
    allowed_tools=["context_pack", "message_bus"],
    evidence_filters={"source_class": ["primary_official", "uploaded_document", "secondary"]},
    incentives=["traceable recommendation with alternatives"],
    forbidden=["do not average away disagreement"],
    memory_scope="shared",
    model_tier="expert",
    max_calls=3,
)

FIRST_SLICE = (
    LAUNCH_ORCHESTRATOR,
    LAUNCH_MARKET,
    LAUNCH_COMPETITOR,
    LAUNCH_MARKETING,
    LAUNCH_SALES,
    LAUNCH_FINAL,
)

FULL_ROSTER = FIRST_SLICE + (
    LAUNCH_CUSTOMER,
    LAUNCH_PRODUCT,
    LAUNCH_FINANCIAL,
    LAUNCH_TREND,
    LAUNCH_RISK,
)

FIRST_SLICE_IDS = {spec.id for spec in FIRST_SLICE}
FULL_ROSTER_IDS = {spec.id for spec in FULL_ROSTER}
