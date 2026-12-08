"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentReplayItem, type AgentReplayResponse } from "@/lib/api";
import type { ConnectionStatus, ObservatoryEvent } from "@/lib/observatory";
import { isLiveRunState } from "@/lib/observatory";
import {
  REPLAY_CATEGORIES,
  filterReplayItems,
  firstEventForStage,
  mergeReplayTimeline,
  observatoryToReplayItem,
  replayActivityCounts,
  replayKey,
  safeReplayDetails,
  sortReplayItems,
  summarizeReplay,
} from "@/lib/replay";

const EVENT_FILTERS = [
  "all",
  "agent_started",
  "memory_retrieval",
  "context_pack",
  "exploration",
  "communication",
  "conversation",
  "proposal",
  "critique",
  "execution",
  "model_call",
  "agent_completed",
  "agent_failed",
] as const;

const STAGE_FILTERS = ["all", "explore", "meeting", "decision", "synthesis"] as const;
const JUMP_STAGES = ["explore", "meeting", "decision", "synthesis"] as const;
const CATEGORY_LABEL: Record<(typeof REPLAY_CATEGORIES)[number], string> = {
  all: "All",
  lifecycle: "Lifecycle",
  memory: "Memory",
  communication: "Communication",
  conversation: "Conversation",
  research: "Research",
  decision: "Decision",
  execution: "Execution",
  model: "Model",
};

function formatClock(value: string | null): string {
  if (!value) return "Not available";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString();
}

