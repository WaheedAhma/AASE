"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { AgentActivityCard, AgentActivityEvent, AgentActivityResponse, AgentComparisonResponse, AgentContributionCard, AgentContributionResponse, AgentImpactCard, AgentImpactResponse, AgentJourneyResponse, AgentPerformanceCard, AgentReplayResponse, AgentTraceResponse } from "@/lib/api";
import { AgentPerformancePanel } from "@/components/AgentPerformancePanel";
import { AgentMemoryPanel } from "@/components/AgentMemoryPanel";
import { AgentObservatory } from "@/components/AgentObservatory";
import { AgentContributionPanel } from "@/components/AgentContributionPanel";
import { AgentImpactPanel } from "@/components/AgentImpactPanel";
import { AgentComparisonPanel } from "@/components/AgentComparisonPanel";
import { AgentReplayPanel } from "@/components/AgentReplayPanel";
import { AgentJourneyStrip, AgentTracePanel } from "@/components/AgentTracePanel";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import {
  type AgentLiveStatus,
  type ObservatoryEvent,
  currentSpeakerId,
  deriveAgentStatus,
  isLiveRunState,
  memoryEventsForAgent,
  observatoryEventFromActivity,
  observatoryKey,
  sortedFeed,
  summarizeStatuses,
} from "@/lib/observatory";

const GROUP_LABELS: { key: keyof AgentActivityCard["activities"]; title: string }[] = [
  { key: "exploration", title: "Exploration" },
  { key: "conversation", title: "Conversation" },
  { key: "proposals", title: "Proposals" },
  { key: "critiques", title: "Critiques" },
  { key: "memory_retrieval", title: "Memory retrieval" },
  { key: "other", title: "Other" },
];

function formatTimestamp(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString();
}

function formatList(value: unknown): string {
  if (!Array.isArray(value) || value.length === 0) return "—";
  return value.map((item) => String(item)).join(", ");
}

function EventCard({ event }: { event: AgentActivityEvent }) {
  const when = formatTimestamp(event.timestamp);
  return (
    <article className="rounded-xl border border-white/10 bg-ink-900/50 p-4" data-testid="activity-card">
      <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{event.event_type}</p>
      {event.message ? <p className="mt-2 text-sm text-paper/85">{event.message}</p> : null}
      {event.status ? <p className="mt-1 text-xs text-paper/45">Status: {event.status}</p> : null}
      {when ? <p className="mt-2 text-xs text-paper/45">{when}</p> : null}
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-sage">View event details</summary>
        <dl className="mt-3 space-y-1 text-xs text-paper/60">
          <div>
            <dt className="uppercase tracking-[0.12em] text-brass-400">Type</dt>
            <dd>{event.event_type}</dd>
          </div>
          <div>
            <dt className="uppercase tracking-[0.12em] text-brass-400">Agent</dt>
            <dd>{event.agent_id ?? "—"}</dd>
          </div>
          {when ? (
            <div>
              <dt className="uppercase tracking-[0.12em] text-brass-400">Timestamp</dt>
              <dd>{when}</dd>
            </div>
          ) : null}
          {event.event_type === "memory_retrieval" ? (
            <>
              <div>
                <dt className="uppercase tracking-[0.12em] text-brass-400">Memory count</dt>
                <dd>{String(event.payload.memory_count ?? "—")}</dd>
              </div>
              <div>
                <dt className="uppercase tracking-[0.12em] text-brass-400">Memory IDs</dt>
                <dd>{formatList(event.payload.memory_ids)}</dd>
              </div>
              <div>
                <dt className="uppercase tracking-[0.12em] text-brass-400">Types</dt>
                <dd>{formatList(event.payload.memory_types)}</dd>
              </div>
              <div>
                <dt className="uppercase tracking-[0.12em] text-brass-400">Scopes</dt>
                <dd>{formatList(event.payload.memory_scopes)}</dd>
              </div>
              <div>
                <dt className="uppercase tracking-[0.12em] text-brass-400">Source types</dt>
                <dd>{formatList(event.payload.source_types)}</dd>
              </div>
            </>
          ) : null}
        </dl>
        <pre className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-md bg-black/40 p-3 text-[11px] text-paper/70">
          {JSON.stringify(event.payload, null, 2)}
        </pre>
      </details>
    </article>
  );
}

