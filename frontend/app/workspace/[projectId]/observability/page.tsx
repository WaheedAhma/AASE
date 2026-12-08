"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ProjectObservabilityOverview } from "@/components/ProjectObservabilityOverview";
import { api, type Project, type ProjectOverviewResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import {
  buildObservabilityViewUrl,
  clearObservabilityFilters,
  parseObservabilitySearch,
  resetObservabilityViewUrl,
} from "@/lib/observabilityView";
import { useCanonicalObservabilityUrl } from "@/lib/useCanonicalObservabilityUrl";

function ProjectObservabilityPageInner() {
  const params = useParams<{ projectId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const viewState = useMemo(() => parseObservabilitySearch(search, { view: "overview" }), [search]);
  useCanonicalObservabilityUrl(params.projectId, viewState);
  const [project, setProject] = useState<Project | null>(null);
  const [data, setData] = useState<ProjectOverviewResponse | null>(null);
  const [selectedRunId, setSelectedRunId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const liveRunId = data?.runs.find((row) => row.live)?.run_id;
  const stream = useAgentObservatory(liveRunId);

  const replaceState = useCallback(
    (next: Parameters<typeof buildObservabilityViewUrl>[1]) => {
      router.replace(buildObservabilityViewUrl(params.projectId, { ...viewState, view: "overview", ...next }), {
        scroll: false,
      });
    },
    [params.projectId, router, viewState],
  );

  const query = useCallback(
    () => ({
      run_limit: viewState.limit,
      state: viewState.state,
      from: viewState.from,
      to: viewState.to,
    }),
    [viewState.from, viewState.limit, viewState.state, viewState.to],
  );

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void api
      .getProjectObservability(params.projectId, query())
      .then((row) => {
        setData(row);
        setLoading(false);
        setSelectedRunId((current) => {
          if (current && row.runs.some((item) => item.run_id === current)) return current;
          return row.runs[0]?.run_id || "";
        });
      })
      .catch(() => {
        setData(null);
        setError("Unable to load project observability.");
        setLoading(false);
      });
  }, [params.projectId, query]);

  useEffect(() => {
    void api.getProject(params.projectId).then(setProject).catch(() => setProject(null));
  }, [params.projectId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link href={`/workspace/${params.projectId}`} className="text-sm text-brass-400">
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Project Observability</h1>
        {project ? <p className="text-xs text-paper/45">{project.name}</p> : null}
        <AgentsSubNav projectId={params.projectId} />
        <p className="text-sm">
          <Link href={`/workspace/${params.projectId}/observability/drilldown`} className="text-brass-400">
            Open drill-down
          </Link>
        </p>
        <ProjectObservabilityOverview
          projectId={params.projectId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedRunId={selectedRunId}
          viewState={viewState}
          loadOverview={(projectId, extra) => api.getProjectObservability(projectId, { ...query(), ...extra })}
          onSelectRun={setSelectedRunId}
          onRetry={load}
          onState={(next) => replaceState({ state: next === "all" ? undefined : next })}
          onRange={(next) => replaceState({ limit: next })}
          onDates={(nextFrom, nextTo) => replaceState({ from: nextFrom || undefined, to: nextTo || undefined })}
          onResetView={() => router.replace(resetObservabilityViewUrl(params.projectId), { scroll: false })}
          onClearFilters={() =>
            router.replace(buildObservabilityViewUrl(params.projectId, clearObservabilityFilters(viewState)), {
              scroll: false,
            })
          }
        />
      </div>
    </Shell>
  );
}

export default function ProjectObservabilityPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading project observability…</p>}>
      <ProjectObservabilityPageInner />
    </Suspense>
  );
}
