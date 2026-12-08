from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import AgentSpecRow, Project, Run
from app.schemas.api import (
    AgentMemoryResponse,
    AgentTrendsResponse,
    HistoricalAgentResponse,
    HistoricalProjectAgentsResponse,
    ProjectAgentObservatoryResponse,
    ProjectCreate,
    ProjectRead,
    ProjectRunHistoryResponse,
    ProjectRunAnalyticsResponse,
    ProjectOverviewResponse,
    ObservabilityDrilldownResponse,
    ObservabilityInvestigationResponse,
    AgentTransparencyResponse,
    AgentProfileResponse,
    AgentActivityWorkspaceResponse,
    AgentCollaborationResponse,
    AgentConversationTimelineResponse,
    AgentResearchTransparencyResponse,
    AgentMemoryTransparencyResponse,
    AgentPerformanceTransparencyResponse,
    AgentDecisionTransparencyResponse,
    AgentEvidenceTransparencyResponse,
    AgentExecutionTransparencyResponse,
    AgentTrustTransparencyResponse,
    AgentContributionTransparencyResponse,
    AgentImpactTransparencyResponse,
    AgentObservabilityOverviewResponse,
    AgentUnifiedTimelineResponse,
    AgentObservabilitySearchResponse,
    AgentAuditResponse,
    AgentHealthResponse,
    AgentAlertsResponse,
    AgentObservabilityComparisonResponse,
    AgentObservabilityDetailResponse,
)
from app.schemas.contracts import AgentSpec
from app.services.observability.historical_agent import (
    DEFAULT_LIMIT as HISTORY_LIMIT,
    MAX_LIMIT as HISTORY_MAX,
    build_agent_history,
    build_project_agent_history,
)
from app.services.observability.agent_trends import (
    DEFAULT_RUN_LIMIT as TRENDS_LIMIT,
    MAX_RUN_LIMIT as TRENDS_MAX,
    build_agent_trends,
)
from app.services.observability.project_agent_observatory import (
    DEFAULT_AGENT_LIMIT,
    DEFAULT_RUN_LIMIT,
    MAX_AGENT_LIMIT,
    MAX_RUN_LIMIT,
    build_project_agent_observatory,
)
from app.services.observability.project_run_history import (
    DEFAULT_LIMIT as RUN_HISTORY_LIMIT,
    MAX_LIMIT as RUN_HISTORY_MAX,
    build_project_run_history,
)
from app.services.observability.project_run_analytics import build_project_run_analytics
from app.services.observability.project_overview import (
    DEFAULT_AGENT_LIMIT as OVERVIEW_AGENT_LIMIT,
    DEFAULT_RUN_LIMIT as OVERVIEW_RUN_LIMIT,
    MAX_AGENT_LIMIT as OVERVIEW_AGENT_MAX,
    MAX_RUN_LIMIT as OVERVIEW_RUN_MAX,
    build_project_overview,
)
from app.services.observability.drilldown import (
    DEFAULT_LIMIT as DRILLDOWN_LIMIT,
    MAX_LIMIT as DRILLDOWN_MAX,
    DrilldownNotFound,
    build_observability_drilldown,
)
from app.services.observability.investigation import build_observability_investigation
from app.services.observability.agent_transparency import (
    TransparencyNotFound,
    build_agent_transparency,
)
from app.services.observability.agent_profile import ProfileNotFound, build_agent_profile
from app.services.observability.agent_activity import (
    ActivityNotFound,
    build_agent_activity_workspace,
)
from app.services.observability.agent_collaboration import (
    CollaborationNotFound,
    build_agent_collaboration,
)
from app.services.observability.agent_conversation_timeline import (
    TimelineNotFound,
    build_agent_conversation_timeline,
)
from app.services.observability.agent_research import (
    ResearchNotFound,
    build_agent_research_transparency,
)
from app.services.observability.agent_memory import (
    MemoryNotFound,
    build_agent_memory_transparency,
)
from app.services.observability.agent_performance import (
    PerformanceNotFound,
    build_agent_performance_transparency,
)
from app.services.observability.agent_decision import (
    DecisionNotFound,
    build_agent_decision_transparency,
)
from app.services.observability.agent_evidence import (
    EvidenceNotFound,
    build_agent_evidence_transparency,
)
from app.services.observability.agent_execution import (
    ExecutionNotFound,
    build_agent_execution_transparency,
)
from app.services.observability.agent_trust import (
    TrustNotFound,
    build_agent_trust_transparency,
)
from app.services.observability.agent_contribution import (
    ContributionNotFound,
    build_agent_contribution_transparency,
)
from app.services.observability.agent_impact import (
    ImpactNotFound,
    build_agent_impact_transparency,
)
from app.services.observability.agent_overview import (
    OverviewNotFound,
    build_agent_observability_overview,
)
from app.services.observability.agent_unified_timeline import (
    CATEGORIES as UNIFIED_TIMELINE_CATEGORIES,
    UnifiedTimelineNotFound,
    build_agent_unified_timeline,
)
from app.services.observability.agent_observability_search import (
    ObservabilitySearchNotFound,
    build_agent_observability_search,
)
from app.services.observability.agent_audit import (
    AuditNotFound,
    build_agent_audit,
    render_audit_csv,
)
from app.services.observability.agent_health import HealthNotFound, build_agent_health
from app.services.observability.agent_alerts import (
    ALERT_DOMAINS,
    ALERT_SEVERITIES,
    AlertsNotFound,
    AlertsValidationError,
    build_agent_alerts,
)
from app.services.observability.agent_comparison import (
    ComparisonTransparencyNotFound,
    build_agent_comparison as build_agent_observability_comparison,
)
from app.services.observability.agent_detail import DetailNotFound, build_agent_detail
from app.services.observability.replay import DEFAULT_LIMIT as REPLAY_LIMIT, MAX_LIMIT as REPLAY_MAX
from app.services.retention import purge_project
from app.services.society.persistent_memory import list_for_agent
from pydantic import ValidationError

