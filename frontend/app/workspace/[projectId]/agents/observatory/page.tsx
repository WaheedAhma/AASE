"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { AgentsSubNav } from "@/components/AgentsSubNav";
import { ProjectAgentObservatory } from "@/components/ProjectAgentObservatory";
import { api, type ProjectAgentObservatoryResponse } from "@/lib/api";
import { useAgentObservatory } from "@/lib/useAgentObservatory";

export default function ProjectAgentObservatoryPage() {
  const params = useParams<{ projectId: string }>();
  const [data, setData] = useState<ProjectAgentObservatoryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState("started_at");
  const [order, setOrder] = useState<"asc" | "desc">("desc");
  const [runOffset, setRunOffset] = useState(0);
  const [agentOffset, setAgentOffset] = useState(0);
  const [selectedRunId, setSelectedRunId] = useState("");
  const liveRunId = data?.runs.items.find((row) => row.live)?.run_id;
  const stream = useAgentObservatory(liveRunId);

  const load = useCallback(() => {
    setLoading(true);
    setError(null);
    void api
      .getProjectAgentObservatory(params.projectId, {
        sort_by: sortBy,
        order,
        run_offset: runOffset,
        agent_offset: agentOffset,
        run_limit: 20,
        agent_limit: 100,
      })
      .then((row) => {
        setData(row);
        setLoading(false);
      })
      .catch(() => {
        setData(null);
        setError("Unable to load project observatory.");
        setLoading(false);
      });
  }, [params.projectId, sortBy, order, runOffset, agentOffset]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!selectedRunId && data?.runs.items[0]) {
      setSelectedRunId(data.runs.items[0].run_id);
    }
  }, [data, selectedRunId]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link href={`/workspace/${params.projectId}`} className="text-sm text-brass-400">
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Project Agent Observatory</h1>
        <p className="max-w-3xl text-paper/70">
          Cross-run observable participation and historical telemetry
        </p>
        <AgentsSubNav projectId={params.projectId} />
        <ProjectAgentObservatory
          projectId={params.projectId}
          data={data}
          error={error}
          loading={loading}
          connection={stream.connection}
          liveTick={stream.events.size}
          selectedRunId={selectedRunId}
          loadObservatory={api.getProjectAgentObservatory}
          onSelectRun={setSelectedRunId}
          onRetry={load}
          onSort={(nextSort, nextOrder) => {
            setSortBy(nextSort);
            setOrder(nextOrder);
            setRunOffset(0);
          }}
          onRunPage={setRunOffset}
          onAgentPage={setAgentOffset}
        />
      </div>
    </Shell>
  );
}
