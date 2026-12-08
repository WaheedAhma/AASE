"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type ObservabilityInvestigationResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import {
  buildObservabilityViewUrl,
  type ObservabilityViewState,
} from "@/lib/observabilityView";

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
  return message || "Unable to load observability investigation.";
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function ObservabilityInvestigation({
  projectId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedRunId,
  selectedAgentId,
  selectedEventId,
  viewState,
  origin,
  onSelectRun,
  onSelectAgent,
  onSelectEvent,
  onRetry,
  onResetView,
  onClearSelection,
  loadInvestigation,
  onNavigate,
}: {
  projectId: string;
  data: ObservabilityInvestigationResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedRunId?: string;
  selectedAgentId?: string;
  selectedEventId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectRun: (runId: string | null) => void;
  onSelectAgent: (agentId: string | null) => void;
  onSelectEvent: (eventId: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadInvestigation?: typeof api.getProjectInvestigation;
  onNavigate?: (href: string) => void;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !loadInvestigation) return;
    void loadInvestigation(projectId)
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, liveTick, loadInvestigation]);

  const resolved = liveData ?? data;
  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        { ...(viewState || {}), view: "investigation", run: selectedRunId, agent: selectedAgentId, event: selectedEventId },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, selectedAgentId, selectedEventId, selectedRunId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="investigation-loading">
        Loading observability investigation…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="investigation-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }

  const run = resolved?.run;
  const agent = resolved?.agent;
  const event = resolved?.event;
  const liveBanner = connectionCopy(connection, resolved?.live, run?.terminal);
  const crumbs = [
    { label: "Project", href: `/workspace/${projectId}/observability`, current: !selectedRunId },
    run
      ? {
          label: "Run",
          href: `/workspace/${projectId}/runs/${run.run_id}/analytics`,
          current: Boolean(selectedRunId && !selectedAgentId),
        }
      : null,
    agent && run
      ? {
          label: "Agent",
          href: `/workspace/${projectId}/runs/${run.run_id}/agents`,
          current: Boolean(selectedAgentId && !selectedEventId),
        }
      : null,
    event && run && agent
      ? {
          label: "Event",
          href: `/workspace/${projectId}/runs/${run.run_id}/agents/replay?agent=${encodeURIComponent(agent.agent_id)}`,
          current: Boolean(selectedEventId),
        }
      : null,
  ].filter(Boolean) as { label: string; href: string; current: boolean }[];

  const empty = resolved && !resolved.runs.length && resolved.level === "project";

  return (
    <div className="space-y-8" data-testid="investigation-panel">
      <header className="space-y-3">
        <p className="max-w-3xl text-sm text-paper/70">{resolved?.note}</p>
        {resolved?.project ? (
          <p className="text-xs text-paper/45" data-testid="investigation-project">
            {resolved.project.name ?? resolved.project.project_id}
            {resolved.project.run_count != null ? ` · ${resolved.project.run_count} runs` : ""}
          </p>
        ) : null}
        {liveBanner ? (
          <p className="text-sm text-paper/55" data-testid="investigation-live">
            {liveBanner}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Share View"
            onClick={() => {
              void copyText(shareHref).then((ok) => {
                if (ok) {
                  setManualUrl(null);
                  setShareStatus("View link copied");
                } else {
                  setManualUrl(shareHref);
                  setShareStatus("Unable to copy view link");
                }
              });
            }}
          >
            Share View
          </button>
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Reset View"
            onClick={() => onResetView?.()}
          >
            Reset View
          </button>
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Clear Selection"
            onClick={() => onClearSelection?.()}
          >
            Clear Selection
          </button>
        </div>
        {shareStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="investigation-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea
              aria-label="Copy URL manually"
              className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs"
              readOnly
              value={manualUrl}
              data-testid="investigation-manual-url"
            />
          </label>
        ) : null}
      </header>

      <nav className="flex flex-wrap items-center gap-2 text-sm" data-testid="investigation-breadcrumbs" aria-label="Investigation">
        {crumbs.map((crumb, index) => (
          <span key={crumb.label} className="flex items-center gap-2">
            {index > 0 ? <span className="text-paper/40">→</span> : null}
            <Link
              href={crumb.href}
              className={crumb.current ? "text-paper" : "text-brass-400"}
              onClick={(click) => {
                if (!onNavigate) return;
                click.preventDefault();
                onNavigate(crumb.href);
              }}
            >
              {crumb.label}
            </Link>
          </span>
        ))}
      </nav>

      <section className="grid gap-3 sm:grid-cols-3" data-testid="investigation-selectors">
        <label className="text-sm">
          Run
          <select
            aria-label="Run"
            className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2"
            value={selectedRunId || ""}
            onChange={(change) => onSelectRun(change.target.value || null)}
          >
            <option value="">Select a run</option>
            {(resolved?.runs || []).map((row) => (
              <option key={row.run_id} value={row.run_id}>
                {row.question || row.run_id}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Agent
          <select
            aria-label="Agent"
            className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2"
            value={selectedAgentId || ""}
            disabled={!selectedRunId}
            onChange={(change) => onSelectAgent(change.target.value || null)}
          >
            <option value="">Select an agent</option>
            {(resolved?.agents || []).map((row) => (
              <option key={row.agent_id} value={row.agent_id}>
                {row.agent_id}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Event
          <select
            aria-label="Event"
            className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2"
            value={selectedEventId || ""}
            disabled={!selectedAgentId}
            onChange={(change) => onSelectEvent(change.target.value || null)}
          >
            <option value="">Select an event</option>
            {(resolved?.timeline || []).map((row) =>
              row.event_id ? (
                <option key={row.event_id} value={row.event_id}>
                  {row.title || row.type || row.event_id}
                </option>
              ) : null,
            )}
          </select>
        </label>
      </section>

      {empty ? (
        <p className="text-sm text-paper/55" data-testid="investigation-empty">
          No observable data is available for this selection.
        </p>
      ) : null}

      {run ? (
        <section className="space-y-3 rounded-2xl border border-white/10 p-5" data-testid="investigation-run">
          <h2 className="font-serif text-2xl text-paper">Run</h2>
          <dl className="grid gap-2 sm:grid-cols-3 text-sm">
            {[
              ["State", run.live ? "● Live" : run.state],
              ["Duration", metric(run.duration)],
              ["Agents", metric(run.agent_count)],
              ["Activity", metric(run.activity_count)],
              ["Communications", metric(run.communications)],
              ["Model calls", metric(run.model_calls)],
              ["Execution", metric(run.execution_count)],
              ["Candidates", metric(run.candidate_count)],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <dt className="text-paper/45">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {agent ? (
        <section className="space-y-3 rounded-2xl border border-white/10 p-5" data-testid="investigation-agent">
          <h2 className="font-serif text-2xl text-paper">Agent</h2>
          <p className="text-xs text-paper/45">{resolved?.contribution_note}</p>
          <p className="text-xs text-paper/45">{resolved?.impact_note}</p>
          <dl className="grid gap-2 sm:grid-cols-3 text-sm">
            {[
              ["Role", agent.role ?? "—"],
              ["Viewpoint", agent.viewpoint ?? "—"],
              ["Memory scope", agent.memory_scope ?? "—"],
              ["Activity", metric(agent.activity_count)],
              ["Communications", metric(agent.communications)],
              ["Memory used", metric(agent.memory_used)],
              ["Memory stored", metric(agent.memory_stored)],
              ["Model calls", metric(agent.model_calls)],
              ["Execution", metric(agent.execution_count)],
              ["Contribution", metric(agent.contribution_units)],
              ["Contribution %", metric(agent.contribution_percentage)],
              ["Impact", metric(agent.evidence_refs)],
              ["Decision influence", metric(agent.decision_influence)],
            ].map(([label, value]) => (
              <div key={String(label)}>
                <dt className="text-paper/45">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {event ? (
        <section className="space-y-3 rounded-2xl border border-white/10 p-5" data-testid="investigation-event">
          <h2 className="font-serif text-2xl text-paper">Event inspector</h2>
          <p className="text-xs text-paper/45">{resolved?.event_note}</p>
          <dl className="grid gap-2 sm:grid-cols-2 text-sm">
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
              <dt className="text-paper/45">Agent</dt>
              <dd>{event.agent_id}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Source kind</dt>
              <dd>{event.source_kind}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Source event id</dt>
              <dd>{event.source_event_id}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Related ids</dt>
              <dd>{event.related_ids.length ? event.related_ids.join(", ") : "—"}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {selectedAgentId && !(resolved?.timeline || []).length ? (
        <p className="text-sm text-paper/55" data-testid="investigation-empty-events">
          No recorded events for this agent.
        </p>
      ) : null}

      {(resolved?.timeline || []).length ? (
        <section data-testid="investigation-timeline">
          <h2 className="font-serif text-2xl text-paper">Investigation timeline</h2>
          <ol className="mt-3 space-y-2 text-sm">
            {(resolved?.timeline || []).map((item) => (
              <li key={item.event_id || `${item.timestamp}-${item.title}`}>
                <button
                  type="button"
                  className="w-full rounded-lg border border-white/10 px-3 py-2 text-left hover:border-brass-500/40"
                  onClick={() => item.event_id && onSelectEvent(item.event_id)}
                >
                  <span className="text-xs text-paper/45">{dateLabel(item.timestamp)}</span>
                  <span className="ml-2 text-brass-400">{item.category}</span>
                  <p>{item.title || item.type}</p>
                  <p className="text-xs text-paper/45">
                    {item.stage ?? "—"} · {item.status ?? "—"} · {item.event_id}
                  </p>
                </button>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {(resolved?.related_links || []).length ? (
        <section className="flex flex-wrap gap-3 text-sm" data-testid="investigation-related">
          <h2 className="w-full font-serif text-2xl text-paper">Related Observability</h2>
          {(resolved?.related_links || []).map((link) => (
            <Link key={`${link.label}-${link.href}`} href={link.href}>
              {link.label}
            </Link>
          ))}
        </section>
      ) : null}
    </div>
  );
}
