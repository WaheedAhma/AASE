"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type AgentProfileResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available for this run";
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
  if (raw.includes("agent not found")) return "Agent not found.";
  if (raw.includes("event not found")) return "Event not found for this agent.";
  return message || "Unable to load agent profile.";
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

export function AgentProfile({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedEventId,
  viewState,
  origin,
  onSelectEvent,
  onRetry,
  onResetView,
  onBackToTransparency,
  loadProfile,
  onNavigate,
}: {
  projectId: string;
  runId: string;
  data: AgentProfileResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedEventId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectEvent: (eventId: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onBackToTransparency?: () => void;
  loadProfile?: typeof api.getAgentProfile;
  onNavigate?: (href: string) => void;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const agentId = data?.identity.agent_id || viewState?.agent;

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !agentId || !loadProfile) return;
    void loadProfile(projectId, runId, agentId)
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, agentId, liveTick, loadProfile]);

  const resolved = liveData ?? data;
  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        { ...(viewState || {}), view: "profile", run: runId, agent: agentId, event: selectedEventId },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [agentId, origin, projectId, runId, selectedEventId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="profile-loading">
        Loading agent profile…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="profile-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="profile-empty">
        Select an agent to inspect its recorded profile.
      </p>
    );
  }

  const run = resolved.run;
  const identity = resolved.identity;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const crumbs = [
    { label: "Project", href: `/workspace/${projectId}/observability` },
    { label: "Run", href: `/workspace/${projectId}/runs/${runId}/analytics` },
    {
      label: "Agent",
      href: buildObservabilityViewUrl(projectId, { view: "profile", run: runId, agent: identity.agent_id }),
    },
    selectedEventId
      ? {
          label: "Event",
          href: `/workspace/${projectId}/runs/${runId}/agents/replay?agent=${encodeURIComponent(identity.agent_id)}`,
        }
      : null,
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <div className="space-y-8" data-testid="profile-panel">
      <header className="space-y-3">
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
        <div data-testid="profile-header">
          <p className="font-serif text-2xl text-paper">{identity.agent_id}</p>
          <p className="text-sm text-paper/70">{metric(identity.role)}</p>
          <p className="text-sm text-paper/70">{metric(identity.viewpoint)}</p>
          <p className="text-xs text-paper/45">
            {run.run_id} · {run.live ? "● Live" : run.state}
          </p>
        </div>
        {liveBanner ? (
          <p className="text-sm text-paper/55" data-testid="profile-live">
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
            aria-label="Back to Agent Transparency"
            onClick={() => onBackToTransparency?.()}
          >
            Back to Agent Transparency
          </button>
        </div>
        {shareStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="profile-share-status">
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
              data-testid="profile-manual-url"
            />
          </label>
        ) : null}
      </header>

      <nav className="flex flex-wrap items-center gap-2 text-sm" data-testid="profile-breadcrumbs" aria-label="Profile">
        {crumbs.map((crumb, index) => (
          <span key={crumb.label} className="flex items-center gap-2">
            {index > 0 ? <span className="text-paper/40">→</span> : null}
            <Link
              href={crumb.href}
              className="text-brass-400"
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

      <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="profile-identity">
        <h2 className="font-serif text-xl text-paper">Agent Identity</h2>
        <dl className="grid gap-2 sm:grid-cols-2 text-sm">
          {[
            ["Agent ID", identity.agent_id],
            ["Role", identity.role],
            ["Viewpoint", identity.viewpoint],
            ["Responsibilities", identity.responsibilities],
            ["Status", identity.status],
            ["Memory scope", identity.memory_scope],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-paper/45">{label}</dt>
              <dd>{label === "Agent ID" ? String(value) : metric(value)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="profile-configuration">
        <h2 className="font-serif text-xl text-paper">Configuration</h2>
        <dl className="grid gap-2 sm:grid-cols-2 text-sm">
          {[
            ["Model", resolved.configuration.model],
            ["Provider", resolved.configuration.provider],
            ["Model identifier", resolved.configuration.model_identifier],
            ["Configuration status", resolved.configuration.configuration_status],
            ["Memory scope", resolved.configuration.memory_scope],
            ["Capabilities", resolved.configuration.capabilities.length ? resolved.configuration.capabilities.join(", ") : null],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-paper/45">{label}</dt>
              <dd>{label === "Configuration status" ? String(value) : metric(value)}</dd>
            </div>
          ))}
        </dl>
        <div data-testid="profile-system-instructions">
          <h3 className="text-sm text-paper">System Instructions</h3>
          <p className="text-sm">{resolved.configuration.prompt_status}</p>
          <p className="text-sm text-paper/70">{resolved.prompt_note}</p>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="profile-activity">
        <h2 className="font-serif text-xl text-paper">Recorded Activity</h2>
        <dl className="grid gap-2 sm:grid-cols-3 text-sm">
          {[
            ["Activity", resolved.activity.activity_count],
            ["Communications", resolved.activity.communications_sent + resolved.activity.communications_received],
            ["Memory stored", resolved.activity.memory_stored],
            ["Memory used", resolved.activity.memory_used],
            ["Model calls", resolved.activity.model_calls],
            ["Execution", resolved.activity.execution_count],
            ["Evidence references", resolved.activity.evidence_refs],
            ["Proposals", resolved.activity.proposal_count],
            ["Critiques", resolved.activity.critique_count],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-paper/45">{label}</dt>
              <dd>{metric(value as number | null)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="profile-contribution">
        <h2 className="font-serif text-xl text-paper">Contribution</h2>
        <p className="text-xs text-paper/45">{resolved.contribution_note}</p>
        <dl className="grid gap-2 sm:grid-cols-3 text-sm">
          <div>
            <dt className="text-paper/45">Contribution units</dt>
            <dd>{metric(resolved.contribution.units)}</dd>
          </div>
          <div>
            <dt className="text-paper/45">Contribution percentage</dt>
            <dd>{metric(resolved.contribution.percentage)}</dd>
          </div>
          <div>
            <dt className="text-paper/45">Decision influence</dt>
            <dd>{metric(resolved.contribution.decision_influence)}</dd>
          </div>
        </dl>
      </section>

      <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="profile-impact">
        <h2 className="font-serif text-xl text-paper">Impact</h2>
        <p className="text-xs text-paper/45">{resolved.impact_note}</p>
        <dl className="grid gap-2 sm:grid-cols-3 text-sm">
          {[
            ["Findings", resolved.impact.findings],
            ["Evidence", resolved.impact.evidence_refs],
            ["Proposals", resolved.impact.proposals],
            ["Linked candidates", resolved.impact.linked_candidates],
            ["Decision influence", resolved.impact.decision_influence],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-paper/45">{label}</dt>
              <dd>{metric(value as number | boolean | null)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="profile-memory">
        <h2 className="font-serif text-xl text-paper">Memory</h2>
        <dl className="grid gap-2 sm:grid-cols-3 text-sm">
          <div>
            <dt className="text-paper/45">Memory scope</dt>
            <dd>{metric(resolved.memory.memory_scope)}</dd>
          </div>
          <div>
            <dt className="text-paper/45">Memory stored</dt>
            <dd>{metric(resolved.memory.stored)}</dd>
          </div>
          <div>
            <dt className="text-paper/45">Memory used</dt>
            <dd>{metric(resolved.memory.used)}</dd>
          </div>
          <div>
            <dt className="text-paper/45">Retrieval count</dt>
            <dd>{metric(resolved.memory.retrieval_count)}</dd>
          </div>
        </dl>
        {resolved.memory.memory_ids.length ? (
          <p className="text-xs text-paper/45">Related memory IDs: {resolved.memory.memory_ids.join(", ")}</p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="profile-communications">
        <h2 className="font-serif text-xl text-paper">Communications</h2>
        <dl className="grid gap-2 sm:grid-cols-3 text-sm">
          <div>
            <dt className="text-paper/45">Sent</dt>
            <dd>{metric(resolved.communications.sent)}</dd>
          </div>
          <div>
            <dt className="text-paper/45">Received</dt>
            <dd>{metric(resolved.communications.received)}</dd>
          </div>
          <div>
            <dt className="text-paper/45">Total</dt>
            <dd>{metric(resolved.communications.total)}</dd>
          </div>
        </dl>
        {resolved.communications.communication_ids.length ? (
          <p className="text-xs text-paper/45">
            Related communication IDs: {resolved.communications.communication_ids.join(", ")}
          </p>
        ) : null}
        {!resolved.communications.peer_communication ? (
          <p className="text-xs text-paper/45">No recorded agent-to-agent communication.</p>
        ) : null}
      </section>

      {resolved.event ? (
        <section className="rounded-2xl border border-white/10 p-4 space-y-2" data-testid="profile-event">
          <h2 className="font-serif text-xl text-paper">Selected Event</h2>
          <p className="text-xs text-paper/45">{resolved.event_note}</p>
          <dl className="grid gap-2 sm:grid-cols-2 text-sm">
            <div>
              <dt className="text-paper/45">Event id</dt>
              <dd>{resolved.event.event_id}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Event type</dt>
              <dd>{resolved.event.type}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Stage</dt>
              <dd>{metric(resolved.event.stage)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Timestamp</dt>
              <dd>{dateLabel(resolved.event.timestamp)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Status</dt>
              <dd>{metric(resolved.event.status)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Category</dt>
              <dd>{metric(resolved.event.category)}</dd>
            </div>
          </dl>
        </section>
      ) : null}

      {resolved.timeline.length ? (
        <section data-testid="profile-timeline">
          <h2 className="font-serif text-xl text-paper">Timeline</h2>
          <ol className="mt-3 space-y-2 text-sm">
            {resolved.timeline.map((item) => (
              <li key={item.event_id || `${item.timestamp}-${item.title}`}>
                <button
                  type="button"
                  className={`w-full rounded-lg border px-3 py-2 text-left hover:border-brass-500/40 ${
                    selectedEventId === item.event_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                  }`}
                  onClick={() => item.event_id && onSelectEvent(item.event_id)}
                >
                  {dateLabel(item.timestamp)} {item.title || item.type}
                  <span className="block text-xs text-paper/45">
                    {item.category} · {item.stage} · {item.status} · {item.event_id}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {resolved.related_links.length ? (
        <section className="flex flex-wrap gap-3 text-sm" data-testid="profile-related">
          <h2 className="w-full font-serif text-xl text-paper">Related Observability</h2>
          {resolved.related_links.map((link) => (
            <Link key={`${link.label}-${link.href}`} href={link.href}>
              {link.label}
            </Link>
          ))}
        </section>
      ) : null}
    </div>
  );
}
