"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityPageIntro } from "@/components/ObservabilityWorkspace";
import { AgentComparisonTransparency } from "@/components/AgentComparisonTransparency";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type AgentObservabilityComparisonResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
  clearObservabilityFilters,
} from "@/lib/observabilityView";

function ComparisonPageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "comparison", run: params.runId }),
    [params.runId, search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const selectedAgents = useMemo(
    () => (viewState.agents?.length ? viewState.agents : viewState.agent ? [viewState.agent] : []),
    [viewState.agent, viewState.agents],
  );
  const eventId = viewState.event || "";
  const [data, setData] = useState<AgentObservabilityComparisonResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId, data?.run.state);

  const replace = useCallback(
    (next: {
      agents?: string[] | null;
      event?: string | null;
      from?: string | null;
      to?: string | null;
      offset?: number | null;
    }) => {
      const agents = next.agents === undefined ? selectedAgents : next.agents || [];
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "comparison",
          run: params.runId,
          agent: agents[0],
          agents,
          event: next.event === undefined ? viewState.event : next.event || undefined,
          from: next.from === undefined ? viewState.from : next.from || undefined,
          to: next.to === undefined ? viewState.to : next.to || undefined,
          offset: next.offset === undefined ? viewState.offset : next.offset ?? undefined,
        }),
        { scroll: false },
      );
    },
    [params.projectId, params.runId, router, selectedAgents, viewState],
  );

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void api
      .getAgentObservabilityComparison(params.projectId, params.runId, {
        agent_ids: selectedAgents.length ? selectedAgents : undefined,
        event_id: eventId || undefined,
        from: viewState.from,
        to: viewState.to,
        limit: viewState.limit,
        offset: viewState.offset,
      })
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setData(null);
        setError(err instanceof Error ? err.message : "Unable to load agent comparison.");
        setLoading(false);
      });
  }, [eventId, params.projectId, params.runId, selectedAgents, viewState.from, viewState.limit, viewState.offset, viewState.to]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <ObservabilityPageIntro
          projectId={params.projectId}
          runId={params.runId}
          view="comparison"
          viewState={viewState}
        />
        <RunNav projectId={params.projectId} runId={params.runId} state={data?.run.state} />
        <AgentsSubNav
          projectId={params.projectId}
          runId={params.runId}
          viewState={viewState}
          runState={data?.run.state}
          connection={stream.connection}
          live={Boolean(data?.live)}
          loading={loading}
          terminal={data?.run.terminal}
        />
        <SavedObservabilityView
          projectId={params.projectId}
          viewState={viewState}
          runState={data?.run.state}
          eventType={data?.selected_event?.event_type}
          eventStage={undefined}
          onReset={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearFilters={() =>
            router.replace(
              buildObservabilityViewUrl(params.projectId, {
                ...clearObservabilityFilters(viewState),
                view: viewState.view,
                run: params.runId,
              }),
              { scroll: false },
            )
          }
        />
        <AgentComparisonTransparency
          projectId={params.projectId}
          runId={params.runId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedAgentIds={selectedAgents}
          selectedEventId={eventId}
          viewState={viewState}
          loadComparison={api.getAgentObservabilityComparison}
          onToggleAgent={(id) => {
            const next = selectedAgents.includes(id) ? selectedAgents.filter((item) => item !== id) : [...selectedAgents, id];
            replace({ agents: next, event: null, offset: 0 });
          }}
          onSelectEvent={(id, agentId) => replace({ agents: agentId ? [...new Set([...selectedAgents, agentId])] : selectedAgents, event: id })}
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearSelection={() => replace({ agents: [], event: null })}
        />
      </div>
    </Shell>
  );
}

export default function AgentComparisonPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading agent comparison…</p>}>
      <ComparisonPageInner />
    </Suspense>
  );
}
