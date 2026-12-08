"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { AgentJourneyResponse, AgentTraceItem, AgentTraceResponse } from "@/lib/api";
import { api } from "@/lib/api";
import { type ObservatoryEvent } from "@/lib/observatory";
import {
  TRACE_FILTERS,
  mergeTraceTimeline,
  observatoryToTraceItem,
  summarizeTimeline,
  type TraceFilter,
} from "@/lib/trace";

const FILTER_LABEL: Record<TraceFilter, string> = {
  all: "All",
  agent: "Agent",
  memory: "Memory",
  evidence: "Evidence",
  communication: "Communication",
  conversation: "Conversation",
  decision: "Decision",
  model: "Model",
  execution: "Execution",
};

function formatClock(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString();
}

function formatList(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) return "—";
  return value.map((item) => String(item)).join(", ");
}

export function AgentJourneyStrip({ journey }: { journey: AgentJourneyResponse | null }) {
  if (!journey || journey.stages.length === 0) return null;
  return (
    <section className="rounded-2xl border border-white/10 p-5" data-testid="agent-journey">
      <h2 className="font-serif text-xl text-paper">Agent journey</h2>
      <p className="mt-1 text-sm text-paper/60">
        Stages that actually occurred on this run. Future steps are not guessed.
      </p>
      <ol className="mt-4 flex flex-col gap-0 sm:flex-row sm:flex-wrap sm:items-start">
        {journey.stages.map((stage, index) => (
          <li key={stage.id} className="flex sm:max-w-[11rem] sm:flex-col">
            <div className="flex sm:flex-col sm:items-start">
              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-sage/50 text-[11px] text-sage">
                {index + 1}
              </span>
              {index < journey.stages.length - 1 ? (
                <span className="mx-3 mt-1 hidden h-px w-8 bg-white/20 sm:block" aria-hidden />
              ) : null}
            </div>
            <div className="ml-3 pb-4 sm:ml-0 sm:mt-2 sm:pb-0">
              <p className="text-sm text-paper">{stage.title}</p>
              <p className="mt-1 text-xs text-paper/55">{stage.description}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function TraceDetails({
  item,
  onReveal,
  communicationsHref,
  candidatesHref,
  evidenceHref,
}: {
  item: AgentTraceItem;
  onReveal?: (section: string) => void;
  communicationsHref?: string;
  candidatesHref?: string;
  evidenceHref?: string;
}) {
  const meta = item.metadata;
  return (
    <div className="mt-3 space-y-2 text-xs text-paper/65" data-testid="trace-details">
      <p>
        <span className="uppercase tracking-[0.12em] text-brass-400">Source</span> {item.source_kind}{" "}
        {item.source_event_id}
      </p>
      {item.type === "memory_retrieval" ? (
        <>
          <p>Memory IDs: {formatList(meta.memory_ids)}</p>
          <p>Types: {formatList(meta.memory_types)}</p>
          <p>Scopes: {formatList(meta.memory_scopes)}</p>
          <p>Source types: {formatList(meta.source_types)}</p>
          <p>{String(meta.note ?? "Memory is prior agent context, not trusted evidence.")}</p>
          <button type="button" className="text-sage underline" onClick={() => onReveal?.("memory")}>
            View memory panel
          </button>
        </>
      ) : null}
      {item.type === "context_pack" ? (
        <>
          <p>Chunks: {String(meta.context_chunk_count ?? "—")}</p>
          <p>Sources: {String(meta.context_source_count ?? "—")}</p>
          <p>Source IDs: {formatList(meta.source_ids)}</p>
          <p>{String(meta.note ?? "")}</p>
          {evidenceHref ? (
            <Link href={evidenceHref} className="text-sage underline">
              View evidence
            </Link>
          ) : null}
        </>
      ) : null}
      {item.type === "exploration" ? (
        <>
          <p>Findings: {String(meta.finding_count ?? "—")}</p>
          <p>Evidence refs: {formatList(meta.evidence_refs)}</p>
        </>
      ) : null}
      {item.category === "communication" ? (
        <>
          <p>
            {String(meta.sender_agent_id ?? "—")} → {String(meta.receiver ?? "—")}
          </p>
          <p>Type: {String(meta.message_type ?? "—")}</p>
          {typeof meta.message === "string" && meta.message ? <p>{meta.message}</p> : null}
          {communicationsHref ? (
            <Link href={communicationsHref} className="text-sage underline">
              View communications
            </Link>
          ) : null}
        </>
      ) : null}
      {item.type === "conversation" ? (
        <>
          <p>Round: {String(meta.round ?? "—")}</p>
          <p>Speaker: {String(meta.speaker_id ?? "—")}</p>
          <p>Addressed to: {String(meta.addressed_to ?? "—")}</p>
          {typeof meta.text === "string" && meta.text ? <p>{meta.text}</p> : null}
        </>
      ) : null}
      {item.type === "proposal" || item.type === "critique" ? (
        <>
          {item.type === "proposal" ? (
            <p>Candidate IDs: {formatList(meta.candidate_ids)}</p>
          ) : (
            <p>Candidate: {String(meta.candidate_id ?? "—")}</p>
          )}
          {candidatesHref ? (
            <Link href={candidatesHref} className="text-sage underline">
              View candidates
            </Link>
          ) : null}
        </>
      ) : null}
      {item.type === "model_call" ? (
        <>
          <p>Tier: {String(meta.tier ?? "—")}</p>
          <p>Alias: {String(meta.model_alias ?? "—")}</p>
          <p>Latency: {String(meta.latency_ms ?? "—")} ms</p>
          <p>
            Tokens: {String(meta.input_tokens ?? "—")} in / {String(meta.output_tokens ?? "—")} out
          </p>
          <p>Cost: {String(meta.cost_usd ?? "—")}</p>
        </>
      ) : null}
    </div>
  );
}

export function AgentTracePanel({
  runId,
  agentId,
  role,
  statusLabel,
  liveEvents = [],
  runState,
  communicationsHref,
  candidatesHref,
  evidenceHref,
  loadTrace = api.getAgentTrace,
  onReveal,
}: {
  runId?: string;
  agentId: string;
  role?: string | null;
  statusLabel?: string;
  liveEvents?: ObservatoryEvent[];
  runState?: string;
  communicationsHref?: string;
  candidatesHref?: string;
  evidenceHref?: string;
  loadTrace?: typeof api.getAgentTrace;
  onReveal?: (section: string) => void;
}) {
  const [data, setData] = useState<AgentTraceResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(runId));
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TraceFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (!runId) {
      setLoading(false);
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    void loadTrace(runId, agentId)
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch(() => {
        setError("Unable to load trace.");
        setData(null);
        setLoading(false);
      });
  }, [runId, agentId, loadTrace, runState]);

  const liveItems = useMemo(
    () =>
      liveEvents
        .map((event) => observatoryToTraceItem(event, agentId))
        .filter((item): item is AgentTraceItem => item != null),
    [liveEvents, agentId],
  );
  const timeline = useMemo(
    () => mergeTraceTimeline(data?.timeline ?? [], liveItems),
    [data, liveItems],
  );
  const summary = useMemo(() => summarizeTimeline(timeline), [timeline]);
  const visible = useMemo(() => {
    if (filter === "all") return timeline;
    return timeline.filter((item) => item.category === filter);
  }, [timeline, filter]);

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="trace-loading">
        Loading trace…
      </p>
    );
  }
  if (error) {
    return (
      <p className="text-sm text-clay" data-testid="trace-error">
        {error}
      </p>
    );
  }

  const modelNote =
    summary.model_calls === 0
      ? (data?.model_note ?? "Model telemetry not available for this agent in this run.")
      : null;

  return (
    <section className="space-y-5" data-testid="agent-trace" id="agent-trace">
      <div>
        <h3 className="font-serif text-xl text-paper">Agent Trace</h3>
        <p className="mt-1 text-sm text-paper/70">
          Agent: {agentId}
          {role ? <span className="text-paper/50"> · Role: {role}</span> : null}
        </p>
        {statusLabel ? (
          <p className="mt-1 text-xs uppercase tracking-[0.14em] text-sage">{statusLabel}</p>
        ) : null}
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4" data-testid="trace-summary">
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Events</dt>
          <dd>{summary.event_count}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory</dt>
          <dd>{summary.memory_count}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Evidence</dt>
          <dd>{summary.evidence_count}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Messages</dt>
          <dd>{summary.communications_sent + summary.communications_received}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Conversations</dt>
          <dd>{summary.conversation_turns}</dd>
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
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Model calls</dt>
          <dd>{summary.model_calls}</dd>
        </div>
      </dl>
      {modelNote ? (
        <p className="text-sm text-paper/55" data-testid="trace-model-note">
          {modelNote}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2" data-testid="trace-filters">
        {TRACE_FILTERS.map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full border px-3 py-0.5 text-xs ${
              filter === key
                ? "border-brass-500/50 bg-ink-800 text-paper"
                : "border-white/15 text-paper/60"
            }`}
          >
            {FILTER_LABEL[key]}
          </button>
        ))}
      </div>
      {visible.length === 0 ? (
        <p className="text-sm text-paper/55" data-testid="trace-empty">
          Not available for this run.
        </p>
      ) : (
        <ol className="space-y-0" data-testid="trace-timeline">
          {visible.map((item, index) => {
            const key = `${item.source_kind}:${item.source_event_id}:${item.type}`;
            const open = openId === key;
            return (
              <li key={key} className="relative pl-6" data-testid="trace-event">
                {index < visible.length - 1 ? (
                  <span
                    className="absolute left-[7px] top-4 h-full w-px bg-white/15"
                    aria-hidden
                  />
                ) : null}
                <span className="absolute left-0 top-1.5 h-3.5 w-3.5 rounded-full border border-sage/60 bg-ink-900" />
                <button
                  type="button"
                  className="w-full rounded-xl border border-white/10 bg-ink-900/40 p-3 text-left"
                  onClick={() => setOpenId(open ? null : key)}
                >
                  <p className="text-[11px] text-paper/45">{formatClock(item.timestamp)}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <p className="text-sm text-paper">{item.title}</p>
                    <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] text-paper/55">
                      {item.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-paper/65">{item.description}</p>
                </button>
                {open ? (
                  <TraceDetails
                    item={item}
                    onReveal={onReveal}
                    communicationsHref={communicationsHref}
                    candidatesHref={candidatesHref}
                    evidenceHref={evidenceHref}
                  />
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
