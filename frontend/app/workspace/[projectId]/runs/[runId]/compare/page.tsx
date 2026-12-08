"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { RunComparisonPanel } from "@/components/RunComparisonPanel";
import { api, type Run, type RunCompareResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";

function ComparePageInner() {
  const params = useParams<{ projectId: string; runId: string }>();
  const search = useSearchParams();
  const [runs, setRuns] = useState<Run[]>([]);
  const [data, setData] = useState<RunCompareResponse | null>(null);
  const [runA, setRunA] = useState(params.runId);
  const [runB, setRunB] = useState(search.get("other") || "");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const streamA = useAgentObservatory(runA);
  const streamB = useAgentObservatory(runB || undefined);
  const liveTick = streamA.events.size + streamB.events.size;
  const liveState = streamA.runState || streamB.runState;

  const load = useCallback(() => {
    if (!runA || !runB) {
      setLoading(false);
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    void api
      .compareRuns(runA, runB)
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch(() => {
        setData(null);
        setError("Unable to load run comparison.");
        setLoading(false);
      });
  }, [runA, runB]);

  useEffect(() => {
    void api.listRuns(params.projectId).then((rows) => {
      setRuns(rows);
      setRunB((current) => {
        if (current && rows.some((row) => row.id === current && row.id !== runA)) return current;
        const next = rows.find((row) => row.id !== runA);
        return next?.id || "";
      });
    });
  }, [params.projectId, runA]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link href={`/workspace/${params.projectId}/runs/${params.runId}`} className="text-sm text-brass-400">
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Run Comparison</h1>
        <RunNav projectId={params.projectId} runId={params.runId} state={liveState} />
        <RunComparisonPanel
          projectId={params.projectId}
          data={data}
          runs={runs}
          error={error}
          loading={loading}
          connection={streamA.connection === "live" || streamB.connection === "live" ? "live" : streamA.connection}
          liveTick={liveTick}
          selectedA={runA}
          selectedB={runB}
          loadComparison={api.compareRuns}
          onSelectA={setRunA}
          onSelectB={setRunB}
          onRetry={load}
        />
      </div>
    </Shell>
  );
}

export default function RunComparePage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading run comparison…</p>}>
      <ComparePageInner />
    </Suspense>
  );
}