function AgentDetail({
  agent,
  communicationsHref,
  collaborationHref,
  discussionHref,
  comparisonHref,
  activityHref,
  profileHref,
  transparencyHref,
  performance,
  runId,
  status,
  currentStage,
  extraMemory,
  contribution,
  contributionPack,
  contributionError,
  contributionLoading,
  liveEvents,
  runState,
  candidatesHref,
  evidenceHref,
  loadTrace,
  loadReplay,
  impact = null,
  impactPack = null,
  impactError,
  impactLoading,
  comparisonPack = null,
  comparisonError,
  comparisonLoading,
}: {
  agent: AgentActivityCard;
  communicationsHref?: string;
  collaborationHref?: string;
  discussionHref?: string;
  comparisonHref?: string;
  activityHref?: string;
  profileHref?: string;
  transparencyHref?: string;
  performance: AgentPerformanceCard | null;
  runId?: string;
  status: AgentLiveStatus;
  currentStage: string | null;
  extraMemory: AgentActivityEvent[];
  contribution: AgentContributionCard | null;
  contributionPack: AgentContributionResponse | null;
  contributionError?: string | null;
  contributionLoading?: boolean;
  liveEvents: ObservatoryEvent[];
  runState?: string;
  candidatesHref?: string;
  evidenceHref?: string;
  loadTrace?: (runId: string, agentId: string) => Promise<AgentTraceResponse>;
  loadReplay?: (runId: string, agentId: string) => Promise<AgentReplayResponse>;
  impact?: AgentImpactCard | null;
  impactPack?: AgentImpactResponse | null;
  impactError?: string | null;
  impactLoading?: boolean;
  comparisonPack?: AgentComparisonResponse | null;
  comparisonError?: string | null;
  comparisonLoading?: boolean;
}) {
  const intake = agent.intake;
  const description = agent.viewpoint?.trim();
  const filledGroups = GROUP_LABELS.filter((row) => agent.activities[row.key].length > 0);
  const statusLabel =
    status === "waiting"
      ? "Waiting"
      : status === "active"
        ? "Active"
        : status === "completed"
          ? "Completed"
          : status === "failed"
            ? "Failed"
            : "No activity yet";
  const reveal = (section: string) => {
    document.getElementById(`agent-${section}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="space-y-8" data-testid="agent-detail">
      <nav className="flex flex-wrap gap-2" data-testid="agent-section-nav" aria-label="Agent sections">
        {[
          ["overview", "Overview"],
          ["activity", "Activity"],
          ["memory", "Memory"],
          ["performance", "Performance"],
          ["contribution", "Contribution"],
          ["impact", "Impact"],
          ["trace", "Trace"],
          ["replay", "Replay"],
          ["comparison", "Comparison"],
        ].map(([id, label]) => (
          <a
            key={id}
            href={`#agent-${id}`}
            className="rounded-full border border-white/15 px-3 py-0.5 text-xs text-paper/70 hover:border-brass-500/40"
          >
            {label}
          </a>
        ))}
        {communicationsHref ? (
          <Link
            href={communicationsHref}
            className="rounded-full border border-white/15 px-3 py-0.5 text-xs text-paper/70 hover:border-brass-500/40"
          >
            Communications
          </Link>
        ) : null}
        {collaborationHref ? (
          <Link
            href={`${collaborationHref}?agent=${encodeURIComponent(agent.agent_id)}`}
            className="rounded-full border border-white/15 px-3 py-0.5 text-xs text-paper/70 hover:border-brass-500/40"
            data-testid="agent-collaboration-link"
          >
            Collaboration
          </Link>
        ) : null}
        {discussionHref ? (
          <Link
            href={`${discussionHref}?agent=${encodeURIComponent(agent.agent_id)}`}
            className="rounded-full border border-white/15 px-3 py-0.5 text-xs text-paper/70 hover:border-brass-500/40"
            data-testid="agent-discussion-link"
          >
            Discussion
          </Link>
        ) : null}
        {comparisonHref ? (
          <Link
            href={`${comparisonHref}?agent=${encodeURIComponent(agent.agent_id)}`}
            className="rounded-full border border-white/15 px-3 py-0.5 text-xs text-paper/70 hover:border-brass-500/40"
            data-testid="agent-comparison-link"
          >
            Comparison
          </Link>
        ) : null}
        {activityHref ? (
          <Link
            href={`${activityHref}?agent=${encodeURIComponent(agent.agent_id)}`}
            className="rounded-full border border-white/15 px-3 py-0.5 text-xs text-paper/70 hover:border-brass-500/40"
            data-testid="agent-activity-link"
          >
            Activity
          </Link>
        ) : null}
        {profileHref ? (
          <Link
            href={`${profileHref}?agent=${encodeURIComponent(agent.agent_id)}`}
            className="rounded-full border border-white/15 px-3 py-0.5 text-xs text-paper/70 hover:border-brass-500/40"
            data-testid="agent-profile-link"
          >
            Profile
          </Link>
        ) : null}
        {transparencyHref ? (
          <Link
            href={`${transparencyHref}?agent=${encodeURIComponent(agent.agent_id)}`}
            className="rounded-full border border-white/15 px-3 py-0.5 text-xs text-paper/70 hover:border-brass-500/40"
            data-testid="agent-transparency-link"
          >
            Transparency
          </Link>
        ) : null}
      </nav>
      <section id="agent-overview">
        <h2 className="font-serif text-2xl text-paper">Agent overview</h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Agent ID</dt>
            <dd className="mt-1 text-paper">{agent.agent_id}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Role</dt>
            <dd className="mt-1 text-paper">{agent.role ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Memory scope</dt>
            <dd className="mt-1 text-paper">{agent.memory_scope ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Current status</dt>
            <dd className="mt-1 text-paper" data-testid="agent-current-status">
              {status === "waiting"
                ? "Waiting"
                : status === "active"
                  ? "Active"
                  : status === "completed"
                    ? "Completed"
                    : status === "failed"
                      ? "Failed"
                      : "No activity yet"}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Current stage</dt>
            <dd className="mt-1 text-paper" data-testid="agent-current-stage">
              {currentStage ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Activity count</dt>
            <dd className="mt-1 text-paper">{agent.activity_count}</dd>
          </div>
        </dl>
        <div className="mt-4">
          <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Event types</p>
          {agent.event_types.length ? (
            <ul className="mt-2 flex flex-wrap gap-2">
              {agent.event_types.map((item) => (
                <li
                  key={item}
                  className="rounded-full border border-white/15 px-3 py-0.5 text-xs text-paper/70"
                >
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-paper/55">None recorded.</p>
          )}
        </div>
      </section>
      <section>
        <h3 className="font-serif text-xl text-paper">Agent information</h3>
        <p className="mt-2 text-sm text-paper/75">
          {description || "No description available."}
        </p>
      </section>
      <section>
        <h3 className="font-serif text-xl text-paper">System prompt</h3>
        {intake ? (
          <details className="mt-3 rounded-xl border border-white/10 p-4">
            <summary className="cursor-pointer text-sm text-sage">View system prompt</summary>
            <pre
              className="mt-3 overflow-x-auto whitespace-pre-wrap text-[12px] text-paper/80"
              data-testid="system-prompt-body"
            >
              {intake.system_prompt}
              {"\n\n"}
              {intake.role_prompt}
              {intake.user_prompt_shape ? `\n\n${intake.user_prompt_shape}` : ""}
            </pre>
          </details>
        ) : (
          <p className="mt-2 text-sm text-paper/55">No intake prompt recorded for this agent.</p>
        )}
      </section>
      <section id="agent-activity">
        <h3 className="font-serif text-xl text-paper">Agent activity</h3>
        {communicationsHref ? (
          <p className="mt-2 text-sm">
            <Link href={communicationsHref} className="text-sage underline">
              Communications
            </Link>
            {discussionHref ? (
              <>
                <span className="text-paper/45"> · </span>
                <Link
                  href={`${discussionHref}?agent=${encodeURIComponent(agent.agent_id)}`}
                  className="text-sage underline"
                >
                  Discussion
                </Link>
              </>
            ) : null}
            <span className="text-paper/45"> — MessageBus only, separate from activity below.</span>
          </p>
        ) : null}
        {agent.activity_count === 0 ? (
          <p className="mt-3 text-sm text-paper/55" data-testid="agent-empty-activity">
            No activity recorded for this agent in this run.
          </p>
        ) : (
          <div className="mt-4 space-y-6">
            {filledGroups.map((group) => (
              <div key={group.key}>
                <h4 className="text-xs uppercase tracking-[0.16em] text-brass-400">{group.title}</h4>
                <div className="mt-2 space-y-3">
                  {agent.activities[group.key].map((event) => (
                    <EventCard key={event.event_id} event={event} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <div id="agent-performance">
        <AgentPerformancePanel card={performance} />
      </div>
      <div id="agent-contribution">
        <AgentContributionPanel
          card={contribution}
          pack={contributionPack}
          error={contributionError}
          loading={contributionLoading}
        />
      </div>
      <div id="agent-impact">
        <AgentImpactPanel
          card={impact}
          pack={impactPack}
          error={impactError}
          loading={impactLoading}
          runId={runId}
          runState={runState}
          liveTick={liveEvents.length}
          candidatesHref={candidatesHref}
        />
      </div>
      {(comparisonPack || comparisonLoading || comparisonError || runId) ? (
      <div id="agent-comparison">
        <AgentComparisonPanel
          pack={comparisonPack}
          error={comparisonError}
          loading={comparisonLoading}
          runId={runId}
          runState={runState}
          liveTick={liveEvents.length}
          initialAgent={agent.agent_id}
        />
      </div>
      ) : null}
      {runId ? (
        <div id="agent-memory">
          <AgentMemoryPanel
            runId={runId}
            agentId={agent.agent_id}
            usedInRun={
              extraMemory.length ? extraMemory : (agent.activities.memory_retrieval ?? [])
            }
          />
        </div>
      ) : null}
      <AgentTracePanel
        runId={runId}
        agentId={agent.agent_id}
        role={agent.role}
        statusLabel={statusLabel}
        liveEvents={liveEvents}
        runState={runState}
        communicationsHref={communicationsHref}
        candidatesHref={candidatesHref}
        evidenceHref={evidenceHref}
        loadTrace={loadTrace}
        onReveal={reveal}
      />
      <AgentReplayPanel
        runId={runId}
        agentId={agent.agent_id}
        liveEvents={liveEvents}
        liveTick={liveEvents.length}
        runState={runState}
        communicationsHref={communicationsHref}
        discussionHref={discussionHref}
        evidenceHref={evidenceHref}
        candidatesHref={candidatesHref}
        loadReplay={loadReplay}
        onReveal={reveal}
      />
    </div>
  );
}

export function AgentWorkspace({
  data,
  communicationsHref,
  collaborationHref,
  discussionHref,
  performanceByAgent,
  runId,
  runState,
  contributionByAgent,
  contributionPack,
  contributionError,
  contributionLoading,
  journey,
  candidatesHref,
  evidenceHref,
  loadTrace,
  loadReplay,
  impactByAgent,
  impactPack,
  impactError,
  impactLoading,
  comparisonHref,
  comparisonPack,
  comparisonError,
  comparisonLoading,
  activityHref,
  profileHref,
  transparencyHref,
}: {
  data: AgentActivityResponse;
  communicationsHref?: string;
  collaborationHref?: string;
  discussionHref?: string;
  comparisonHref?: string;
  activityHref?: string;
  profileHref?: string;
  transparencyHref?: string;
  performanceByAgent?: Record<string, AgentPerformanceCard>;
  runId?: string;
  runState?: string;
  contributionByAgent?: Record<string, AgentContributionCard>;
  contributionPack?: AgentContributionResponse | null;
  contributionError?: string | null;
  contributionLoading?: boolean;
  journey?: AgentJourneyResponse | null;
  candidatesHref?: string;
  evidenceHref?: string;
  loadTrace?: (runId: string, agentId: string) => Promise<AgentTraceResponse>;
  loadReplay?: (runId: string, agentId: string) => Promise<AgentReplayResponse>;
  impactByAgent?: Record<string, AgentImpactCard>;
  impactPack?: AgentImpactResponse | null;
  impactError?: string | null;
  impactLoading?: boolean;
  comparisonPack?: AgentComparisonResponse | null;
  comparisonError?: string | null;
  comparisonLoading?: boolean;
}) {
  const agents = data.agents;
  const stream = useAgentObservatory(runId, runState);
  const state = stream.runState ?? runState;
  const [selectedId, setSelectedId] = useState<string | null>(agents[0]?.agent_id ?? null);
  const selected = useMemo(
    () => agents.find((row) => row.agent_id === selectedId) ?? null,
    [agents, selectedId],
  );
  const feed = useMemo(() => {
    const seeded = data.activities
      .map((event, index) => observatoryEventFromActivity(event, index))
      .filter((item): item is NonNullable<typeof item> => item != null);
    const merged = new Map(stream.events);
    for (const item of seeded) {
      merged.set(observatoryKey(item), item);
    }
    return sortedFeed(merged);
  }, [data.activities, stream.events]);
  const statuses = useMemo(() => {
    const out: Record<string, AgentLiveStatus> = {};
    for (const agent of agents) {
      out[agent.agent_id] = deriveAgentStatus(agent, feed, state);
    }
    return out;
  }, [agents, feed, state]);
  const summary = useMemo(() => summarizeStatuses(agents, statuses), [agents, statuses]);
  const speaker = currentSpeakerId(feed, isLiveRunState(state));

  if (!agents.length) {
    return (
      <p className="text-sm text-paper/55" data-testid="agents-empty">
        No agents are available for this run.
      </p>
    );
  }

  return (
    <div className="space-y-6" data-testid="agent-workspace">
      {journey ? <AgentJourneyStrip journey={journey} /> : null}
      <AgentObservatory
        summary={summary}
        feed={feed}
        connection={runId ? stream.connection : "idle"}
        runState={state}
        currentSpeaker={speaker}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(16rem,20rem)_1fr]">
      <aside className="space-y-3">
        {data.summary.total_activity_events === 0 ? (
          <p className="text-xs text-paper/50">
            Agent activity will appear here when the run produces events.
          </p>
        ) : null}
        <ul className="space-y-2" data-testid="agent-list">
          {agents.map((agent) => {
            const selectedNow = agent.agent_id === selected?.agent_id;
            const status = statuses[agent.agent_id] ?? "idle";
            return (
              <li key={agent.agent_id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(agent.agent_id)}
                  className={`w-full rounded-xl border p-4 text-left ${
                    selectedNow
                      ? "border-brass-500/50 bg-ink-800"
                      : status === "active"
                        ? "border-sage/40 bg-ink-900/40"
                        : "border-white/10 bg-ink-900/40 hover:border-white/20"
                  }`}
                >
                  <p className="text-sm font-medium text-paper">{agent.agent_id}</p>
                  <p className="mt-1 text-xs text-paper/55">{agent.role ?? "role unlisted"}</p>
                  <p
                    className={`mt-2 text-[10px] uppercase tracking-[0.14em] ${
                      status === "active" ? "text-sage observatory-pulse" : "text-paper/55"
                    }`}
                    data-testid={`obs-status-${agent.agent_id}`}
                  >
                    {status === "active"
                      ? "● Active"
                      : status === "completed"
                        ? "✓ Completed"
                        : status === "waiting"
                          ? "○ Waiting"
                          : status === "failed"
                            ? "Failed"
                            : "No activity yet"}
                  </p>
                  <p className="mt-3 flex justify-between text-xs text-paper/60">
                    <span>Activity {agent.activity_count}</span>
                    <span>Memory scope {agent.memory_scope ?? "—"}</span>
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
      <div className="rounded-2xl border border-white/10 p-6">
        {selected ? (
          <AgentDetail
            agent={selected}
            communicationsHref={communicationsHref}
            collaborationHref={collaborationHref}
            discussionHref={discussionHref}
            comparisonHref={comparisonHref}
            activityHref={activityHref}
            profileHref={profileHref}
            transparencyHref={transparencyHref}
            performance={performanceByAgent?.[selected.agent_id] ?? null}
            runId={runId}
            status={statuses[selected.agent_id] ?? "idle"}
            currentStage={
              [...feed].reverse().find((item) => item.agentId === selected.agent_id)?.agentStage ?? null
            }
            extraMemory={memoryEventsForAgent(feed, selected.agent_id)}
            contribution={contributionByAgent?.[selected.agent_id] ?? null}
            contributionPack={contributionPack ?? null}
            contributionError={contributionError}
            contributionLoading={contributionLoading}
            liveEvents={feed}
            runState={state}
            candidatesHref={candidatesHref}
            evidenceHref={evidenceHref}
            loadTrace={loadTrace}
            loadReplay={loadReplay}
            impact={impactByAgent?.[selected.agent_id] ?? null}
            impactPack={impactPack ?? null}
            impactError={impactError}
            impactLoading={impactLoading}
            comparisonPack={comparisonPack ?? null}
            comparisonError={comparisonError}
            comparisonLoading={comparisonLoading}
          />
        ) : null}
      </div>
      </div>
    </div>
  );
}
