"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { SocietyView } from "@/components/SocietyView";
import { api, type AgentSpecPayload } from "@/lib/api";

export default function SocietyPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [agents, setAgents] = useState<AgentSpecPayload[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getAgents(params.runId)
      .then((row) => setAgents(row.agents))
      .catch((err: Error) => setError(err.message));
  }, [params.runId]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link
          href={`/workspace/${params.projectId}/runs/${params.runId}`}
          className="text-sm text-brass-400"
        >
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Strategy team</h1>
        <p className="text-paper/70">
          Who is working this question. Technical role names are shown here on purpose.
        </p>
        <RunNav projectId={params.projectId} runId={params.runId} />
        {error ? <p className="text-sm text-clay">{error}</p> : <SocietyView agents={agents} />}
      </div>
    </Shell>
  );
}
