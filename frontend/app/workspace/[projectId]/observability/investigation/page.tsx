"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ObservabilityInvestigation } from "@/components/ObservabilityInvestigation";
import { SavedObservabilityView } from "@/components/SavedObservabilityView";
import { api, type Project, type ObservabilityInvestigationResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";
import {
  buildObservabilityViewUrl,
  clearObservabilityFilters,
  clearObservabilitySelection,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
} from "@/lib/observabilityView";

function InvestigationPageInner() {
  const params = useParams<{ projectId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(
    () => parseObservabilitySearch(search, { view: "investigation" }),
    [search],
  );
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const runId = viewState.run || "";
  const agentId = viewState.agent || "";
  const eventId = viewState.event || "";
  const [project, setProject] = useState<Project | null>(null);
  const [data, setData] = useState<ObservabilityInvestigationResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const liveRunId = data?.run?.live ? data.run.run_id : data?.runs.find((row) => row.live)?.run_id;
  const stream = useAgentObservatory(liveRunId);

  const query = useCallback(
    () => ({
      run_id: runId || undefined,
      agent_id: agentId || undefined,
      event_id: eventId || undefined,
    }),
    [runId, agentId, eventId],
  );

  const replace = useCallback(
    (next: { run?: string | null; agent?: string | null; event?: string | null }) => {
      const run = next.run === undefined ? viewState.run : next.run || undefined;
      const agent = next.agent === undefined ? viewState.agent : next.agent || undefined;
      const event = next.event === undefined ? viewState.event : next.event || undefined;
      router.replace(
        buildObservabilityViewUrl(params.projectId, {
          ...viewState,
          view: "investigation",
          run,
          agent,
          event,
        }),
        { scroll: false },
      );
    },
    [params.projectId, router, viewState],
  );

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void api
      .getProjectInvestigation(params.projectId, query())
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setData(null);
        const raw = err instanceof Error ? err.message : "";
        setError(raw || "Unable to load observability investigation.");
        setLoading(false);
      });
  }, [params.projectId, query]);

  useEffect(() => {
    void api
      .getProject(params.projectId)
      .then(setProject)
      .catch(() => setProject(null));
  }, [params.projectId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link href={`/workspace/${params.projectId}/observability`} className="text-sm text-brass-400">
          ← Project Observability
        </Link>
        <h1 className="font-serif text-4xl text-paper">Observability Investigation</h1>
        {project ? <p className="text-xs text-paper/45">{project.name}</p> : null}
        <AgentsSubNav projectId={params.projectId} />
        <SavedObservabilityView
          projectId={params.projectId}
          viewState={viewState}
          runState={data?.run?.state}
          eventType={data?.event?.type}
          eventStage={data?.event?.stage}
          onReset={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearFilters={() =>
            router.replace(
              buildObservabilityViewUrl(params.projectId, {
                ...clearObservabilityFilters(viewState),
                view: "investigation",
              }),
              { scroll: false },
            )
          }
        />
        <ObservabilityInvestigation
          projectId={params.projectId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedRunId={runId}
          selectedAgentId={agentId}
          selectedEventId={eventId}
          viewState={viewState}
          loadInvestigation={(projectId, extra) => api.getProjectInvestigation(projectId, { ...query(), ...extra })}
          onSelectRun={(id) => replace({ run: id, agent: null, event: null })}
          onSelectAgent={(id) => replace({ agent: id, event: null })}
          onSelectEvent={(id) => replace({ event: id })}
          onRetry={load}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearSelection={() =>
            router.replace(
              buildObservabilityViewUrl(params.projectId, {
                ...clearObservabilitySelection(viewState),
                view: "investigation",
              }),
              { scroll: false },
            )
          }
          onNavigate={(href) => router.replace(href, { scroll: false })}
        />
      </div>
    </Shell>
  );
}

export default function ObservabilityInvestigationPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading observability investigation…</p>}>
      <InvestigationPageInner />
    </Suspense>
  );
}
