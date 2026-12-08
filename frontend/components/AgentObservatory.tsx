"use client";

import {
  type ConnectionStatus,
  type ObservatoryEvent,
  type ObservatorySummary,
  isLiveRunState,
  sortedFeed,
} from "@/lib/observatory";

const CATEGORY_LABEL: Record<ObservatoryEvent["category"], string> = {
  agent: "Agent",
  memory: "Memory",
  communication: "Communication",
  conversation: "Conversation",
  execution: "Execution",
  system: "System",
};

function formatClock(value: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString();
}

export function AgentObservatory({
  summary,
  feed,
  connection,
  runState,
  currentSpeaker,
}: {
  summary: ObservatorySummary;
  feed: ObservatoryEvent[];
  connection: ConnectionStatus;
  runState?: string;
  currentSpeaker: string | null;
}) {
  const live = isLiveRunState(runState);
  const lines = sortedFeed(feed);

  return (
    <section className="space-y-4 rounded-2xl border border-white/10 bg-ink-900/40 p-5" data-testid="agent-observatory">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-brass-400">Agents</p>
          <p className="mt-1 font-serif text-2xl text-paper" data-testid="obs-total">
            {summary.total} total
          </p>
        </div>
        {live ? (
          <p className="text-xs uppercase tracking-[0.16em] text-sage" data-testid="obs-live-badge">
            Live
          </p>
        ) : (
          <p className="text-xs uppercase tracking-[0.16em] text-paper/45" data-testid="obs-historical-badge">
            Run completed
          </p>
        )}
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4" data-testid="obs-summary">
        <div>
          <dt className="text-xs text-paper/45">Active</dt>
          <dd data-testid="obs-active">{summary.active}</dd>
        </div>
        <div>
          <dt className="text-xs text-paper/45">Completed</dt>
          <dd data-testid="obs-completed">{summary.completed}</dd>
        </div>
        <div>
          <dt className="text-xs text-paper/45">Waiting</dt>
          <dd data-testid="obs-waiting">{summary.waiting}</dd>
        </div>
        <div>
          <dt className="text-xs text-paper/45">Failed</dt>
          <dd data-testid="obs-failed">{summary.failed}</dd>
        </div>
      </dl>
      {connection === "interrupted" ? (
        <p className="text-sm text-clay" data-testid="obs-connection">
          Live connection interrupted — reconnecting…
        </p>
      ) : null}
      {connection === "restored" ? (
        <p className="text-sm text-sage" data-testid="obs-connection">
          Live connection restored
        </p>
      ) : null}
      {currentSpeaker ? (
        <p className="text-sm text-paper" data-testid="obs-speaker">
          Current speaker <span className="text-sage">{currentSpeaker}</span>
        </p>
      ) : null}
      <div>
        <h3 className="text-xs uppercase tracking-[0.16em] text-brass-400">Live activity</h3>
        {lines.length === 0 ? (
          <p className="mt-2 text-sm text-paper/55" data-testid="obs-feed-empty">
            No live agent activity yet.
          </p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm text-paper/75" data-testid="obs-feed">
            {lines.map((item) => (
              <li key={item.id} data-testid="obs-feed-item">
                <span className="text-paper/40">{formatClock(item.timestamp)}</span>{" "}
                <span className="text-[10px] uppercase tracking-[0.12em] text-brass-400">
                  {CATEGORY_LABEL[item.category]}
                </span>{" "}
                {item.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
