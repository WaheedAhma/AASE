"use client";

import { useMemo, useState } from "react";
import type { DiscussionItem, DiscussionResponse } from "@/lib/api";
import { isLiveRunState, type ConnectionStatus, type ObservatoryEvent } from "@/lib/observatory";
import {
  matchesDiscussionFilters,
  mergeDiscussionItems,
  observatoryToDiscussionItem,
} from "@/lib/discussion";

const TYPE_OPTIONS = [
  { id: "all", label: "All" },
  { id: "conversation", label: "Conversation" },
  { id: "communication", label: "Communication" },
  { id: "proposal", label: "Proposal" },
  { id: "critique", label: "Critique" },
  { id: "consensus", label: "Consensus" },
];

const STAGE_OPTIONS = [
  { id: "all", label: "All" },
  { id: "explore", label: "Explore" },
  { id: "meeting", label: "Meeting" },
  { id: "decision", label: "Decision" },
];

function clock(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function typeLabel(type: string): string {
  if (type === "consensus") return "Consensus";
  if (type === "communication") return "Communication";
  if (type === "proposal") return "Proposal";
  if (type === "critique") return "Critique";
  return "Conversation";
}

function recount(items: DiscussionItem[]) {
  const agents = new Set<string>();
  const summary = {
    event_count: items.length,
    participating_agents: 0,
    conversations: 0,
    communications: 0,
    proposals: 0,
    critiques: 0,
    consensus: 0,
  };
  const counts: Record<string, number> = {};
  for (const item of items) {
    if (item.sender_agent_id) {
      agents.add(item.sender_agent_id);
      counts[item.sender_agent_id] = (counts[item.sender_agent_id] ?? 0) + 1;
    }
    if (item.receiver_agent_id) agents.add(item.receiver_agent_id);
    if (item.type === "conversation") summary.conversations += 1;
    if (item.type === "communication") summary.communications += 1;
    if (item.type === "proposal") summary.proposals += 1;
    if (item.type === "critique") summary.critiques += 1;
    if (item.type === "consensus") summary.consensus += 1;
  }
  summary.participating_agents = agents.size;
  const participation = Object.entries(counts)
    .map(([agent_id, messages]) => ({ agent_id, messages }))
    .sort((a, b) => b.messages - a.messages || a.agent_id.localeCompare(b.agent_id));
  return { summary, participation };
}

export function DiscussionObservatory({
  data,
  liveEvents = [],
  runState,
  connection = "idle",
  initialAgent = "all",
  loading = false,
  error = null,
  onRetry,
}: {
  data: DiscussionResponse | null;
  liveEvents?: ObservatoryEvent[];
  runState?: string;
  connection?: ConnectionStatus;
  initialAgent?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}) {
  const [agent, setAgent] = useState(initialAgent || "all");
  const [type, setType] = useState("all");
  const [stage, setStage] = useState("all");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const liveItems = useMemo(
    () =>
      liveEvents
        .map(observatoryToDiscussionItem)
        .filter((item): item is DiscussionItem => item != null),
    [liveEvents],
  );
  const merged = useMemo(() => mergeDiscussionItems(data?.items ?? [], liveItems), [data, liveItems]);
  const { summary, participation } = useMemo(() => recount(merged), [merged]);
  const agentOptions = useMemo(() => {
    const ids = new Set<string>();
    for (const item of merged) {
      if (item.sender_agent_id) ids.add(item.sender_agent_id);
      if (item.receiver_agent_id) ids.add(item.receiver_agent_id);
    }
    if (initialAgent && initialAgent !== "all") ids.add(initialAgent);
    return ["all", ...[...ids].sort()];
  }, [merged, initialAgent]);
  const visible = useMemo(
    () => merged.filter((item) => matchesDiscussionFilters(item, { agent, type, stage, query })),
    [merged, agent, type, stage, query],
  );
  const live = isLiveRunState(runState);
  const hasQuery = query.trim().length > 0;

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="discussion-loading">
        Loading discussion…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="discussion-error">
        <p className="text-sm text-clay">{error}</p>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="rounded-full border border-white/15 px-4 py-1 text-sm text-paper/80"
          >
            Retry
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="discussion-observatory">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl text-paper">Agent discussion</h2>
          <p className="mt-1 text-sm text-paper/60">
            What agents said to each other on this run. Meeting turns, MessageBus notes, proposals,
            and critiques — not hidden reasoning.
          </p>
        </div>
        {live ? (
          <p className="text-xs uppercase tracking-[0.14em] text-sage" data-testid="discussion-live">
            ● Live
          </p>
        ) : (
          <p className="text-xs uppercase tracking-[0.14em] text-paper/45" data-testid="discussion-historical">
            Run completed
          </p>
        )}
      </div>
      {connection === "interrupted" ? (
        <p className="text-xs text-brass-400">Live updates interrupted. Showing recorded discussion.</p>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 p-4 text-sm sm:grid-cols-4" data-testid="discussion-summary">
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Events</dt>
          <dd>{summary.event_count}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Agents</dt>
          <dd>{summary.participating_agents}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Conversations</dt>
          <dd>{summary.conversations}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Communications</dt>
          <dd>{summary.communications}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Proposals</dt>
          <dd>{summary.proposals}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Critiques</dt>
          <dd>{summary.critiques}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Consensus</dt>
          <dd>{summary.consensus}</dd>
        </div>
      </dl>

      <section className="rounded-2xl border border-white/10 p-4" data-testid="discussion-participation">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Agent participation</h3>
        <p className="mt-1 text-xs text-paper/45">Message counts only — not quality or intelligence.</p>
        {participation.length ? (
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-paper/45">
                <th className="font-normal">Agent</th>
                <th className="font-normal">Messages</th>
              </tr>
            </thead>
            <tbody>
              {participation.map((row) => (
                <tr key={row.agent_id}>
                  <td className="py-1 text-paper">{row.agent_id}</td>
                  <td className="py-1 text-paper/70">{row.messages}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="mt-2 text-sm text-paper/55">No participation recorded.</p>
        )}
      </section>

      <div className="flex flex-wrap gap-3" data-testid="discussion-filters">
        <label className="text-xs text-paper/60">
          Agent
          <select
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1 text-sm text-paper"
            data-testid="discussion-agent-filter"
            value={agent}
            onChange={(event) => setAgent(event.target.value)}
          >
            {agentOptions.map((id) => (
              <option key={id} value={id}>
                {id === "all" ? "All agents" : id}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-paper/60">
          Type
          <select
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1 text-sm text-paper"
            data-testid="discussion-type-filter"
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            {TYPE_OPTIONS.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-paper/60">
          Stage
          <select
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1 text-sm text-paper"
            data-testid="discussion-stage-filter"
            value={stage}
            onChange={(event) => setStage(event.target.value)}
          >
            {STAGE_OPTIONS.map((row) => (
              <option key={row.id} value={row.id}>
                {row.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-paper/60">
          Search
          <input
            className="ml-2 rounded-md border border-white/15 bg-ink-900 px-2 py-1 text-sm text-paper"
            data-testid="discussion-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Visible messages"
          />
        </label>
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-paper/55" data-testid="discussion-empty">
          {hasQuery
            ? "No discussion messages match this search."
            : "No agent discussion has been recorded for this run yet."}
        </p>
      ) : (
        <ol className="space-y-0" data-testid="discussion-timeline">
          {visible.map((item, index) => {
            const toTeam = item.type === "conversation" || item.type === "consensus";
            const target = toTeam ? "Team" : item.receiver_agent_id || "—";
            const open = openId === item.event_id;
            return (
              <li key={item.event_id} className="pb-1" data-testid="discussion-item">
                <article className="rounded-2xl border border-white/10 bg-ink-900/50 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-paper">{item.sender_agent_id ?? "unknown"}</p>
                    <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-paper/55">
                      {typeLabel(item.type)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-paper/50">{item.sender_role ?? "role unlisted"}</p>
                  <p className="mt-2 text-xs text-paper/45" data-testid="discussion-direction">
                    {item.sender_agent_id ?? "—"}
                    <span className="mx-1">→</span>
                    {target}
                  </p>
                  {item.message ? (
                    <p className="mt-3 text-sm leading-relaxed text-paper/85">“{item.message}”</p>
                  ) : (
                    <p className="mt-3 text-sm text-paper/45">Not available for this run.</p>
                  )}
                  <p className="mt-2 text-[11px] text-paper/40">{clock(item.timestamp)}</p>
                  <button
                    type="button"
                    className="mt-3 text-xs text-sage underline"
                    onClick={() => setOpenId(open ? null : item.event_id)}
                  >
                    {open ? "Hide details" : "View details"}
                  </button>
                  {open ? (
                    <dl className="mt-3 grid gap-1 text-xs text-paper/60" data-testid="discussion-details">
                      <div>Timestamp: {clock(item.timestamp)}</div>
                      <div>Event type: {item.type}</div>
                      <div>Stage: {item.stage ?? "—"}</div>
                      <div>Sender: {item.sender_agent_id ?? "—"}</div>
                      <div>Receiver: {target}</div>
                      <div>Round: {item.round ?? "—"}</div>
                      <div>Related event: {item.related_event_id ?? "—"}</div>
                    </dl>
                  ) : null}
                </article>
                {index < visible.length - 1 ? (
                  <p className="py-2 text-center text-paper/30" aria-hidden>
                    ↓
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
