"use client";

import { Suspense, useCallback, useMemo } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { AgentReplayPanel } from "@/components/AgentReplayPanel";
import { extraAgentWorkspaceHref } from "@/lib/observabilityNav";
import { api } from "@/lib/api";
import { parseObservabilityViewState } from "@/lib/observabilityView";
import { sortedFeed } from "@/lib/observatory";
import { useAgentObservatory } from "@/lib/useAgentObservatory";

function ReplayPageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(() => {
    const raw = new URLSearchParams(search.toString());
    raw.set("run", params.runId);
    const parsed = parseObservabilityViewState(raw);
    return { run: params.runId, agent: parsed.agent, event: parsed.event };
  }, [params.runId, search]);
  const agentId = viewState.agent || "";
  const eventId = viewState.event || "";
  const stream = useAgentObservatory(params.runId);
  const liveEvents = useMemo(() => sortedFeed(stream.events), [stream.events]);

  const onEventIdChange = useCallback(
    (next: string | null) => {
      const query = new URLSearchParams();
      if (agentId) query.set("agent", agentId);
      if (agentId && next) query.set("event", next);
      const suffix = query.toString() ? `?${query.toString()}` : "";
      router.replace(`/workspace/${params.projectId}/runs/${params.runId}/agents/replay${suffix}`, { scroll: false });
    },
    [agentId, params.projectId, params.runId, router],
  );

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link
          href={extraAgentWorkspaceHref(params.projectId, params.runId, "/overview", viewState)}
          className="text-sm text-brass-400"
        >
          ← Observability Overview
        </Link>
        <h1 className="font-serif text-4xl text-paper">Replay</h1>
        <p className="max-w-3xl text-paper/70">
          Chronological recorded activity for one agent on this run.
        </p>
        <RunNav projectId={params.projectId} runId={params.runId} />
        <AgentsSubNav
          projectId={params.projectId}
          runId={params.runId}
          viewState={viewState}
          runState={stream.runState}
          connection={stream.connection}
          live={stream.connection === "live" || stream.connection === "restored"}
          terminal={stream.connection === "closed"}
        />
        {!agentId ? (
          <p className="text-sm text-paper/55" data-testid="replay-missing-agent">
            Select an agent from the workspace to open replay.
          </p>
        ) : (
          <AgentReplayPanel
            runId={params.runId}
            agentId={agentId}
            projectId={params.projectId}
            liveEvents={liveEvents}
            liveTick={liveEvents.length}
            runState={stream.runState}
            connection={stream.connection}
            communicationsHref={extraAgentWorkspaceHref(params.projectId, params.runId, "/communications", viewState)}
            discussionHref={extraAgentWorkspaceHref(params.projectId, params.runId, "/discussion", viewState)}
            evidenceHref={`/workspace/${params.projectId}/runs/${params.runId}/evidence`}
            candidatesHref={`/workspace/${params.projectId}/runs/${params.runId}/candidates`}
            loadReplay={api.getAgentReplay}
            initialEventId={eventId}
            onEventIdChange={onEventIdChange}
          />
        )}
      </div>
    </Shell>
  );
}

export default function AgentReplayPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading replay…</p>}>
      <ReplayPageInner />
    </Suspense>
  );
}
