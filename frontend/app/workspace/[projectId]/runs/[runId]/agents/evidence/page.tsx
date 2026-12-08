"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityPageIntro } from "@/components/ObservabilityWorkspace";
import { AgentEvidenceTransparency } from "@/components/AgentEvidenceTransparency";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type AgentEvidenceTransparencyResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
  clearObservabilityFilters,
} from "@/lib/observabilityView";

function EvidencePageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "evidence", run: params.runId }),
    [params.runId, search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const agentId = viewState.agent || "";
  const eventId = viewState.event || "";
  const sourceId = viewState.source || "";
  const evidenceId = viewState.evidence || "";
  const [data, setData] = useState<AgentEvidenceTransparencyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const stream = useAgentObservatory(params.runId, data?.run.state);

  const replace = useCallback(
    (next: {
      agent?: string | null;
      event?: string | null;
      source?: string | null;
      evidence?: string | null;
    }) => {
      const agent = next.agent === undefined ? viewState.agent : next.agent || undefined;
      const event = next.event === undefined ? viewState.event : next.event || undefined;
      const source = next.source === undefined ? viewState.source : next.source || undefined;
      const evidence = next.evidence === undefined ? viewState.evidence : next.evidence || undefined;
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "evidence",
          run: params.runId,
          agent,
          event,
          source,
          evidence,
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
      .getAgentEvidenceTransparency(params.projectId, params.runId, {
        agent_id: agentId || undefined,
        event_id: eventId || undefined,
        source_id: sourceId || undefined,
        evidence_id: evidenceId || undefined,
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
        setError(err instanceof Error ? err.message : "Unable to load agent evidence.");
        setLoading(false);
      });
  }, [agentId, evidenceId, eventId, params.projectId, params.runId, sourceId, viewState.from, viewState.limit, viewState.to]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <ObservabilityPageIntro
          projectId={params.projectId}
          runId={params.runId}
          view="evidence"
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
        <AgentEvidenceTransparency
          projectId={params.projectId}
          runId={params.runId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedAgentId={agentId}
          selectedEventId={eventId}
          selectedSourceId={sourceId}
          selectedEvidenceId={evidenceId}
          viewState={viewState}
          loadEvidence={(projectId, runId, query) =>
            api.getAgentEvidenceTransparency(projectId, runId, {
              ...query,
              agent_id: agentId || query?.agent_id,
              event_id: eventId || query?.event_id,
              source_id: sourceId || query?.source_id,
              evidence_id: evidenceId || query?.evidence_id,
            })
          }
          onSelectAgent={(id) => replace({ agent: id, event: null, source: null, evidence: null })}
          onSelectEvent={(id, sender) => replace({ agent: sender || agentId, event: id })}
          onSelectSource={(id, sender) => replace({ agent: sender || agentId, source: id })}
          onSelectEvidence={(id, sender) => replace({ agent: sender || agentId, evidence: id })}
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearSelection={() => replace({ agent: null, event: null, source: null, evidence: null })}
        />
      </div>
    </Shell>
  );
}

export default function AgentEvidencePage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading agent evidence…</p>}>
      <EvidencePageInner />
    </Suspense>
  );
}
