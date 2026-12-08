"use client";

import Link from "next/link";

const DONE = new Set(["SYNTHESIZING", "DEGRADED_COMPLETE", "CANCELLED", "FAILED"]);
const chip =
  "shrink-0 whitespace-nowrap rounded-full border border-white/15 px-3 py-1.5 text-xs text-paper/70 hover:border-brass-500/40 hover:text-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-400";

export function RunNav({
  projectId,
  runId,
  state,
}: {
  projectId: string;
  runId: string;
  state?: string;
}) {
  const base = `/workspace/${projectId}/runs/${runId}`;
  const complete = state ? DONE.has(state) : false;
  const items = [
    { href: base, label: complete ? "Recommendation" : "Live progress" },
    { href: `${base}/society`, label: "Strategy team" },
    { href: `${base}/agents`, label: "Agents" },
    { href: `${base}/agents/overview`, label: "Observability Overview" },
    { href: `${base}/agents/timeline`, label: "Unified Timeline" },
    { href: `${base}/agents/search`, label: "Search" },
    { href: `${base}/agents/audit`, label: "Audit" },
    { href: `${base}/agents/health`, label: "Health" },
    { href: `${base}/agents/alerts`, label: "Alerts" },
    { href: `${base}/agents/comparison`, label: "Comparison" },
    { href: `${base}/agents/detail`, label: "Agent Detail" },
    { href: `${base}/agents/transparency`, label: "Transparency" },
    { href: `${base}/agents/profile`, label: "Profile" },
    { href: `${base}/agents/activity`, label: "Activity" },
    { href: `${base}/agents/collaboration`, label: "Collaboration" },
    { href: `${base}/agents/conversation-timeline`, label: "Conversation Timeline" },
    { href: `${base}/agents/research`, label: "Research" },
    { href: `${base}/agents/memory`, label: "Memory" },
    { href: `${base}/agents/performance`, label: "Performance" },
    { href: `${base}/agents/decision`, label: "Decision" },
    { href: `${base}/agents/evidence`, label: "Evidence & Data" },
    { href: `${base}/agents/execution`, label: "Execution" },
    { href: `${base}/agents/trust`, label: "Trust" },
    { href: `${base}/agents/contribution`, label: "Contribution" },
    { href: `${base}/agents/impact`, label: "Impact" },
    { href: `${base}/analytics`, label: "Analytics" },
    { href: `${base}/compare`, label: "Compare" },
    { href: `${base}/scenario`, label: "Scenarios" },
    { href: `${base}/candidates`, label: "Options" },
    { href: `${base}/evidence`, label: "Evidence" },
    { href: `${base}/report`, label: "Launch report" },
  ];
  return (
    <nav className="world-glass rounded-2xl px-2 py-2" aria-label="Run views">
      <div className="world-hscroll">
        {items.map((item) => (
          <Link key={item.href} href={item.href} className={chip}>
            {item.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