function formatStamp(value: string | null): string {
  if (!value) return "Not available";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function glyph(type: string): string {
  if (type === "agent_started") return "●";
  if (type === "memory_retrieval") return "◌";
  if (type === "exploration" || type === "context_pack") return "◆";
  if (type === "communication_sent") return "→";
  if (type === "communication_received") return "←";
  if (type === "execution") return "◉";
  if (type === "agent_completed") return "✓";
  if (type === "agent_failed") return "✕";
  return "•";
}

function durationLabel(item: AgentReplayItem): string | null {
  const raw = item.metadata.duration_ms;
  if (typeof raw !== "number") return null;
  return `${(raw / 1000).toFixed(2)}s`;
}

function relatedString(value: unknown): string | null {
  if (typeof value === "string" && value) return value;
  if (Array.isArray(value) && value.length) return value.map(String).join(", ");
  return null;
}

export function AgentReplayPanel({
  runId,
  agentId,
  projectId,
  liveEvents = [],
  runState,
  connection,
  liveTick,
  communicationsHref,
  discussionHref,
  evidenceHref,
  candidatesHref,
  loadReplay = api.getAgentReplay,
  onReveal,
  initialEventId,
  onEventIdChange,
}: {
  runId?: string;
  agentId: string;
  projectId?: string;
  liveEvents?: ObservatoryEvent[];
  runState?: string;
  connection?: ConnectionStatus;
  liveTick?: number;
  communicationsHref?: string;
  discussionHref?: string;
  evidenceHref?: string;
  candidatesHref?: string;
  loadReplay?: typeof api.getAgentReplay;
  onReveal?: (section: string) => void;
  initialEventId?: string;
  onEventIdChange?: (eventId: string | null) => void;
}) {
  const [data, setData] = useState<AgentReplayResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(runId));
  const [error, setError] = useState<string | null>(null);
  const [eventType, setEventType] = useState<string>("all");
  const [stage, setStage] = useState<string>("all");
  const [category, setCategory] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [reverse, setReverse] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(initialEventId || null);
  const selectedNode = useRef<HTMLLIElement | null>(null);
  const inspectingOlder = useRef(false);

  const load = useCallback((opts?: { silent?: boolean }) => {
    if (!runId) {
      setLoading(false);
      setData(null);
      return;
    }
    if (!opts?.silent) {
      setLoading(true);
      setError(null);
    }
    void loadReplay(runId, agentId, { limit: 1000 })
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch(() => {
        if (opts?.silent) return;
        setError("Unable to load replay.");
        setData(null);
        setLoading(false);
      });
  }, [runId, agentId, loadReplay]);

  useEffect(() => {
    load();
  }, [load, runState]);

  useEffect(() => {
    if (!liveTick) return;
    load({ silent: true });
  }, [liveTick, load]);

  useEffect(() => {
    setSelectedId(initialEventId || null);
  }, [initialEventId]);

  const liveItems = useMemo(
    () =>
      liveEvents
        .map((event) => observatoryToReplayItem(event, agentId))
        .filter((item): item is AgentReplayItem => item != null),
    [liveEvents, agentId],
  );
  const merged = useMemo(
    () => mergeReplayTimeline(data?.timeline ?? [], liveItems),
    [data, liveItems],
  );
  const chrono = useMemo(() => sortReplayItems(merged, false), [merged]);
  const summary = useMemo(() => (merged.length ? summarizeReplay(merged) : data?.summary), [merged, data]);
  const counts = useMemo(() => replayActivityCounts(merged), [merged]);
  const visible = useMemo(() => {
    const filtered = filterReplayItems(merged, { eventType, stage, search, category });
    return sortReplayItems(filtered, reverse);
  }, [merged, eventType, stage, search, category, reverse]);
  const live = isLiveRunState(runState ?? data?.run_state);
  const terminal = Boolean(runState ?? data?.run_state) && !live;
  const selected = visible.find((item) => item.event_id === selectedId) ?? null;
  const selectedIndex = selected ? visible.findIndex((item) => item.event_id === selected.event_id) : -1;
  const lastChrono = chrono[chrono.length - 1];
  const newAfter =
    selected && lastChrono && selected.event_id !== lastChrono.event_id
      ? chrono.slice(chrono.findIndex((item) => item.event_id === selected.event_id) + 1).length
      : 0;

  useEffect(() => {
    if (!selectedId || !merged.length) return;
    if (!visible.some((item) => item.event_id === selectedId)) {
      setSelectedId(null);
      onEventIdChange?.(null);
    }
  }, [visible, merged.length, selectedId, onEventIdChange]);

  useEffect(() => {
    if (!selectedId || inspectingOlder.current) return;
    selectedNode.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selectedId]);

  const selectEvent = (item: AgentReplayItem | null, opts?: { scroll?: boolean; latest?: boolean }) => {
    const id = item?.event_id ?? null;
    setSelectedId(id);
    onEventIdChange?.(id);
    inspectingOlder.current = Boolean(item && lastChrono && item.event_id !== lastChrono.event_id && !opts?.latest);
    if (opts?.scroll !== false) {
      inspectingOlder.current = false;
    }
  };

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="replay-loading">
        Loading replay…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="replay-error">
        <p className="text-sm text-clay">{error}</p>
        <button
          type="button"
          onClick={() => load()}
          className="rounded-full border border-white/15 px-4 py-1 text-sm"
        >
          Retry
        </button>
      </div>
    );
  }

  const emptyCopy =
    data && data.summary.total_events === 0
      ? "No observable events were recorded for this agent in this run."
      : "No recorded activity for this agent in this run.";

  const details = selected ? safeReplayDetails(selected) : [];
  const relatedAgent =
    selected &&
    relatedString(selected.metadata.sender_agent_id || selected.metadata.receiver || selected.metadata.this_agent_id);
  const relatedCandidate = selected && relatedString(selected.metadata.candidate_id || selected.metadata.candidate_ids);
  const relatedMemory = selected && relatedString(selected.metadata.memory_ids);
  const relatedComm = selected && relatedString(selected.metadata.message_id);

  return (
    <section className="space-y-6" data-testid="agent-replay" id="agent-replay">
      <div>
        <h3 className="font-serif text-xl text-paper">Replay</h3>
        <p className="mt-1 text-sm text-paper/70">Observed timeline</p>
        <p className="mt-2 max-w-3xl text-sm text-paper/60">
          This timeline shows recorded activity for this agent. It does not represent hidden
          reasoning or unrecorded internal steps.
        </p>
      </div>

      {connection === "interrupted" ? (
        <p className="text-sm text-clay" data-testid="replay-connection">
          Connection interrupted
        </p>
      ) : connection === "restored" ? (
        <p className="text-sm text-sage" data-testid="replay-connection">
          Live updates restored
        </p>
      ) : null}

      {live ? (
        <p className="text-xs text-brass-400" data-testid="replay-live">
          ● Live
        </p>
      ) : null}
      {terminal ? (
        <p className="text-xs text-paper/55" data-testid="replay-terminal">
          Run completed
        </p>
      ) : null}

      <dl
        className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3"
        data-testid="replay-header"
      >
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Agent ID</dt>
          <dd>{data?.agent_id ?? agentId}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Role</dt>
          <dd>{data?.role ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory scope</dt>
          <dd>{data?.memory_scope ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Run state</dt>
          <dd>{data?.run_state ?? runState ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Total timeline events</dt>
          <dd>{summary?.total_events ?? 0}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">First recorded event</dt>
          <dd>{formatStamp(summary?.first_event_at ?? null)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Last recorded event</dt>
          <dd>{formatStamp(summary?.last_event_at ?? null)}</dd>
        </div>
      </dl>

      <div
        className="rounded-xl border border-white/10 p-4 text-sm"
        data-testid="replay-counts"
      >
        <p>
          Observed Events: {counts.total} · Explore: {counts.explore} · Meeting: {counts.meeting} ·
          Decision: {counts.decision} · Memory: {counts.memory} · Communication: {counts.communication} ·
          Model: {counts.model}
        </p>
        <p className="mt-2 text-xs text-paper/50">
          These counts describe recorded activity only. They do not measure intelligence, reasoning
          quality, or agent value.
        </p>
      </div>

      {data?.journey?.length ? (
        <ol className="flex flex-wrap gap-2 text-sm" data-testid="replay-journey">
          {data.journey.map((row, index) => (
            <li key={row.id} className="flex items-center gap-2 text-paper/80">
              <span>
                {row.occurred ? "✓" : "—"} {row.title}
              </span>
              {index < data.journey.length - 1 ? <span className="text-paper/30">→</span> : null}
            </li>
          ))}
        </ol>
      ) : null}

      <div className="flex flex-wrap gap-2" data-testid="replay-stage-jump">
        {JUMP_STAGES.map((id) => {
          const target = firstEventForStage(merged, id);
          return (
            <button
              key={id}
              type="button"
              disabled={!target}
              aria-label={`Jump to ${id}`}
              className="rounded-full border border-white/15 px-3 py-1 text-sm disabled:opacity-40"
              onClick={() => target && selectEvent(target, { scroll: true })}
            >
              {id[0].toUpperCase() + id.slice(1)}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2" data-testid="replay-categories">
        {REPLAY_CATEGORIES.map((key) => (
          <button
            key={key}
            type="button"
            aria-label={`Category ${CATEGORY_LABEL[key]}`}
            className={`rounded-full border px-3 py-0.5 text-xs ${
              category === key
                ? "border-brass-500/50 bg-ink-800 text-paper"
                : "border-white/15 text-paper/60"
            }`}
            onClick={() => setCategory(key)}
          >
            {CATEGORY_LABEL[key]}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap" data-testid="replay-filters">
        <label className="flex items-center gap-2 text-sm">
          <span className="text-paper/50">Event type</span>
          <select
            aria-label="Filter replay by event type"
            className="rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={eventType}
            onChange={(event) => setEventType(event.target.value)}
          >
            {EVENT_FILTERS.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-paper/50">Stage</span>
          <select
            aria-label="Filter replay by stage"
            className="rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={stage}
            onChange={(event) => setStage(event.target.value)}
          >
            {STAGE_FILTERS.map((key) => (
              <option key={key} value={key}>
                {key}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          <span className="text-paper/50">Search</span>
          <input
            aria-label="Search replay"
            className="min-w-0 flex-1 rounded-md border border-white/15 bg-ink-900 px-2 py-1"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="rounded-full border border-white/15 px-3 py-1 text-sm"
          onClick={() => setReverse((value) => !value)}
        >
          {reverse ? "Reverse chronological" : "Chronological"}
        </button>
      </div>

      {newAfter > 0 ? (
        <button
          type="button"
          className="rounded-full border border-brass-500/40 px-3 py-1 text-sm text-brass-400"
          data-testid="replay-new-events"
          onClick={() => lastChrono && selectEvent(lastChrono, { latest: true, scroll: true })}
        >
          {newAfter} new events
        </button>
      ) : null}

      {visible.length === 0 ? (
        <p className="text-sm text-paper/55" data-testid="replay-empty">
          {emptyCopy}
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <ol className="min-w-0 space-y-0" data-testid="replay-timeline">
            {visible.map((item, index) => {
              const active = item.event_id === selectedId;
              return (
                <li
                  key={replayKey(item)}
                  ref={active ? selectedNode : undefined}
                  className="relative pl-6"
                  data-testid={`replay-event-${item.type}`}
                  data-selected={active ? "true" : "false"}
                >
                  {index < visible.length - 1 ? (
                    <span className="absolute left-[7px] top-4 h-full w-px bg-white/15" aria-hidden />
                  ) : null}
                  <span className="absolute left-0 top-1.5 h-3.5 w-3.5 rounded-full border border-sage/60 bg-ink-900" />
                  <button
                    type="button"
                    className={`w-full rounded-xl border p-3 text-left ${
                      active ? "border-brass-500/50 bg-ink-800" : "border-white/10 bg-ink-900/40"
                    }`}
                    onClick={() => selectEvent(item, { scroll: true })}
                  >
                    <p className="text-[11px] text-paper/45">{formatClock(item.timestamp)}</p>
                    <p className="mt-1 text-sm text-paper">
                      {glyph(item.type)} {item.title}
                    </p>
                    <p className="mt-1 text-xs uppercase tracking-[0.12em] text-paper/45">
                      {item.stage ?? "Not available for this run"}
                      {item.status ? ` · ${item.status}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-paper/70">{item.message}</p>
                    {item.type === "execution" ? (
                      <p className="mt-1 text-xs text-paper/55" data-testid="replay-execution">
                        {item.status ?? "Not available for this run"}
                        {durationLabel(item) ? ` · ${durationLabel(item)}` : ""}
                      </p>
                    ) : null}
                    {item.type === "model_call" ? (
                      <p className="mt-1 text-xs text-paper/55" data-testid="replay-model">
                        Calls recorded · tokens {String(item.metadata.input_tokens ?? "Not available")} /
                        {String(item.metadata.output_tokens ?? "Not available")}
                      </p>
                    ) : null}
                    {item.type === "memory_retrieval" ? (
                      <p className="mt-1 text-xs text-paper/55" data-testid="replay-memory">
                        {String(item.metadata.memory_count ?? 0)} memories loaded
                      </p>
                    ) : null}
                    {item.type === "communication_sent" || item.type === "communication_received" ? (
                      <p className="mt-1 text-xs text-paper/55" data-testid="replay-communication">
                        {String(item.metadata.sender_agent_id ?? "—")} → {String(item.metadata.receiver ?? "—")}
                      </p>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ol>
          <aside className="min-w-0 text-sm text-paper/70" data-testid="replay-aside">
            {selected ? (
              <div className="space-y-4 rounded-xl border border-white/10 p-4" data-testid="replay-inspector">
                <h4 className="font-serif text-lg text-paper">Event Inspector</h4>
                <p className="text-xs text-paper/50">
                  Only observable metadata is shown. Hidden reasoning and private content are excluded.
                </p>
                <dl className="space-y-2 text-xs">
                  <div>
                    <dt className="uppercase tracking-[0.12em] text-brass-400">Event type</dt>
                    <dd>{selected.type}</dd>
                  </div>
                  <div>
                    <dt className="uppercase tracking-[0.12em] text-brass-400">Stage</dt>
                    <dd>{selected.stage ?? "Not available"}</dd>
                  </div>
                  <div>
                    <dt className="uppercase tracking-[0.12em] text-brass-400">Timestamp</dt>
                    <dd>{formatStamp(selected.timestamp)}</dd>
                  </div>
                  <div>
                    <dt className="uppercase tracking-[0.12em] text-brass-400">Status</dt>
                    <dd>{selected.status ?? "Not available"}</dd>
                  </div>
                  <div>
                    <dt className="uppercase tracking-[0.12em] text-brass-400">Agent ID</dt>
                    <dd>{agentId}</dd>
                  </div>
                  <div>
                    <dt className="uppercase tracking-[0.12em] text-brass-400">Role</dt>
                    <dd>{data?.role ?? "—"}</dd>
                  </div>
                  <div>
                    <dt className="uppercase tracking-[0.12em] text-brass-400">Source kind</dt>
                    <dd>{selected.source}</dd>
                  </div>
                  <div>
                    <dt className="uppercase tracking-[0.12em] text-brass-400">Source event id</dt>
                    <dd>{selected.event_id}</dd>
                  </div>
                  <div>
                    <dt className="uppercase tracking-[0.12em] text-brass-400">Related run id</dt>
                    <dd>{runId ?? data?.run_id ?? "—"}</dd>
                  </div>
                  {relatedAgent ? (
                    <div>
                      <dt className="uppercase tracking-[0.12em] text-brass-400">Related agent id</dt>
                      <dd>{relatedAgent}</dd>
                    </div>
                  ) : null}
                  {relatedCandidate ? (
                    <div>
                      <dt className="uppercase tracking-[0.12em] text-brass-400">Related candidate id</dt>
                      <dd>{relatedCandidate}</dd>
                    </div>
                  ) : null}
                  {relatedMemory ? (
                    <div>
                      <dt className="uppercase tracking-[0.12em] text-brass-400">Related memory ids</dt>
                      <dd>{relatedMemory}</dd>
                    </div>
                  ) : null}
                  {relatedComm ? (
                    <div>
                      <dt className="uppercase tracking-[0.12em] text-brass-400">Related communication id</dt>
                      <dd>{relatedComm}</dd>
                    </div>
                  ) : null}
                </dl>
                <div data-testid="replay-safe-details">
                  <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Safe Details</p>
                  <ul className="mt-2 space-y-1 text-xs">
                    {details.map((row) => (
                      <li key={row.label}>
                        {row.label}: {row.value}
                      </li>
                    ))}
                  </ul>
                </div>
                <nav className="flex flex-wrap gap-2 text-xs" data-testid="replay-inspector-links">
                  {selected.type === "exploration" && evidenceHref ? (
                    <Link href={evidenceHref} className="underline">
                      Evidence
                    </Link>
                  ) : null}
                  {selected.type === "proposal" && relatedCandidate && candidatesHref ? (
                    <Link href={candidatesHref} className="underline">
                      Candidate
                    </Link>
                  ) : null}
                  {selected.type === "memory_retrieval" && relatedMemory ? (
                    <button type="button" className="underline" onClick={() => onReveal?.("memory")}>
                      Memory
                    </button>
                  ) : null}
                  {(selected.type === "communication_sent" || selected.type === "communication_received") &&
                  communicationsHref ? (
                    <Link href={communicationsHref} className="underline">
                      Communications
                    </Link>
                  ) : null}
                  {(selected.type === "communication_sent" ||
                    selected.type === "communication_received" ||
                    selected.type === "conversation") &&
                  discussionHref ? (
                    <Link href={discussionHref} className="underline">
                      Discussion
                    </Link>
                  ) : null}
                  {selected.type === "execution" ? (
                    <button type="button" className="underline" onClick={() => onReveal?.("performance")}>
                      Performance
                    </button>
                  ) : null}
                </nav>
                <div className="flex gap-2">
                  <button
                    type="button"
                    aria-label="Previous event"
                    className="rounded-full border border-white/15 px-3 py-1 text-xs disabled:opacity-40"
                    disabled={selectedIndex <= 0}
                    onClick={() => selectEvent(visible[selectedIndex - 1], { scroll: true })}
                  >
                    Previous event
                  </button>
                  <button
                    type="button"
                    aria-label="Next event"
                    className="rounded-full border border-white/15 px-3 py-1 text-xs disabled:opacity-40"
                    disabled={selectedIndex < 0 || selectedIndex >= visible.length - 1}
                    onClick={() => selectEvent(visible[selectedIndex + 1], { scroll: true })}
                  >
                    Next event
                  </button>
                </div>
              </div>
            ) : (
              <p>Event type and stage come from persisted records only.</p>
            )}
            {projectId && runId ? (
              <p className="mt-3 text-xs">
                <Link
                  href={`/workspace/${projectId}/runs/${runId}/agents/replay?agent=${encodeURIComponent(agentId)}`}
                  className="underline"
                >
                  Open full replay
                </Link>
              </p>
            ) : null}
          </aside>
        </div>
      )}
    </section>
  );
}
