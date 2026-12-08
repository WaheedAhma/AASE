"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityPageIntro } from "@/components/ObservabilityWorkspace";
import { AgentUnifiedTimeline } from "@/components/AgentUnifiedTimeline";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type AgentUnifiedTimelineResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
  clearObservabilityFilters,
} from "@/lib/observabilityView";

function TimelinePageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "timeline", run: params.runId }),
    [params.runId, search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const agentId = viewState.agent || "";
  const eventId = viewState.event || "";
  const [data, setData] = useState<AgentUnifiedTimelineResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId, data?.run.state);

  const replace = useCallback(
    (next: { agent?: string | null; event?: string | null; category?: string | null }) => {
      const agent = next.agent === undefined ? viewState.agent : next.agent || undefined;
      const event = next.event === undefined ? viewState.event : next.event || undefined;
      const category = next.category === undefined ? viewState.category : next.category || undefined;
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "timeline",
          run: params.runId,
          agent,
          event,
          category,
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
      .getAgentUnifiedTimeline(params.projectId, params.runId, {
        agent_id: agentId || undefined,
        event_id: eventId || undefined,
        category: viewState.category,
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
        setError(err instanceof Error ? err.message : "Unable to load unified timeline.");
        setLoading(false);
      });
  }, [agentId, eventId, params.projectId, params.runId, viewState.category, viewState.from, viewState.limit, viewState.offset, viewState.to]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <ObservabilityPageIntro
          projectId={params.projectId}
          runId={params.runId}
          view="timeline"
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
        <AgentUnifiedTimeline
          projectId={params.projectId}
          runId={params.runId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedAgentId={agentId}
          selectedEventId={eventId}
          selectedCategory={viewState.category}
          viewState={viewState}
          loadTimeline={api.getAgentUnifiedTimeline}
          onSelectAgent={(id) => replace({ agent: id || null, event: null })}
          onSelectEvent={(id, sender) => replace({ agent: sender || agentId, event: id })}
          onSelectCategory={(id) => replace({ category: id })}
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearSelection={() => replace({ agent: null, event: null })}
        />
      </div>
    </Shell>
  );
}

export default function AgentUnifiedTimelinePage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading unified timeline…</p>}>
      <TimelinePageInner />
    </Suspense>
  );
}
