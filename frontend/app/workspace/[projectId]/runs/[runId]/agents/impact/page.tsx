"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityPageIntro } from "@/components/ObservabilityWorkspace";
import { AgentImpactTransparency } from "@/components/AgentImpactTransparency";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type AgentImpactTransparencyResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
  clearObservabilityFilters,
} from "@/lib/observabilityView";

function ImpactPageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "impact", run: params.runId }),
    [params.runId, search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const agentId = viewState.agent || "";
  const eventId = viewState.event || "";
  const candidateId = viewState.candidate || "";
  const [data, setData] = useState<AgentImpactTransparencyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId, data?.run.state);

  const replace = useCallback(
    (next: { agent?: string | null; event?: string | null; candidate?: string | null }) => {
      const agent = next.agent === undefined ? viewState.agent : next.agent || undefined;
      const event = next.event === undefined ? viewState.event : next.event || undefined;
      const candidate = next.candidate === undefined ? viewState.candidate : next.candidate || undefined;
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "impact",
          run: params.runId,
          agent,
          event,
          candidate,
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
      .getAgentImpactTransparency(params.projectId, params.runId, {
        agent_id: agentId || undefined,
        event_id: eventId || undefined,
        candidate_id: candidateId || undefined,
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
        setError(err instanceof Error ? err.message : "Unable to load agent impact.");
        setLoading(false);
      });
  }, [agentId, candidateId, eventId, params.projectId, params.runId, viewState.from, viewState.limit, viewState.to]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <ObservabilityPageIntro
          projectId={params.projectId}
          runId={params.runId}
          view="impact"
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
        <AgentImpactTransparency
          projectId={params.projectId}
          runId={params.runId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedAgentId={agentId}
          selectedEventId={eventId}
          selectedCandidateId={candidateId}
          viewState={viewState}
          loadImpact={(projectId, runId, query) =>
            api.getAgentImpactTransparency(projectId, runId, {
              ...query,
              agent_id: agentId || query?.agent_id,
              event_id: eventId || query?.event_id,
              candidate_id: candidateId || query?.candidate_id,
            })
          }
          onSelectAgent={(id) => replace({ agent: id, event: null, candidate: null })}
          onSelectEvent={(id, sender) => replace({ agent: sender || agentId, event: id })}
          onSelectCandidate={(id) => replace({ agent: agentId, candidate: id })}
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearSelection={() => replace({ agent: null, event: null, candidate: null })}
        />
      </div>
    </Shell>
  );
}

export default function AgentImpactPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading agent impact…</p>}>
      <ImpactPageInner />
    </Suspense>
  );
}
