"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { SocietyView } from "@/components/SocietyView";
import { AgentIntakeFlow } from "@/components/AgentIntakeFlow";
import { ConversationLog, type ConversationTurn } from "@/components/ConversationLog";
import { api, type AgentSpecPayload } from "@/lib/api";

export default function SocietyPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [agents, setAgents] = useState<AgentSpecPayload[]>([]);
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getAgents(params.runId)
      .then((row) => setAgents(row.agents))
      .catch((err: Error) => setError(err.message));
    void api
      .getConversation(params.runId)
      .then((row) => setTurns(row.turns))
      .catch(() => undefined);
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
          Every agent on this run speaks in one round, each answering the last teammate. The
          launch report is written from that transcript plus your question and trusted sources.
        </p>
        <RunNav projectId={params.projectId} runId={params.runId} />
        <section className="space-y-3">
          <h2 className="font-serif text-xl text-paper">How information, memory, and prompts move</h2>
          <p className="text-sm text-paper/60">
            Each live speaker gets a built system prompt (meeting) plus a role line from their
            spec. Data arrives as a private trusted pack for the opening; the meeting LLM sees
            the question, that opening, and the last four teammates — not another agent’s
            private memory.
          </p>
          <AgentIntakeFlow />
        </section>
        {error ? <p className="text-sm text-clay">{error}</p> : <SocietyView agents={agents} />}
        <section className="space-y-3">
          <h2 className="font-serif text-2xl text-paper">What they said to each other</h2>
          <ConversationLog turns={turns} />
        </section>
      </div>
    </Shell>
  );
}
