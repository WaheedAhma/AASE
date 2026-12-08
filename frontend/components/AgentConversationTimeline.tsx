"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentConversationTimelineResponse, type ConversationTimelineItem } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

const FILTERS: { id: string; label: string }[] = [
  { id: "", label: "All" },
  { id: "agent_activity", label: "Agent Activity" },
  { id: "research", label: "Research" },
  { id: "memory", label: "Memory" },
  { id: "communication", label: "Communication" },
  { id: "conversation", label: "Conversation" },
  { id: "proposal", label: "Proposal" },
  { id: "critique", label: "Critique" },
  { id: "decision", label: "Decision" },
  { id: "result", label: "Result" },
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

function timeLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString();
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
  return message || "Unable to load agent conversation timeline.";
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

function partyLabel(id: string | null | undefined): string | null {
  if (!id) return null;
  if (id === "orchestrator") return "Orchestrator";
  return id;
}

function sourceLine(item: ConversationTimelineItem): string {
  if (item.category === "conversation") return "Agent discussion";
  const sender = partyLabel(item.sender_agent_id);
  const receiver = partyLabel(item.receiver_agent_id);
  if (sender && receiver) return `${sender} → ${receiver}`;
  return item.role || item.agent_id || item.source_kind || "Recorded source";
}

function matchesSearch(item: ConversationTimelineItem, query: string): boolean {
  if (!query) return true;
  const hay = [item.id, item.source_event_id, item.agent_id, item.category, item.type, item.stage]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(query.toLowerCase());
}

export function AgentConversationTimeline({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedEventId,
  selectedCategory,
  viewState,
  origin,
  onSelectAgent,
  onSelectEvent,
  onSelectCategory,
  onRetry,
  onResetView,
  onClearSelection,
  loadTimeline,
}: {
  projectId: string;
  runId: string;
  data: AgentConversationTimelineResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  selectedCategory?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onSelectCategory?: (category: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadTimeline?: typeof api.getAgentConversationTimeline;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadTimeline) return;
    void loadTimeline(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      category: selectedCategory || undefined,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [
    projectId,
    runId,
    selectedAgentId,
    selectedEventId,
    selectedCategory,
    liveTick,
    loadTimeline,
    viewState?.from,
    viewState?.to,
    viewState?.limit,
  ]);

  const resolved = liveData ?? data;
  const total = resolved?.total ?? (resolved?.timeline || []).length;
  useEffect(() => {
    if (seen.current == null) {
      seen.current = total;
      return;
    }
    seen.current = total;
  }, [total, liveTick]);

  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        {
          ...(viewState || {}),
          view: "conversation_timeline",
          run: runId,
          agent: selectedAgentId,
          event: selectedEventId,
          category: selectedCategory,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedEventId, selectedCategory, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="timeline-loading">
        Loading agent conversation timeline…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="timeline-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="timeline-empty">
        No recorded activity for this selection.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const selected = resolved.selected_agent || resolved.agents.find((row) => row.agent_id === selectedAgentId) || null;
  const inspected =
    resolved.selected_event ||
    resolved.timeline.find((row) => row.source_event_id === selectedEventId || row.id === selectedEventId) ||
    null;
  const visible = resolved.timeline.filter((item) => matchesSearch(item, search));
  const present = new Set(resolved.categories || []);
  const emptyCopy =
    selectedCategory === "communication"
      ? resolved.empty_communication || "No recorded agent communication."
      : resolved.empty_state || resolved.empty || "No recorded activity for this selection.";
  const crumbs = [
    { label: "Project", href: `/workspace/${projectId}/observability` },
    { label: "Run", href: `/workspace/${projectId}/runs/${runId}` },
    { label: "Agents", href: `/workspace/${projectId}/runs/${runId}/agents` },
    {
      label: "Conversation Timeline",
      href: buildObservabilityViewUrl(projectId, {
        view: "conversation_timeline",
        run: runId,
        agent: selectedAgentId,
      }),
    },
  ];
  const agentBase = `/workspace/${projectId}/runs/${runId}/agents`;
  const agentQuery = selectedAgentId ? `?agent=${encodeURIComponent(selectedAgentId)}` : "";
  const agentLinks = selectedAgentId
    ? [
        { label: "Agent Profile", href: `${agentBase}/profile${agentQuery}` },
        { label: "Agent Activity", href: `${agentBase}/activity${agentQuery}` },
        { label: "Agent Transparency", href: `${agentBase}/transparency${agentQuery}` },
        { label: "Agent Collaboration", href: `${agentBase}/collaboration${agentQuery}` },
        { label: "Agent Replay", href: `${agentBase}/replay${agentQuery}` },
        { label: "Agent Trace", href: `${agentBase}${agentQuery}#agent-trace` },
        { label: "Agent Memory", href: `${agentBase}/memory${agentQuery}` },
        { label: "Agent Performance", href: `${agentBase}/performance${agentQuery}` },
        { label: "Agent Decision", href: `${agentBase}/decision${agentQuery}` },
        { label: "Agent Evidence & Data", href: `${agentBase}/evidence${agentQuery}` },
        { label: "Agent Contribution", href: `${agentBase}${agentQuery}#agent-contribution` },
        { label: "Agent Impact", href: `${agentBase}${agentQuery}#agent-impact` },
      ]
    : [];

  return (
    <div className="space-y-8" data-testid="timeline-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Conversation Timeline</h2>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70">State: {run.state}</p>
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="timeline-live">
            {liveBanner}
          </p>
        ) : null}
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Share View"
            onClick={() => {
              void copyText(shareHref).then((ok) => {
                if (ok) {
                  setShareStatus("View link copied");
                  setManualUrl(null);
                } else {
                  setShareStatus("Unable to copy view link");
                  setManualUrl(shareHref);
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
          <p className="text-sm text-paper/70" role="status" data-testid="timeline-share-status">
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
              data-testid="timeline-manual-url"
            />
          </label>
        ) : null}
      </header>

      <nav className="flex flex-wrap items-center gap-2 text-sm" data-testid="timeline-breadcrumbs" aria-label="Conversation Timeline">
        {crumbs.map((crumb, index) => (
          <span key={crumb.label} className="flex items-center gap-2">
            {index > 0 ? <span className="text-paper/40">→</span> : null}
            <Link href={crumb.href} className="text-brass-400">
              {crumb.label}
            </Link>
          </span>
        ))}
      </nav>

      <section className="space-y-3" data-testid="timeline-agents">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Agents</h3>
        {!resolved.agents.length ? (
          <p className="text-sm text-paper/55">{resolved.empty_agents}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {resolved.agents.map((agent) => (
              <button
                key={agent.agent_id}
                type="button"
                className={`rounded-xl border px-3 py-3 text-left text-sm ${
                  selectedAgentId === agent.agent_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                }`}
                onClick={() => onSelectAgent(agent.agent_id)}
              >
                <p>{agent.agent_id}</p>
                <p className="text-xs text-paper/45">{metric(agent.role)}</p>
                <p className="text-xs text-paper/45">{metric(agent.viewpoint)}</p>
                <p className="text-xs text-paper/45">{agent.activity_count} activities</p>
                <p className="text-xs text-paper/45">{agent.communication_count} communications</p>
                <p className="text-xs text-paper/45">{agent.memory_stored} memory activity</p>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3" data-testid="timeline-filters">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Conversation filter</h3>
        <div className="flex flex-wrap gap-2">
          {FILTERS.filter((row) => !row.id || present.has(row.id) || selectedCategory === row.id).map((row) => (
            <button
              key={row.label}
              type="button"
              className={`rounded-full border px-3 py-1 text-sm ${
                (selectedCategory || "") === row.id ? "border-brass-500/50 bg-white/5" : "border-white/15"
              }`}
              onClick={() => onSelectCategory?.(row.id || null)}
            >
              {row.label}
            </button>
          ))}
        </div>
        <label className="block text-sm text-paper/70">
          Search metadata
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 px-3 py-2 text-sm"
            aria-label="Search timeline metadata"
            placeholder="Event id, agent id, category, type, stage"
          />
        </label>
      </section>

      <section className="space-y-3" data-testid="timeline-list">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Timeline</h3>
        {!visible.length ? (
          <p className="text-sm text-paper/55">{emptyCopy}</p>
        ) : (
          <ol className="relative space-y-4 border-l border-white/10 pl-6">
            {visible.map((item) => {
              const selectedItem = item.source_event_id === selectedEventId || item.id === selectedEventId;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`w-full rounded-xl border px-3 py-3 text-left text-sm ${
                      selectedItem ? "border-brass-500/50 bg-white/5" : "border-white/10"
                    }`}
                    onClick={() => onSelectEvent(item.source_event_id || item.id, item.agent_id)}
                  >
                    <p className="text-xs text-paper/45">{timeLabel(item.timestamp)}</p>
                    <p>{sourceLine(item)}</p>
                    <p className="text-xs uppercase tracking-[0.12em] text-brass-400">{item.category}</p>
                    <p>{item.title}</p>
                    <p className="text-xs text-paper/45">Stage: {metric(item.stage)}</p>
                    <p className="text-xs text-paper/45">Status: {metric(item.status)}</p>
                    {item.category === "research" ? (
                      <p className="text-xs text-paper/45">Evidence references: {metric(item.evidence_reference_count)}</p>
                    ) : null}
                    {item.category === "communication" && item.communication_type ? (
                      <p className="text-xs text-paper/45">Type: {item.communication_type}</p>
                    ) : null}
                    {item.category === "memory" && item.related_memory_id ? (
                      <p className="text-xs text-paper/45">Memory: {item.related_memory_id}</p>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {resolved.has_final_result ? (
          <div className="rounded-xl border border-white/10 p-4" data-testid="timeline-final-result">
            <h4 className="font-serif text-lg text-paper">Final Run Result</h4>
            <Link href={`/workspace/${projectId}/runs/${runId}`} className="text-sm text-brass-400">
              View Final Result
            </Link>
          </div>
        ) : null}
      </section>

      {selected ? (
        <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="timeline-agent-detail">
          <h3 className="font-serif text-xl text-paper">Selected agent</h3>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-paper/45">Role</dt>
              <dd>{metric(selected.role)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Viewpoint</dt>
              <dd>{metric(selected.viewpoint)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Activity</dt>
              <dd>{metric(selected.activity_count)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Communications</dt>
              <dd>{metric(selected.communication_count)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Memory stored</dt>
              <dd>{metric(selected.memory_stored)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Memory used</dt>
              <dd>{metric(selected.memory_used)}</dd>
            </div>
          </dl>
          <p className="text-sm text-paper/70">{resolved.memory_note}</p>
          <ul className="flex flex-wrap gap-2 text-sm">
            {agentLinks.map((link) => (
              <li key={link.label}>
                <Link href={link.href} className="rounded-full border border-white/15 px-3 py-1 text-brass-400">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="timeline-inspector">
        <h3 className="font-serif text-xl text-paper">Event inspector</h3>
        {inspected ? (
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-paper/45">Event ID</dt>
              <dd>{metric(inspected.source_event_id || inspected.id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Event type</dt>
              <dd>{metric(inspected.type)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Category</dt>
              <dd>{metric(inspected.category)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Stage</dt>
              <dd>{metric(inspected.stage)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Timestamp</dt>
              <dd>{dateLabel(inspected.timestamp)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Status</dt>
              <dd>{metric(inspected.status)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Agent</dt>
              <dd>{metric(inspected.agent_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Source kind</dt>
              <dd>{metric(inspected.source_kind)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Related agent</dt>
              <dd>{metric(inspected.related_agent_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Related event</dt>
              <dd>{metric(inspected.related_event_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Communication</dt>
              <dd>{metric(inspected.communication_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Memory</dt>
              <dd>{metric(inspected.related_memory_id)}</dd>
            </div>
            <div>
              <dt className="text-paper/45">Candidate</dt>
              <dd>{metric(inspected.related_candidate_id)}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-paper/55">Select a timeline event to inspect observable metadata.</p>
        )}
        <p className="text-sm text-paper/70">{resolved.event_note}</p>
        <p className="text-sm text-paper/70">{resolved.communication_note}</p>
        <p className="text-sm text-paper/70">{resolved.evidence_note}</p>
      </section>

      <section className="space-y-2" data-testid="timeline-related">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related context</h3>
        <ul className="flex flex-wrap gap-2 text-sm">
          {(resolved.related_links || []).map((link) => (
            <li key={`${link.label}-${link.href}`}>
              <Link href={link.href} className="rounded-full border border-white/15 px-3 py-1 text-brass-400">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
