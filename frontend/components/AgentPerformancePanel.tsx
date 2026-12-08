"use client";

import type { AgentPerformanceCard } from "@/lib/api";

function formatCount(value: number): string {
  return String(value);
}

function formatNullableCount(value: number | null): string {
  return value === null ? "Not instrumented" : String(value);
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "Not instrumented";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function formatTokens(value: number | null, calls: number): string {
  if (calls === 0 || value === null) return "Not available";
  return String(value);
}

function ParticipationBar({ label, value, max }: { label: string; value: number; max: number }) {
  const width = max <= 0 ? 0 : Math.round((value / max) * 100);
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-paper/70">
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
        <div className="h-full rounded-full bg-sage/80" style={{ width: `${width}%` }} />
      </div>
    </div>
  );
}

export function AgentPerformancePanel({ card }: { card: AgentPerformanceCard | null }) {
  if (!card) {
    return (
      <p className="text-sm text-paper/55" data-testid="performance-unavailable">
        Performance telemetry is not available for this agent.
      </p>
    );
  }

  const sent = card.communications_sent;
  const received = card.communications_received;
  const commTotal = sent + received;
  const barMax = Math.max(
    card.activity_count,
    commTotal,
    card.exploration_count,
    card.proposal_count,
    card.critique_count,
    card.conversation_count,
    1,
  );

  return (
    <section className="space-y-5" data-testid="agent-performance">
      <h3 className="font-serif text-xl text-paper">Performance</h3>
      <p className="text-sm text-paper/60">
        Participation and workload on this run. These numbers are not a quality score.
      </p>
      <dl className="grid gap-3 text-sm sm:grid-cols-2" data-testid="performance-metrics">
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Activity</dt>
          <dd className="mt-1 text-paper" data-testid="perf-activity">
            {formatCount(card.activity_count)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Messages sent</dt>
          <dd className="mt-1 text-paper" data-testid="perf-sent">
            {formatCount(sent)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Messages received</dt>
          <dd className="mt-1 text-paper" data-testid="perf-received">
            {formatCount(received)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Explorations</dt>
          <dd className="mt-1 text-paper">{formatCount(card.exploration_count)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Proposals</dt>
          <dd className="mt-1 text-paper">{formatCount(card.proposal_count)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Critiques</dt>
          <dd className="mt-1 text-paper">{formatCount(card.critique_count)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Conversation turns</dt>
          <dd className="mt-1 text-paper">{formatCount(card.conversation_count)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Model calls</dt>
          <dd className="mt-1 text-paper" data-testid="perf-model-calls">
            {formatCount(card.model.calls)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Execution time</dt>
          <dd className="mt-1 text-paper" data-testid="perf-duration">
            {formatDuration(card.execution.duration_ms)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Execution runs</dt>
          <dd className="mt-1 text-paper" data-testid="perf-exec-runs">
            {formatNullableCount(card.execution.runs)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Input tokens</dt>
          <dd className="mt-1 text-paper" data-testid="perf-tokens">
            {formatTokens(card.model.input_tokens, card.model.calls)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Context chunks</dt>
          <dd className="mt-1 text-paper">{formatCount(card.evidence.context_chunk_count)}</dd>
        </div>
      </dl>
      <div className="space-y-3" data-testid="performance-bars">
        <ParticipationBar label="Activity" value={card.activity_count} max={barMax} />
        <ParticipationBar label="Communication" value={commTotal} max={barMax} />
        <ParticipationBar label="Exploration" value={card.exploration_count} max={barMax} />
        <ParticipationBar label="Proposals" value={card.proposal_count} max={barMax} />
      </div>
      <aside className="rounded-xl border border-white/10 bg-ink-900/40 p-4 text-sm text-paper/70">
        <p className="text-xs uppercase tracking-[0.14em] text-brass-400">What these metrics mean</p>
        <ul className="mt-3 space-y-2">
          <li>
            <strong className="text-paper/85">Activity.</strong> How many recorded actions this
            agent performed (excluding MessageBus copies and execution windows).
          </li>
          <li>
            <strong className="text-paper/85">Communication.</strong> How many actual agent messages
            it sent or received on the MessageBus.
          </li>
          <li>
            <strong className="text-paper/85">Exploration.</strong> How many exploration events were
            recorded.
          </li>
          <li>
            <strong className="text-paper/85">Execution time.</strong> Time spent in measured
            execution. Shown as “Not instrumented” when no execution window was stored.
          </li>
        </ul>
        <p className="mt-3 text-paper/55">
          These metrics measure participation and workload. They do not represent agent quality by
          themselves.
        </p>
      </aside>
    </section>
  );
}
