"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type ObservabilityDrilldownResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl } from "@/lib/observabilityView";

function metric(value: number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "Not available for this run";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function dateLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function connectionCopy(connection?: ConnectionStatus, live?: boolean, terminal?: boolean): string | null {
  if (connection === "interrupted") return "Connection interrupted";
  if (connection === "restored") return "Live updates restored";
  if (live) return "● Live";
  if (terminal) return "Run completed";
  return null;
}

function mapError(message: string | null | undefined): string {
  const raw = (message || "").toLowerCase();
  if (raw.includes("project not found")) return "Project not found.";
  if (raw.includes("run not found")) return "Run not found.";
  if (raw.includes("agent not found")) return "Agent not found for this run.";
  if (raw.includes("event not found")) return "Event not found for this agent.";
  return message || "Unable to load observability drill-down.";
}

export function ObservabilityDrilldown({
  projectId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedRunId,
  selectedAgentId,
  selectedEventId,
  onSelectRun,
  onSelectAgent,
  onSelectEvent,
  onRetry,
  loadDrilldown,
  onNavigate,
}: {
  projectId: string;
  data: ObservabilityDrilldownResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedRunId?: string;
  selectedAgentId?: string;
  selectedEventId?: string;
  onSelectRun: (runId: string | null) => void;
  onSelectAgent: (agentId: string | null) => void;
  onSelectEvent: (eventId: string | null) => void;
  onRetry: () => void;
  loadDrilldown?: typeof api.getObservabilityDrilldown;
  onNavigate?: (href: string) => void;
}) {
  const [liveData, setLiveData] = useState(data);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !loadDrilldown) return;
    void loadDrilldown(projectId)
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, liveTick, loadDrilldown]);

  const resolved = liveData ?? data;

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="drilldown-loading">
        Loading observability drill-down…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="drilldown-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const nav = resolved?.navigation || {};
  const summary = resolved?.summary;
  const run = resolved?.run;
  const agent = resolved?.agent;
  const event = resolved?.event;
  const related = resolved?.related;
  const liveBanner = connectionCopy(connection, resolved?.live, run?.terminal);
  const crumbs = [
    {
      label: "Project Observability",
      href: buildObservabilityViewUrl(projectId, { view: "overview" }),
      current: !selectedRunId,
    },
    run
      ? {
          label: "Run",
          href: buildObservabilityViewUrl(projectId, { run: run.run_id }),
          current: Boolean(selectedRunId && !selectedAgentId),
        }
      : null,
    agent
      ? {
          label: "Agent",
          href: buildObservabilityViewUrl(projectId, { run: run?.run_id, agent: agent.agent_id }),
          current: Boolean(selectedAgentId && !selectedEventId),
        }
      : null,
    event
      ? {
          label: "Event",
          href: buildObservabilityViewUrl(projectId, {
            run: run?.run_id,
            agent: agent?.agent_id,
            event: event.event_id || undefined,
          }),
          current: Boolean(selectedEventId),
        }
      : null,
  ].filter(Boolean) as { label: string; href: string; current: boolean }[];

  const empty =
    resolved &&
    !resolved.runs.length &&
    !resolved.agents.length &&
    !resolved.events.length &&
    resolved.level === "project";

  return (
    <div className="space-y-8" data-testid="drilldown-panel">
      <p className="max-w-3xl text-sm text-paper/70">{resolved?.note}</p>
      {liveBanner ? (
        <p className="text-sm text-paper/55" data-testid="drilldown-live">
          {liveBanner}
        </p>
      ) : null}
      <nav className="flex flex-wrap items-center gap-2 text-sm" data-testid="drilldown-breadcrumbs" aria-label="Drill-down">
        {crumbs.map((crumb, index) => (
          <span key={crumb.label} className="flex items-center gap-2">
            {index > 0 ? <span className="text-paper/40">→</span> : null}
            <Link
              href={crumb.href}
              className={crumb.current ? "text-paper" : "text-brass-400"}
              onClick={(event) => {
                if (!onNavigate) return;
                event.preventDefault();
                onNavigate(crumb.href);
              }}
            >
              {crumb.label}
            </Link>
          </span>
        ))}
      </nav>
      <p className="text-xs uppercase tracking-[0.14em] text-brass-400">
        Project Observability
        {run ? " ↓ Run" : ""}
        {agent ? " ↓ Agent" : ""}
        {event ? " ↓ Event" : ""}
      </p>

      {summary ? (
        <section data-testid="drilldown-summary" className="grid gap-3 sm:grid-cols-4">
          {[
            ["Runs", summary.run_count],
            ["Agents", summary.agent_count],
            ["Activity", summary.activity_count],
            ["Communications", summary.communications],
            ["Memory used", summary.memory_used],
            ["Model calls", summary.model_calls],
            ["Evidence refs", summary.evidence_refs],
            ["Candidates", summary.candidate_count],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-xl border border-white/10 p-3">
              <p className="text-xs text-paper/45">{label}</p>
              <p>{metric(value as number | null)}</p>
            </div>
          ))}
        </section>
      ) : null}

      <section data-testid="drilldown-hub" className="flex flex-wrap gap-3 text-sm">
        {nav.project_observability ? <Link href={nav.project_observability}>Project Observability</Link> : null}
        {nav.run_history ? <Link href={nav.run_history}>Run History</Link> : null}
        {nav.run_analytics ? <Link href={nav.run_analytics}>Run Analytics</Link> : null}
        {nav.agent_observatory ? <Link href={nav.agent_observatory}>Agent Observatory</Link> : null}
        {nav.agent_trends ? <Link href={nav.agent_trends}>Agent Trends</Link> : null}
        {nav.agent_history ? <Link href={nav.agent_history}>Agent Historical</Link> : null}
      </section>

      {empty ? (
        <p className="text-sm text-paper/55" data-testid="drilldown-empty">
          No observable data is available for this selection.
        </p>
      ) : null}

      {run ? (
        <section className="space-y-3 rounded-2xl border border-white/10 p-5" data-testid="drilldown-run">
          <h2 className="font-serif text-2xl text-paper">Run</h2>
          <dl className="grid gap-2 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-paper/45">Run ID</dt>
              <dd>{run.run_id}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Question</dt>
              <dd>{run.question}</dd>
            </div>
            <div>
              <dt className="text-paper/45">State</dt>
              <dd>{run.live ? "● Live" : run.state}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Started</dt>
              <dd>{dateLabel(run.started_at)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Completed</dt>
              <dd>{dateLabel(run.completed_at)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Duration</dt>
              <dd>{metric(run.duration)}</dd>
            </div>
          </dl>
          <dl className="grid gap-2 sm:grid-cols-3 text-sm" data-testid="drilldown-run-summary">
            {[
              ["Agents", run.agent_count],
              ["Activity", run.activity_count],
              ["Communications", run.communications],
              ["Conversations", run.conversations],
              ["Explorations", run.explorations],
              ["Proposals", run.proposals],
              ["Critiques", run.critiques],
              ["Memory", run.memory_used],
              ["Model calls", run.model_calls],
              ["Execution", run.execution_duration],
              ["Evidence", run.evidence_refs],
              ["Candidates", run.candidate_count],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <dt className="text-paper/45">{label}</dt>
                <dd>{metric(value as number | null)}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-3 text-sm" data-testid="drilldown-run-links">
            {nav.run_analytics && run ? (
              <Link href={`/workspace/${projectId}/runs/${run.run_id}/analytics`}>Analytics</Link>
            ) : null}
            {nav.run_comparison ? <Link href={nav.run_comparison}>Comparison</Link> : null}
            {nav.agent_workspace ? <Link href={nav.agent_workspace}>Agent Workspace</Link> : null}
            {nav.agent_replay ? <Link href={nav.agent_replay}>Replay</Link> : null}
            {nav.agent_discussion ? <Link href={nav.agent_discussion}>Discussion</Link> : null}
          </div>
        </section>
      ) : null}

      {agent ? (
        <section className="space-y-3 rounded-2xl border border-white/10 p-5" data-testid="drilldown-agent">
          <h2 className="font-serif text-2xl text-paper">Agent</h2>
          <dl className="grid gap-2 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-paper/45">Agent ID</dt>
              <dd>{agent.agent_id}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Role</dt>
              <dd>{agent.role ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Memory scope</dt>
              <dd>{agent.memory_scope ?? "—"}</dd>
            </div>
          </dl>
          <p className="text-xs text-paper/45">{resolved?.contribution_note}</p>
          <p className="text-xs text-paper/45">{resolved?.impact_note}</p>
          <dl className="grid gap-2 sm:grid-cols-3 text-sm">
            {[
              ["Activity", agent.activity_count],
              ["Communications", agent.communications],
              ["Memory stored", agent.memory_stored],
              ["Memory used", agent.memory_used],
              ["Model calls", agent.model_calls],
              ["Execution", agent.execution_duration],
              ["Evidence refs", agent.evidence_refs],
              ["Contribution units", agent.contribution_units],
              ["Contribution %", agent.contribution_percentage],
              ["Decision influence", agent.decision_influence],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <dt className="text-paper/45">{label}</dt>
                <dd>{metric(value as number | boolean | null)}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-3 text-sm" data-testid="drilldown-agent-links">
            {nav.agent_workspace ? <Link href={nav.agent_workspace}>Agent Overview</Link> : null}
            {nav.agent_trace ? <Link href={nav.agent_trace}>Trace</Link> : null}
            {nav.agent_replay ? <Link href={nav.agent_replay}>Replay</Link> : null}
            {nav.agent_discussion ? <Link href={nav.agent_discussion}>Discussion</Link> : null}
            {nav.agent_contribution ? <Link href={nav.agent_contribution}>Contribution</Link> : null}
            {nav.agent_impact ? <Link href={nav.agent_impact}>Impact</Link> : null}
            {nav.performance ? <Link href={nav.performance}>Performance</Link> : null}
            {nav.memory ? <Link href={nav.memory}>Memory</Link> : null}
            {nav.agent_history ? <Link href={nav.agent_history}>Historical</Link> : null}
            {nav.agent_trends ? <Link href={nav.agent_trends}>Trends</Link> : null}
          </div>
        </section>
      ) : null}

      {event ? (
        <section className="space-y-3 rounded-2xl border border-white/10 p-5" data-testid="drilldown-event">
          <h2 className="font-serif text-2xl text-paper">Event</h2>
          <p className="text-xs text-paper/45">{resolved?.event_note}</p>
          <dl className="grid gap-2 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-paper/45">Title</dt>
              <dd>{event.title ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Event type</dt>
              <dd>{event.type}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Stage</dt>
              <dd>{event.stage ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Timestamp</dt>
              <dd>{dateLabel(event.timestamp)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Status</dt>
              <dd>{event.status ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Agent ID</dt>
              <dd>{event.agent_id}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Role</dt>
              <dd>{event.role ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Source kind</dt>
              <dd>{event.source_kind}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Source event ID</dt>
              <dd>{event.source_event_id}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Run ID</dt>
              <dd>{event.run_id}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Related IDs</dt>
              <dd>{event.related_ids.length ? event.related_ids.join(", ") : "—"}</dd>
            </div>
          </dl>
          <div data-testid="drilldown-safe-details">
            <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Safe Details</p>
            <ul className="mt-2 space-y-1 text-xs">
              {Object.entries(event.metadata).map(([key, value]) => (
                <li key={key}>
                  {key}: {typeof value === "object" ? JSON.stringify(value) : String(value)}
                </li>
              ))}
            </ul>
          </div>
          {related?.notes.length ? (
            <ul className="text-sm text-paper/70">
              {related.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap gap-3 text-sm" data-testid="drilldown-event-links">
            {related?.evidence && nav.evidence ? <Link href={nav.evidence}>Evidence</Link> : null}
            {related?.candidate && nav.candidates ? <Link href={nav.candidates}>Candidate</Link> : null}
            {related?.communication && nav.communications ? <Link href={nav.communications}>Communications</Link> : null}
            {related?.discussion && nav.agent_discussion ? <Link href={nav.agent_discussion}>Discussion</Link> : null}
            {related?.memory && nav.memory ? <Link href={nav.memory}>Memory</Link> : null}
            {related?.performance && nav.performance ? <Link href={nav.performance}>Performance</Link> : null}
          </div>
        </section>
      ) : null}

      {!run && resolved?.runs.length ? (
        <ul data-testid="drilldown-run-list" className="space-y-2 text-sm">
          {resolved.runs.map((row) => (
            <li key={row.run_id}>
              <button type="button" onClick={() => onSelectRun(row.run_id)}>
                {row.question || row.run_id}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {run && !agent && resolved?.agents.length ? (
        <ul data-testid="drilldown-agent-list" className="space-y-2 text-sm">
          {resolved.agents.map((row) => (
            <li key={row.agent_id}>
              <button type="button" onClick={() => onSelectAgent(row.agent_id)}>
                {row.agent_id}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {agent && !event && resolved?.events.length ? (
        <ul data-testid="drilldown-event-list" className="space-y-2 text-sm">
          {resolved.events.map((row) => (
            <li key={row.event_id || row.timestamp}>
              <button type="button" onClick={() => onSelectEvent(row.event_id)}>
                {row.title || row.type}
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {agent && !event && !resolved?.events.length ? (
        <p className="text-sm text-paper/55" data-testid="drilldown-empty-events">
          No observable data is available for this selection.
        </p>
      ) : null}
    </div>
  );
}
