"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentActivityWorkspaceResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

const TABS = ["Overview", "Memory", "Research", "Communication", "Contribution", "Impact"] as const;
const TIMELINE_FILTERS: { label: string; category?: string }[] = [
  { label: "All" },
  { label: "Lifecycle", category: "agent" },
  { label: "Memory", category: "memory" },
  { label: "Communication", category: "communication" },
  { label: "Conversation", category: "conversation" },
  { label: "Research", category: "research" },
  { label: "Decision", category: "decision" },
  { label: "Execution", category: "execution" },
  { label: "Model", category: "model" },
];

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
  return message || "Unable to load agent activity.";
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

export function AgentActivityWorkspace({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedEventId,
  viewState,
  origin,
  onSelectAgent,
  onSelectEvent,
  onSelectCategory,
  onRetry,
  onResetView,
  onClearSelection,
  loadActivity,
  onNavigate,
}: {
  projectId: string;
  runId: string;
  data: AgentActivityWorkspaceResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null) => void;
  onSelectCategory?: (category: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadActivity?: typeof api.getAgentActivityWorkspace;
  onNavigate?: (href: string) => void;
}) {
  const [liveData, setLiveData] = useState(data);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Overview");
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const [newCount, setNewCount] = useState(0);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadActivity) return;
    void loadActivity(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, liveTick, loadActivity]);

  const resolved = liveData ?? data;
  const total = (resolved?.agents || []).reduce((sum, row) => sum + (row.activity_count || 0), 0);
  useEffect(() => {
    if (seen.current == null) {
      seen.current = total;
      return;
    }
    if (total > seen.current) setNewCount(total - seen.current);
    seen.current = total;
  }, [total, liveTick]);

  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        { ...(viewState || {}), view: "activity", run: runId, agent: selectedAgentId, event: selectedEventId },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedEventId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="activity-loading">
        Loading agent activity…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="activity-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="activity-empty">
        No agent activity recorded for this run.
      </p>
    );
  }

  const run = resolved.run;
  const selected = resolved.selected;
  const identity = selected?.identity;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const category = viewState?.category;
  const timeline = (selected?.timeline || []).filter((item) => !category || item.category === category);
  const edges = resolved.collaboration.edges || [];
  const crumbs = [
    { label: "Project", href: `/workspace/${projectId}/observability` },
    { label: "Run", href: `/workspace/${projectId}/runs/${runId}/analytics` },
    {
      label: "Agent",
      href: buildObservabilityViewUrl(projectId, { view: "activity", run: runId, agent: selectedAgentId }),
    },
    selectedEventId
      ? {
          label: "Event",
          href: `/workspace/${projectId}/runs/${runId}/agents/replay?agent=${encodeURIComponent(selectedAgentId || "")}&event=${encodeURIComponent(selectedEventId)}`,
        }
      : null,
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <div className="space-y-8" data-testid="activity-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Activity Workspace</h2>
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
        <nav className="flex flex-wrap items-center gap-2 text-sm text-paper/70" data-testid="activity-operator-path" aria-label="Operator path">
          <Link href={`/workspace/${projectId}/runs/${runId}`} className="text-brass-400">
            Run
          </Link>
          <span className="text-paper/40">↓</span>
          <Link href={`/workspace/${projectId}/runs/${runId}/agents`} className="text-brass-400">
            Agents
          </Link>
          <span className="text-paper/40">↓</span>
          <span>Agent activity</span>
          <span className="text-paper/40">↓</span>
          <span>Research / Memory / Communication</span>
          <span className="text-paper/40">↓</span>
          <span>Contribution / Impact</span>
          <span className="text-paper/40">↓</span>
          <Link href={`/workspace/${projectId}/runs/${runId}`} className="text-brass-400">
            Final Run Result
          </Link>
        </nav>
        <div data-testid="activity-header">
          <p className="text-sm text-paper/70">
            {run.run_id} · {run.state}
          </p>
        </div>
        {liveBanner ? (
          <p className="text-sm text-paper/55" data-testid="activity-live">
            {liveBanner}
          </p>
        ) : null}
        {newCount > 0 ? (
          <p className="text-sm text-paper/70" data-testid="activity-new">
            {newCount} new activities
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
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Reset View" onClick={() => onResetView?.()}>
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
          <p className="text-sm text-paper/70" role="status" data-testid="activity-share-status">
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
              data-testid="activity-manual-url"
            />
          </label>
        ) : null}
      </header>

      <nav className="flex flex-wrap items-center gap-2 text-sm" data-testid="activity-breadcrumbs" aria-label="Activity">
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

      <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-3" data-testid="activity-agents">
          <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Agents</h3>
          {!resolved.agents.length ? (
            <p className="text-sm text-paper/55">{resolved.empty_agents || "No participating agents recorded for this run."}</p>
          ) : (
            <ul className="space-y-2">
              {resolved.agents.map((agent) => (
                <li key={agent.agent_id}>
                  <button
                    type="button"
                    className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                      selectedAgentId === agent.agent_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                    }`}
                    onClick={() => onSelectAgent(agent.agent_id)}
                  >
                    <p>{agent.agent_id}</p>
                    <p className="text-xs text-paper/45">{metric(agent.role)}</p>
                    <p className="text-xs text-paper/45">{metric(agent.viewpoint)}</p>
                    <p className="text-xs text-paper/45">Activity {agent.activity_count}</p>
                    <p className="text-xs text-paper/45">Communications {agent.communication_count}</p>
                    <p className="text-xs text-paper/45">Memory used {agent.memory_used}</p>
                    <p className="text-xs text-paper/45">Recorded contribution {agent.contribution_units}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        <div className="space-y-6 min-w-0" data-testid="activity-selected">
          {!identity ? (
            <p className="text-sm text-paper/55">Select an agent to inspect recorded activity.</p>
          ) : (
            <>
              <section>
                <h3 className="font-serif text-2xl text-paper">{identity.agent_id}</h3>
                <p className="text-sm text-paper/70">Role: {metric(identity.role)}</p>
                <p className="text-sm text-paper/70">Viewpoint: {metric(identity.viewpoint)}</p>
                <p className="text-sm text-paper/70">Memory Scope: {metric(identity.memory_scope)}</p>
              </section>
              <div className="flex flex-wrap gap-2" data-testid="activity-tabs">
                {TABS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={`rounded-full border px-3 py-1 text-sm ${tab === name ? "border-brass-500/50" : "border-white/15"}`}
                    onClick={() => setTab(name)}
                  >
                    {name}
                  </button>
                ))}
              </div>

              {tab === "Overview" ? (
                <div className="space-y-4">
                  <section className="rounded-2xl border border-white/10 p-4 space-y-2" data-testid="activity-identity">
                    <h3 className="font-serif text-xl text-paper">Identity</h3>
                    <dl className="grid gap-2 sm:grid-cols-2 text-sm">
                      {[
                        ["Agent ID", identity.agent_id],
                        ["Role", identity.role],
                        ["Viewpoint", identity.viewpoint],
                        ["Responsibilities", identity.responsibilities],
                        ["Model", selected.configuration.model],
                        ["Model identifier", selected.configuration.model_identifier],
                        ["Capabilities", selected.configuration.capabilities.length ? selected.configuration.capabilities.join(", ") : null],
                        ["Memory scope", identity.memory_scope],
                      ].map(([label, value]) => (
                        <div key={String(label)}>
                          <dt className="text-paper/45">{label}</dt>
                          <dd>{label === "Agent ID" ? String(value) : metric(value)}</dd>
                        </div>
                      ))}
                    </dl>
                    <div data-testid="activity-system-instructions">
                      <h4 className="text-sm text-paper">System Instructions</h4>
                      <p className="text-sm">{selected.configuration.prompt_status}</p>
                      <p className="text-sm text-paper/70">{resolved.prompt_note}</p>
                    </div>
                  </section>
                  <section className="rounded-2xl border border-white/10 p-4 space-y-2" data-testid="activity-current">
                    <h3 className="font-serif text-xl text-paper">Current activity</h3>
                    {selected.current_activity ? (
                      <button type="button" className="block w-full text-left text-sm" onClick={() => onSelectEvent(selected.current_activity?.event_id || null)}>
                        <p>{dateLabel(selected.current_activity.timestamp)}</p>
                        <p>{selected.current_activity.event_type}</p>
                        <p className="text-paper/45">{selected.current_activity.event_id}</p>
                      </button>
                    ) : (
                      <p className="text-sm text-paper/55">{selected.empty_activity || resolved.empty_activity}</p>
                    )}
                    <p className="text-xs text-paper/45">{resolved.event_note}</p>
                  </section>
                  <section className="rounded-2xl border border-white/10 p-4 space-y-2" data-testid="activity-contribution">
                    <h3 className="font-serif text-xl text-paper">Contribution</h3>
                    <p className="text-xs text-paper/45">{selected.contribution.label}</p>
                  <p className="text-sm">Contribution units: {metric(selected.contribution.units)}</p>
                  <p className="text-sm">
                    Contribution percentage:{" "}
                    {selected.contribution.percentage == null && selected.contribution.units == null
                      ? "Contribution unavailable"
                      : metric(selected.contribution.percentage)}
                  </p>
                    <p className="text-sm">Recorded decision influence: {metric(selected.contribution.decision_influence)}</p>
                  </section>
                  <section className="rounded-2xl border border-white/10 p-4 space-y-2" data-testid="activity-impact">
                    <h3 className="font-serif text-xl text-paper">Impact</h3>
                    <p className="text-xs text-paper/45">{selected.impact.label}</p>
                    <p className="text-sm">Findings: {metric(selected.impact.findings)}</p>
                    <p className="text-sm">Evidence references: {metric(selected.impact.evidence_refs)}</p>
                    <p className="text-sm">Proposals: {metric(selected.impact.proposals)}</p>
                    <p className="text-sm">Linked candidates: {metric(selected.impact.linked_candidates)}</p>
                    <p className="text-sm">Recorded decision influence: {metric(selected.impact.decision_influence)}</p>
                  </section>
                </div>
              ) : null}

              {tab === "Memory" ? (
                <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="activity-memory">
                  <h3 className="font-serif text-xl text-paper">Memory</h3>
                  <p className="text-sm">Stored memories: {metric(selected.memory.stored)}</p>
                  <p className="text-sm">Used memories: {metric(selected.memory.used)}</p>
                  <p className="text-sm">Retrieval count: {metric(selected.memory.retrieval_count)}</p>
                  <p className="text-xs text-paper/45">{resolved.memory_note}</p>
                  {!(selected.memory.records || []).length && !(selected.memory.retrievals || []).length ? (
                    <p className="text-sm text-paper/55">{selected.empty_memory || resolved.empty_memory}</p>
                  ) : null}
                  {(selected.memory.records || []).map((row) => (
                    <article key={row.memory_id || row.timestamp} className="rounded-xl border border-white/10 p-3 text-sm">
                      <p>{row.memory_id}</p>
                      <p className="text-paper/45">Scope: {metric(row.scope)}</p>
                      <p className="text-paper/45">Type: {metric(row.memory_type)}</p>
                      <p className="text-paper/45">Source: {metric(row.source_type)}</p>
                      <p className="text-paper/45">Time: {dateLabel(row.timestamp)}</p>
                    </article>
                  ))}
                </section>
              ) : null}

              {tab === "Research" ? (
                <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="activity-research">
                  <h3 className="font-serif text-xl text-paper">Research Activity</h3>
                  {!selected.research.length ? (
                    <p className="text-sm text-paper/55">{selected.empty_research || resolved.empty_research}</p>
                  ) : null}
                  {selected.research.map((row) => (
                    <article key={row.event_id || row.timestamp} className="rounded-xl border border-white/10 p-3 text-sm">
                      <p>{dateLabel(row.timestamp)}</p>
                      <p>{row.exploration_type || "Exploration"}</p>
                      <p>Evidence references: {metric(row.evidence_reference_count)}</p>
                      {row.candidate_id ? <p>Candidate ID: {row.candidate_id}</p> : null}
                    </article>
                  ))}
                  {selected.research.length &&
                  selected.research.every(
                    (row) => row.evidence_reference_count == null || row.evidence_reference_count === 0,
                  ) &&
                  !selected.research.some((row) => (row.evidence_references || []).length) ? (
                    <p className="text-sm text-paper/55">No recorded evidence references for this agent.</p>
                  ) : null}
                </section>
              ) : null}

              {tab === "Communication" ? (
                <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="activity-communication">
                  <h3 className="font-serif text-xl text-paper">Agent Communication</h3>
                  <p className="text-xs text-paper/45">{resolved.communication_note}</p>
                  {!selected.communications.peer_communication ? (
                    <p className="text-sm text-paper/55">{resolved.empty_graph}</p>
                  ) : null}
                  {selected.communications.items.map((item) => (
                    <article key={item.communication_id || item.related_event_id} className="rounded-xl border border-white/10 p-3 text-sm">
                      <p>{item.sender}</p>
                      <p className="text-paper/45">↓</p>
                      <p>{item.receiver}</p>
                      <p>Type: {metric(item.communication_type)}</p>
                      <p>Time: {dateLabel(item.timestamp)}</p>
                      <p>Communication ID: {item.communication_id}</p>
                    </article>
                  ))}
                </section>
              ) : null}

              {tab === "Contribution" ? (
                <section className="rounded-2xl border border-white/10 p-4 space-y-2" data-testid="activity-contribution-tab">
                  <h3 className="font-serif text-xl text-paper">Contribution</h3>
                  <p className="text-sm">Recorded contribution: {metric(selected.contribution.units)}</p>
                  <p className="text-sm">Contribution percentage: {metric(selected.contribution.percentage)}</p>
                </section>
              ) : null}

              {tab === "Impact" ? (
                <section className="rounded-2xl border border-white/10 p-4 space-y-2" data-testid="activity-impact-tab">
                  <h3 className="font-serif text-xl text-paper">Impact</h3>
                  <p className="text-sm">Findings: {metric(selected.impact.findings)}</p>
                  <p className="text-sm">Evidence references: {metric(selected.impact.evidence_refs)}</p>
                  <p className="text-sm">Proposals: {metric(selected.impact.proposals)}</p>
                  <p className="text-sm">Linked candidates: {metric(selected.impact.linked_candidates)}</p>
                  <p className="text-sm">Recorded decision influence: {metric(selected.impact.decision_influence)}</p>
                </section>
              ) : null}
            </>
          )}
        </div>
      </div>

      {resolved.selected_event ? (
        <section className="rounded-2xl border border-white/10 p-4 space-y-2" data-testid="activity-inspector">
          <h3 className="font-serif text-xl text-paper">Selected Event</h3>
          <p className="text-xs text-paper/45">{resolved.event_note}</p>
          <p className="text-sm">{resolved.selected_event.event_id}</p>
          <p className="text-sm">{resolved.selected_event.event_type}</p>
          <p className="text-sm">{resolved.selected_event.stage}</p>
          <p className="text-sm">{dateLabel(resolved.selected_event.timestamp)}</p>
          <p className="text-sm">{resolved.selected_event.status}</p>
          <p className="text-sm">{resolved.selected_event.source_kind}</p>
          <p className="text-sm">{resolved.selected_event.source_event_id}</p>
        </section>
      ) : null}

      <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="activity-timeline">
        <h3 className="font-serif text-xl text-paper">Live activity timeline</h3>
        <div className="flex flex-wrap gap-2">
          {TIMELINE_FILTERS.map((filter) => (
            <button
              key={filter.label}
              type="button"
              className={`rounded-full border px-3 py-1 text-xs ${category === filter.category || (!category && !filter.category) ? "border-brass-500/50" : "border-white/15"}`}
              onClick={() => onSelectCategory?.(filter.category || null)}
            >
              {filter.label}
            </button>
          ))}
        </div>
        {!timeline.length ? <p className="text-sm text-paper/55">{resolved.empty_activity}</p> : null}
        <ul className="space-y-2">
          {timeline.map((item) => (
            <li key={item.event_id}>
              <button type="button" className="w-full rounded-xl border border-white/10 px-3 py-2 text-left text-sm" onClick={() => onSelectEvent(item.event_id)}>
                <p>{dateLabel(item.timestamp)}</p>
                <p>
                  {item.event_type} · {item.category} · {item.title}
                </p>
                <p className="text-xs text-paper/45">
                  {item.stage} · {item.status} · {item.event_id}
                </p>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl border border-white/10 p-4 space-y-3" data-testid="activity-collaboration">
        <h3 className="font-serif text-xl text-paper">Agent collaboration</h3>
        {!edges.length ? <p className="text-sm text-paper/55">{resolved.empty_graph}</p> : null}
        <ul className="space-y-2">
          {edges.map((edge) => (
            <li key={`${edge.communication_id}-${edge.sender_agent_id}-${edge.receiver_agent_id}`}>
              <button
                type="button"
                className="w-full rounded-xl border border-white/10 px-3 py-2 text-left text-sm"
                onClick={() => onSelectEvent(edge.related_event_id)}
              >
                <p>
                  {edge.sender_agent_id} → {edge.receiver_agent_id}
                </p>
                <p className="text-xs text-paper/45">
                  {edge.communication_type} · {edge.communication_id}
                </p>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {(resolved.related_links || []).length ? (
        <section data-testid="activity-related">
          <h3 className="font-serif text-xl text-paper">Related Observability</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {resolved.related_links.map((link) => (
              <Link key={link.href} href={link.href} className="rounded-full border border-white/15 px-3 py-1 text-sm text-brass-400">
                {link.label}
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
