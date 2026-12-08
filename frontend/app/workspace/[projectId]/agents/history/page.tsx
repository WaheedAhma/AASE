"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { HistoricalAgentPanel } from "@/components/HistoricalAgentPanel";
import { api, type HistoricalAgentResponse, type HistoricalProjectAgentsResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";

function HistoryPageInner() {
  const params = useParams<{ projectId: string }>();
  const search = useSearchParams();
  const initialAgent = search.get("agent") || "";
  const [roster, setRoster] = useState<HistoricalProjectAgentsResponse | null>(null);
  const [history, setHistory] = useState<HistoricalAgentResponse | null>(null);
  const [agentId, setAgentId] = useState(initialAgent);
  const [sortBy, setSortBy] = useState("started_at");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const liveRunId = history?.runs.find((row) => row.live)?.run_id;
  const stream = useAgentObservatory(liveRunId);

  const loadRoster = useCallback(() => {
    void api.getProjectAgentHistoryRoster(params.projectId).then(setRoster).catch(() => setRoster(null));
  }, [params.projectId]);

  const loadHistory = useCallback(
    (id: string) => {
      if (!id) {
        setHistory(null);
        setLoading(false);
        setError(null);
        return;
      }
      setLoading(true);
      setError(null);
      void api
        .getProjectAgentHistory(params.projectId, id, { sort_by: sortBy, order, offset, limit: 50 })
        .then((row) => {
          setHistory(row);
          setLoading(false);
        })
        .catch(() => {
          setHistory(null);
          setError("Unable to load historical agent data.");
          setLoading(false);
        });
    },
    [params.projectId, sortBy, order, offset],
  );

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  useEffect(() => {
    if (!agentId) {
      setLoading(false);
      return;
    }
    loadHistory(agentId);
  }, [agentId, loadHistory]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link href={`/workspace/${params.projectId}`} className="text-sm text-brass-400">
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Historical Agent Observatory</h1>
        <p className="max-w-3xl text-paper/70">Observable agent participation across previous runs</p>
        <AgentsSubNav projectId={params.projectId} />
        <HistoricalAgentPanel
          projectId={params.projectId}
          roster={roster}
          history={history}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          loadHistory={api.getProjectAgentHistory}
          onSelectAgent={(id) => {
            setOffset(0);
            setAgentId(id);
          }}
          onRetry={() => (agentId ? loadHistory(agentId) : loadRoster())}
          onSort={(nextSort, nextOrder) => {
            setSortBy(nextSort);
            setOrder(nextOrder);
            setOffset(0);
          }}
          onPage={setOffset}
        />
      </div>
    </Shell>
  );
}

export default function HistoricalAgentsPage() {
  return (
    <Suspense fallback={<p className="px-6 py-12 text-sm text-paper/55">Loading historical agent data…</p>}>
      <HistoryPageInner />
    </Suspense>
  );
}