router = APIRouter(prefix="/v1/projects", tags=["projects"])


@router.post("", response_model=ProjectRead, status_code=status.HTTP_201_CREATED)
def create_project(body: ProjectCreate, db: Session = Depends(get_db)) -> Project:
    project = Project(id=str(uuid4()), name=body.name, saved=body.saved)
    db.add(project)
    db.flush()
    return project


@router.get("", response_model=list[ProjectRead])
def list_projects(db: Session = Depends(get_db)) -> list[Project]:
    return list(db.query(Project).order_by(Project.created_at.desc()).all())


@router.get("/{project_id}", response_model=ProjectRead)
def get_project(project_id: UUID, db: Session = Depends(get_db)) -> Project:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    return project


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(project_id: UUID, db: Session = Depends(get_db)) -> None:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    purge_project(db, project)
    db.flush()


@router.get(
    "/{project_id}/agents/observatory",
    response_model=ProjectAgentObservatoryResponse,
    summary="Project-level cross-run agent observatory (read-only)",
    description=(
        "These metrics describe observable participation and recorded relationships. "
        "They do not measure intelligence, reasoning quality, or agent value."
    ),
)
def get_project_agents_observatory(
    project_id: UUID,
    run_limit: int = Query(default=DEFAULT_RUN_LIMIT, ge=1, le=MAX_RUN_LIMIT),
    agent_limit: int = Query(default=DEFAULT_AGENT_LIMIT, ge=1, le=MAX_AGENT_LIMIT),
    run_offset: int = Query(default=0, ge=0),
    agent_offset: int = Query(default=0, ge=0),
    sort_by: str = Query(default="started_at"),
    order: str = Query(default="desc"),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    return build_project_agent_observatory(
        db,
        project,
        run_limit=run_limit,
        agent_limit=agent_limit,
        run_offset=run_offset,
        agent_offset=agent_offset,
        sort_by=sort_by,
        order=order,
    )


@router.get(
    "/{project_id}/agents/history",
    response_model=HistoricalProjectAgentsResponse,
    summary="Project-level historical agent roster (read-only)",
    description=(
        "Historical agent observatory aggregates persisted observability across runs in one project. "
        "It is not a ranking or intelligence evaluation."
    ),
)
def get_project_agents_history(
    project_id: UUID,
    agent_id: str | None = Query(default=None),
    limit: int = Query(default=HISTORY_LIMIT, ge=1, le=HISTORY_MAX),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    pack = build_project_agent_history(
        db, project, agent_id=agent_id, limit=limit, offset=offset
    )
    if pack is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return pack


@router.get(
    "/{project_id}/agents/trends",
    response_model=AgentTrendsResponse,
    summary="Run-to-run recorded observability trends for one agent (read-only)",
    description=(
        "These metrics describe observable participation and telemetry. "
        "They do not measure intelligence, reasoning quality, or agent value."
    ),
)
def get_project_agent_trends(
    project_id: UUID,
    agent_id: str | None = Query(default=None),
    run_limit: int = Query(default=TRENDS_LIMIT, ge=1, le=TRENDS_MAX),
    run_offset: int = Query(default=0, ge=0),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    sort_by: str = Query(default="started_at"),
    order: str = Query(default="desc"),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    pack = build_agent_trends(
        db,
        project,
        agent_id=agent_id,
        run_limit=run_limit,
        run_offset=run_offset,
        from_ts=from_ts,
        to_ts=to_ts,
        sort_by=sort_by,
        order=order,
    )
    if pack is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return pack


@router.get(
    "/{project_id}/runs/history",
    response_model=ProjectRunHistoryResponse,
    summary="Project run history and recorded analytics (read-only)",
    description=(
        "Review recorded run activity and changes across this project. "
        "These metrics do not measure intelligence, reasoning quality, or run quality. "
        "Date filters compare run started_at (created_at) as timezone-aware UTC timestamps."
    ),
)
def get_project_run_history(
    project_id: UUID,
    limit: int = Query(default=RUN_HISTORY_LIMIT, ge=1, le=RUN_HISTORY_MAX),
    offset: int = Query(default=0, ge=0),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    state: str | None = Query(default=None),
    sort_by: str = Query(default="started_at"),
    order: str = Query(default="desc"),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    return build_project_run_history(
        db,
        project,
        limit=limit,
        offset=offset,
        from_ts=from_ts,
        to_ts=to_ts,
        state=state,
        sort_by=sort_by,
        order=order,
    )


@router.get(
    "/{project_id}/runs/analytics",
    response_model=ProjectRunAnalyticsResponse,
    summary="Project-level run analytics dashboard (read-only)",
    description=(
        "Recorded observability across this project's runs. "
        "These metrics do not measure intelligence, reasoning quality, or run quality. "
        "Calendar from/to dates map to beginning/end of day UTC."
    ),
)
def get_project_run_analytics(
    project_id: UUID,
    limit: int = Query(default=RUN_HISTORY_LIMIT, ge=1, le=RUN_HISTORY_MAX),
    offset: int = Query(default=0, ge=0),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    state: str | None = Query(default=None),
    sort_by: str = Query(default="started_at"),
    order: str = Query(default="desc"),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    return build_project_run_analytics(
        db,
        project,
        limit=limit,
        offset=offset,
        from_ts=from_ts,
        to_ts=to_ts,
        state=state,
        sort_by=sort_by,
        order=order,
    )


@router.get(
    "/{project_id}/observability",
    response_model=ProjectOverviewResponse,
    summary="Project observability overview (read-only)",
    description=(
        "Recorded activity and system telemetry across this project. "
        "These metrics do not measure intelligence, reasoning quality, or agent value."
    ),
)
def get_project_observability(
    project_id: UUID,
    run_limit: int = Query(default=OVERVIEW_RUN_LIMIT, ge=1, le=OVERVIEW_RUN_MAX),
    agent_limit: int = Query(default=OVERVIEW_AGENT_LIMIT, ge=1, le=OVERVIEW_AGENT_MAX),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    state: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    return build_project_overview(
        db,
        project,
        run_limit=run_limit,
        agent_limit=agent_limit,
        from_ts=from_ts,
        to_ts=to_ts,
        state=state,
    )


@router.get(
    "/{project_id}/observability/drilldown",
    response_model=ObservabilityDrilldownResponse,
    summary="Project observability drill-down (read-only)",
    description=(
        "Observability shows recorded system activity and relationships. "
        "It does not measure intelligence, reasoning quality, or agent value."
    ),
)
def get_observability_drilldown(
    project_id: UUID,
    run_id: str | None = Query(default=None),
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    limit: int = Query(default=DRILLDOWN_LIMIT, ge=1, le=DRILLDOWN_MAX),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    try:
        return build_observability_drilldown(
            db,
            project,
            run_id=run_id,
            agent_id=agent_id,
            event_id=event_id,
            limit=limit,
            offset=offset,
        )
    except DrilldownNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/observability/investigation",
    response_model=ObservabilityInvestigationResponse,
    summary="Observability investigation workspace (read-only)",
    description=(
        "Investigation composes existing observability records for a project, run, agent, and event. "
        "It does not measure intelligence, reasoning quality, or agent value."
    ),
)
def get_observability_investigation(
    project_id: UUID,
    run_id: str | None = Query(default=None),
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    limit: int = Query(default=DRILLDOWN_LIMIT, ge=1, le=DRILLDOWN_MAX),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    try:
        return build_observability_investigation(
            db,
            project,
            run_id=run_id,
            agent_id=agent_id,
            event_id=event_id,
            limit=limit,
            offset=offset,
        )
    except DrilldownNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/transparency",
    response_model=AgentTransparencyResponse,
    summary="Agent transparency workspace (read-only)",
    description=(
        "Recorded agent identity, memory, research metadata, communication, and contribution. "
        "It does not measure intelligence, reasoning quality, or agent value."
    ),
)
def get_agent_transparency(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
        )
    except TransparencyNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/activity",
    response_model=AgentActivityWorkspaceResponse,
    summary="Live agent activity workspace (read-only)",
    description=(
        "Recorded agent activity, collaboration metadata, memory metadata, and contribution. "
        "It does not measure intelligence, reasoning quality, or agent value."
    ),
)
def get_agent_activity_workspace(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    limit: int = Query(default=REPLAY_LIMIT, ge=1, le=REPLAY_MAX),
    offset: int = Query(default=0, ge=0),
    event_type: str | None = Query(default=None),
    stage: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_activity_workspace(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            limit=limit,
            offset=offset,
            event_type=event_type,
            stage=stage,
            from_ts=from_ts,
            to_ts=to_ts,
        )
    except ActivityNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/collaboration",
    response_model=AgentCollaborationResponse,
    summary="Agent collaboration observatory (read-only)",
    description=(
        "Persisted MessageBus routing metadata between agents on a run. "
        "It does not measure intelligence, reasoning quality, or communication quality."
    ),
)
def get_agent_collaboration(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    communication_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_collaboration(
            db,
            project,
            run,
            agent_id=agent_id,
            communication_id=communication_id,
            event_id=event_id,
        )
    except CollaborationNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/conversation-timeline",
    response_model=AgentConversationTimelineResponse,
    summary="Agent conversation and decision timeline (read-only)",
    description=(
        "Chronological observable activity, communication routing, and decision events. "
        "It does not measure intelligence, reasoning quality, or agent value."
    ),
)
def get_agent_conversation_timeline(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    category: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_conversation_timeline(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            category=category,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except TimelineNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/research",
    response_model=AgentResearchTransparencyResponse,
    summary="Agent research and evidence transparency (read-only)",
    description=(
        "Recorded research activity, source metadata, and evidence references for agents on a run. "
        "It does not measure intelligence, reasoning quality, or research quality."
    ),
)
def get_agent_research_transparency(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    source_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_research_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            source_id=source_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except ResearchNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/memory",
    response_model=AgentMemoryTransparencyResponse,
    summary="Agent memory transparency (read-only)",
    description=(
        "Persisted memory metadata for agents on a run. "
        "It does not measure intelligence, reasoning quality, or memory quality."
    ),
)
def get_agent_memory_transparency(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    memory_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    source_type: str | None = Query(default=None),
    scope: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_memory_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            memory_id=memory_id,
            event_id=event_id,
            source_type=source_type,
            scope=scope,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except MemoryNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/performance",
    response_model=AgentPerformanceTransparencyResponse,
    summary="Agent performance and contribution transparency (read-only)",
    description=(
        "Recorded performance, contribution, and impact metadata for agents on a run. "
        "It does not measure intelligence, reasoning quality, or agent value."
    ),
)
def get_agent_performance_transparency(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_performance_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
        )
    except PerformanceNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/decision",
    response_model=AgentDecisionTransparencyResponse,
    summary="Agent decision and final-result transparency (read-only)",
    description=(
        "Recorded decision participation, contribution, impact, and FinalOutput availability. "
        "It does not measure causality, intelligence, or decision quality."
    ),
)
def get_agent_decision_transparency(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    candidate_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_decision_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            candidate_id=candidate_id,
        )
    except DecisionNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/evidence",
    response_model=AgentEvidenceTransparencyResponse,
    summary="Agent data collection and evidence transparency (read-only)",
    description=(
        "Recorded research activity, source metadata, and evidence references for agents on a run. "
        "It does not measure intelligence, reasoning quality, or research quality."
    ),
)
def get_agent_evidence_transparency(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    source_id: str | None = Query(default=None),
    evidence_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_evidence_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            source_id=source_id,
            evidence_id=evidence_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except EvidenceNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/execution",
    response_model=AgentExecutionTransparencyResponse,
    summary="Agent execution and runtime transparency (read-only)",
    description=(
        "Recorded execution windows, model-call metadata, and related activity for agents on a run. "
        "It does not measure intelligence, reasoning quality, or execution quality."
    ),
)
def get_agent_execution_transparency(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_execution_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except ExecutionNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/trust",
    response_model=AgentTrustTransparencyResponse,
    summary="Agent trust and reliability transparency (read-only)",
    description=(
        "Recorded trust-gate and verification metadata for agents on a run. "
        "It does not measure intelligence, honesty, or agent quality."
    ),
)
def get_agent_trust_transparency(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_trust_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except TrustNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/contribution",
    response_model=AgentContributionTransparencyResponse,
    summary="Agent contribution transparency (read-only)",
    description=(
        "Recorded contribution telemetry from the existing contribution builder for agents on a run. "
        "It does not calculate new scores, rankings, or contribution formulas."
    ),
)
def get_agent_contribution_transparency(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_contribution_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except ContributionNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/impact",
    response_model=AgentImpactTransparencyResponse,
    summary="Agent impact and decision influence transparency (read-only)",
    description=(
        "Recorded impact and decision-influence telemetry from the existing impact builder. "
        "It does not calculate new scores, rankings, or causal relationships."
    ),
)
def get_agent_impact_transparency(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    candidate_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_impact_transparency(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            candidate_id=candidate_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except ImpactNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/overview",
    response_model=AgentObservabilityOverviewResponse,
    summary="Agent observability overview (read-only)",
    description=(
        "Consolidated summary of existing agent observability surfaces. "
        "It does not calculate scores, rankings, or causal relationships."
    ),
)
def get_agent_observability_overview(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_observability_overview(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except OverviewNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/timeline",
    response_model=AgentUnifiedTimelineResponse,
    summary="Unified agent observability timeline (read-only)",
    description=(
        "Chronological composition of persisted agent observability records. "
        "It does not calculate scores, rankings, or causal relationships."
    ),
)
def get_agent_unified_timeline(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    category: str | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    if category is not None and category not in UNIFIED_TIMELINE_CATEGORIES:
        raise HTTPException(status_code=422, detail="unknown category")
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_unified_timeline(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            category=category,
            limit=limit,
            offset=offset,
        )
    except UnifiedTimelineNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/search",
    response_model=AgentObservabilitySearchResponse,
    summary="Search agent observability metadata (read-only)",
    description=(
        "Filter and search persisted observable metadata for a run. "
        "It does not search private content or calculate rankings."
    ),
)
def get_agent_observability_search(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    category: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    query: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    if category is not None and category not in UNIFIED_TIMELINE_CATEGORIES:
        raise HTTPException(status_code=422, detail="unknown category")
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_observability_search(
            db,
            project,
            run,
            agent_id=agent_id,
            category=category,
            event_id=event_id,
            query=query,
            from_ts=from_ts,
            to_ts=to_ts,
            status=status_filter,
            limit=limit,
            offset=offset,
        )
    except ObservabilitySearchNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/audit",
    response_model=None,
    summary="Agent observability audit export (read-only)",
    description=(
        "Safe audit rows of persisted observable metadata. "
        "JSON and CSV share the same rows. Private content is excluded."
    ),
)
def get_agent_audit(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    category: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    fmt: str = Query(default="json", alias="format"),
    db: Session = Depends(get_db),
) -> dict | Response:
    if fmt not in {"json", "csv"}:
        raise HTTPException(status_code=422, detail="unknown format")
    if category is not None and category not in UNIFIED_TIMELINE_CATEGORIES:
        raise HTTPException(status_code=422, detail="unknown category")
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        pack = build_agent_audit(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            category=category,
            from_ts=from_ts,
            to_ts=to_ts,
            status=status_filter,
            limit=limit,
            offset=offset,
        )
    except AuditNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc
    if fmt == "csv":
        return Response(
            content=render_audit_csv(pack.get("rows") or []),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="agent-audit-{run.id}.csv"'},
        )
    return AgentAuditResponse.model_validate(pack)


@router.get(
    "/{project_id}/runs/{run_id}/agents/health",
    response_model=AgentHealthResponse,
    summary="Agent observability health and coverage (read-only)",
    description=(
        "Telemetry availability for observability surfaces. "
        "Availability states only; no health score or agent ranking."
    ),
)
def get_agent_health(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_health(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except HealthNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/alerts",
    response_model=AgentAlertsResponse,
    summary="Agent observability alerts (read-only)",
    description=(
        "Observable telemetry conditions that may require attention. "
        "Alerts are not health scores, rankings, or inferred failures."
    ),
)
def get_agent_alerts(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    severity: str | None = Query(default=None),
    domain: str | None = Query(default=None),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    if severity is not None and severity not in ALERT_SEVERITIES:
        raise HTTPException(status_code=422, detail="unknown severity")
    if domain is not None and domain not in ALERT_DOMAINS:
        raise HTTPException(status_code=422, detail="unknown domain")
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_alerts(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            severity=severity,
            domain=domain,
            limit=limit,
            offset=offset,
        )
    except AlertsValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.detail) from exc
    except AlertsNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/comparison",
    response_model=AgentObservabilityComparisonResponse,
    summary="Agent observability comparison (read-only)",
    description=(
        "Compare recorded observability metadata across agents on a run. "
        "Values are telemetry, not quality scores or rankings."
    ),
)
def get_agent_observability_comparison(
    project_id: UUID,
    run_id: UUID,
    agent_ids: list[str] | None = Query(default=None),
    event_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_observability_comparison(
            db,
            project,
            run,
            agent_ids=agent_ids,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except ComparisonTransparencyNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/detail",
    response_model=AgentObservabilityDetailResponse,
    summary="Agent observability detail / drilldown (read-only)",
    description=(
        "Single-agent composition of existing observability surfaces. "
        "It does not calculate scores, rankings, or causal relationships."
    ),
)
def get_agent_observability_detail(
    project_id: UUID,
    run_id: UUID,
    agent_id: str | None = Query(default=None),
    event_id: str | None = Query(default=None),
    from_ts: str | None = Query(default=None, alias="from"),
    to_ts: str | None = Query(default=None, alias="to"),
    limit: int = Query(default=200, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_detail(
            db,
            project,
            run,
            agent_id=agent_id,
            event_id=event_id,
            from_ts=from_ts,
            to_ts=to_ts,
            limit=limit,
            offset=offset,
        )
    except DetailNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/runs/{run_id}/agents/{agent_id}/profile",
    response_model=AgentProfileResponse,
    summary="Agent profile observatory (read-only)",
    description=(
        "Recorded identity and safe configuration metadata for one agent on a run. "
        "It does not measure intelligence, reasoning quality, or agent value."
    ),
)
def get_agent_profile(
    project_id: UUID,
    run_id: UUID,
    agent_id: str,
    event_id: str | None = Query(default=None),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    run = db.get(Run, str(run_id))
    if run is None or run.project_id != project.id:
        raise HTTPException(status_code=404, detail="run not found")
    try:
        return build_agent_profile(db, project, run, agent_id, event_id=event_id)
    except ProfileNotFound as exc:
        raise HTTPException(status_code=404, detail=exc.detail) from exc


@router.get(
    "/{project_id}/agents/{agent_id}/history",
    response_model=HistoricalAgentResponse,
    summary="One agent's factual history across project runs",
    description=(
        "Historical agent observatory aggregates persisted observability across runs in one project. "
        "It is not a ranking or intelligence evaluation."
    ),
)
def get_project_agent_history(
    project_id: UUID,
    agent_id: str,
    sort_by: str = Query(default="started_at"),
    order: str = Query(default="desc"),
    limit: int = Query(default=HISTORY_LIMIT, ge=1, le=HISTORY_MAX),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    pack = build_agent_history(
        db,
        project,
        agent_id,
        sort_by=sort_by,
        order=order,
        limit=limit,
        offset=offset,
    )
    if pack is None:
        raise HTTPException(status_code=404, detail="agent not found")
    return pack


@router.get(
    "/{project_id}/agents/{agent_id}/memory",
    response_model=AgentMemoryResponse,
    summary="Project-scoped persistent memory visible to one agent",
)
def get_project_agent_memory(
    project_id: UUID,
    agent_id: str,
    db: Session = Depends(get_db),
    memory_type: str | None = Query(default=None),
    q: str | None = Query(default=None),
    run_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> dict:
    project = db.get(Project, str(project_id))
    if project is None:
        raise HTTPException(status_code=404, detail="project not found")
    spec: AgentSpec | None = None
    rows = (
        db.query(AgentSpecRow)
        .join(Run, Run.id == AgentSpecRow.run_id)
        .filter(Run.project_id == project.id)
        .all()
    )
    for row in rows:
        payload = dict(row.payload or {})
        if str(payload.get("id") or "") != agent_id:
            continue
        try:
            spec = AgentSpec.model_validate(payload)
            break
        except ValidationError:
            continue
    if spec is None:
        raise HTTPException(status_code=404, detail="agent not found")
    if run_id:
        run = db.get(Run, run_id)
        if run is None or run.project_id != project.id:
            raise HTTPException(status_code=404, detail="run not found")
    return list_for_agent(
        db,
        project_id=project.id,
        agent_id=agent_id,
        reader_role=spec.role,
        reader_scope=spec.memory_scope,
        run_id=run_id,
        memory_type=memory_type,
        q=q,
        limit=limit,
        offset=offset,
    )
