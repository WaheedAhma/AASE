"use client";

import Link from "next/link";

const DONE = new Set(["SYNTHESIZING", "DEGRADED_COMPLETE", "CANCELLED", "FAILED"]);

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
    { href: `${base}/scenario`, label: "Scenarios" },
    { href: `${base}/candidates`, label: "Options" },
    { href: `${base}/evidence`, label: "Evidence" },
    { href: `${base}/report`, label: "Launch report" },
  ];
  return (
    <nav className="flex flex-wrap gap-3 text-sm" aria-label="Run views">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="rounded-full border border-white/15 px-3 py-1 text-paper/70 hover:border-brass-500/40 hover:text-paper"
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
