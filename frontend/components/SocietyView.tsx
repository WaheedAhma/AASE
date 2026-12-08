"use client";

import { Background, Controls, ReactFlow, type Edge, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { AgentSpecPayload } from "@/lib/api";

const ROLE_LABEL: Record<string, string> = {
  research: "Finds sources",
  domain_expert: "Knows the market",
  proposer: "Suggests options",
  critic: "Attacks weak plans",
  verifier: "Checks claims",
  judge: "Compares options blindly",
  synthesizer: "Writes the recommendation",
  population: "Public reaction sample",
  orchestrator: "Runs the meeting clock",
};

export function SocietyView({ agents }: { agents: AgentSpecPayload[] }) {
  const nodes: Node[] = agents.map((agent, index) => ({
    id: agent.id,
    position: { x: (index % 4) * 220, y: Math.floor(index / 4) * 120 },
    data: {
      label: `${agent.role}\n${ROLE_LABEL[agent.role] || agent.objective.slice(0, 48)}`,
    },
    style: {
      background: "#1c1915",
      color: "#f4efe6",
      border: "1px solid rgba(196,165,116,0.35)",
      borderRadius: 12,
      padding: 8,
      fontSize: 12,
      width: 180,
      whiteSpace: "pre-wrap" as const,
    },
  }));
  const edges: Edge[] = agents.slice(1).map((agent, index) => ({
    id: `e-${index}`,
    source: agents[index]?.id || agent.id,
    target: agent.id,
    style: { stroke: "rgba(125,155,118,0.5)" },
  }));

  return (
    <div className="space-y-4">
      <ul data-testid="society-roster" className="grid gap-2 text-sm text-paper/80 md:grid-cols-2">
        {agents.map((agent) => {
          const intake = agent.intake;
          return (
            <li key={agent.id} className="rounded-lg border border-white/10 p-3">
              <p className="font-medium text-paper">{agent.role}</p>
              <p className="text-xs text-paper/55">{ROLE_LABEL[agent.role] || agent.objective}</p>
              {agent.viewpoint ? (
                <p className="mt-1 text-xs text-brass-400">View: {agent.viewpoint}</p>
              ) : null}
              {intake ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-sage">
                    System prompt, memory, data
                  </summary>
                  <p className="mt-2 text-[10px] uppercase tracking-[0.14em] text-brass-400">
                    Memory · {intake.memory_scope}
                  </p>
                  <p className="mt-1 text-xs text-paper/60">{intake.memory_rule}</p>
                  <p className="mt-2 text-[10px] uppercase tracking-[0.14em] text-brass-400">
                    System prompt
                  </p>
                  <pre
                    className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-md bg-black/40 p-2 text-[11px] text-paper/80"
                    data-testid={`system-prompt-${agent.id}`}
                  >
                    {intake.system_prompt}
                    {"\n\n"}
                    {intake.role_prompt}
                  </pre>
                  <p className="mt-2 text-[10px] uppercase tracking-[0.14em] text-brass-400">
                    User prompt shape
                  </p>
                  <pre className="mt-1 overflow-x-auto whitespace-pre-wrap rounded-md bg-black/40 p-2 text-[11px] text-paper/70">
                    {intake.user_prompt_shape}
                  </pre>
                  <ul className="mt-2 list-disc pl-4 text-xs text-paper/55">
                    {intake.data_inputs.map((row) => (
                      <li key={row}>{row}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="h-[420px] rounded-2xl border border-white/10" data-testid="society-graph">
        <ReactFlow nodes={nodes} edges={edges} fitView>
          <Background />
          <Controls />
        </ReactFlow>
      </div>
    </div>
  );
}
