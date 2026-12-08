"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityPageIntro } from "@/components/ObservabilityWorkspace";
import { AgentMemoryTransparency } from "@/components/AgentMemoryTransparency";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type AgentMemoryTransparencyResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
  clearObservabilityFilters,
} from "@/lib/observabilityView";

function MemoryPageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "memory", run: params.runId }),
    [params.runId, search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const agentId = viewState.agent || "";
  const memoryId = viewState.memory || "";
  const eventId = viewState.event || "";
  const [data, setData] = useState<AgentMemoryTransparencyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId, data?.run.state);

  const replace = useCallback(
    (next: { agent?: string | null; memory?: string | null; event?: string | null }) => {
      const agent = next.agent === undefined ? viewState.agent : next.agent || undefined;
      const memory = next.memory === undefined ? viewState.memory : next.memory || undefined;
      const event = next.event === undefined ? viewState.event : next.event || undefined;
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "memory",
          run: params.runId,
          agent,
          memory,
          event,
        }),
        { scroll: false },
      );
    },
    [params.projectId, params.runId, router, viewState],
  );

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void api
      .getAgentMemoryTransparency(params.projectId, params.runId, {
        agent_id: agentId || undefined,
        memory_id: memoryId || undefined,
        event_id: eventId || undefined,
        from: viewState.from,
        to: viewState.to,
        limit: viewState.limit,
      })
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setData(null);
        setError(err instanceof Error ? err.message : "Unable to load agent memory.");
        setLoading(false);
      });
  }, [agentId, eventId, memoryId, params.projectId, params.runId, viewState.from, viewState.limit, viewState.to]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <ObservabilityPageIntro
          projectId={params.projectId}
          runId={params.runId}
          view="memory"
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
          eventType={data?.selected_event?.category}
          eventStage={data?.selected_event?.stage}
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
        <AgentMemoryTransparency
          projectId={params.projectId}
          runId={params.runId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedAgentId={agentId}
          selectedMemoryId={memoryId}
          selectedEventId={eventId}
          viewState={viewState}
          loadMemory={(projectId, runId, query) =>
            api.getAgentMemoryTransparency(projectId, runId, {
              ...query,
              agent_id: agentId || query?.agent_id,
              memory_id: memoryId || query?.memory_id,
              event_id: eventId || query?.event_id,
            })
          }
          onSelectAgent={(id) => replace({ agent: id, memory: null, event: null })}
          onSelectMemory={(id, sender) => replace({ agent: sender || agentId, memory: id })}
          onSelectEvent={(id, sender) => replace({ agent: sender || agentId, event: id })}
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearSelection={() => replace({ agent: null, memory: null, event: null })}
        />
      </div>
    </Shell>
  );
}

export default function AgentMemoryPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading agent memory…</p>}>
      <MemoryPageInner />
    </Suspense>
  );
}
