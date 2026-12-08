"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { WorldShell } from "@/components/WorldShell";
import { IcsNotice } from "@/components/IcsNotice";
import { RunLiveStatus } from "@/components/RunLiveStatus";
import { RunNav } from "@/components/RunNav";
import { LaunchReport } from "@/components/LaunchReport";
import { LiveAgentWorld } from "@/components/LiveAgentWorld";
import { api, type DecisionPack, type Run } from "@/lib/api";

const DONE = new Set(["SYNTHESIZING", "DEGRADED_COMPLETE"]);

export default function RunStatusPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [run, setRun] = useState<Run | null>(null);
  const [pack, setPack] = useState<DecisionPack | null>(null);

  useEffect(() => {
    let cancelled = false;
    const timer: { id?: number } = {};
    const load = async () => {
      try {
        const row = await api.getRun(params.runId);
        if (cancelled) return;
        setRun(row);
        if (DONE.has(row.state)) {
          try {
            const result = await api.getResult(params.runId);
            if (!cancelled) {
              setPack(result);
              if (timer.id != null) window.clearInterval(timer.id);
            }
          } catch {
            /* pack may lag a moment behind SYNTHESIZING */
          }
        }
        if (row.state === "FAILED" || row.state === "CANCELLED") {
          if (timer.id != null) window.clearInterval(timer.id);
        }
      } catch {
        return;
      }
    };
    void load();
    timer.id = window.setInterval(() => {
      void load();
    }, 1500);
    return () => {
      cancelled = true;
      if (timer.id != null) window.clearInterval(timer.id);
    };
  }, [params.runId]);

  const evidenceHref = `/workspace/${params.projectId}/runs/${params.runId}/evidence`;

  return (
    <WorldShell projectId={params.projectId} runId={params.runId}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href={`/workspace/${params.projectId}`} className="text-sm text-neon-cyan">
            ← Back to workspace
          </Link>
          <p className="text-xs uppercase tracking-[0.16em] text-paper/45">
            {DONE.has(run?.state || "") ? "Your recommendation" : "Working the question"}
          </p>
        </div>
        <RunNav projectId={params.projectId} runId={params.runId} state={run?.state} />
        <IcsNotice />
        <LiveAgentWorld
          projectId={params.projectId}
          runId={params.runId}
          question={run?.query}
          pack={pack}
        />
        {pack ? (
          <LaunchReport pack={pack} evidenceHref={evidenceHref} />
        ) : (
          <RunLiveStatus runId={params.runId} initial={run ?? undefined} disableEventSource />
        )}
      </div>
    </WorldShell>
  );
}
