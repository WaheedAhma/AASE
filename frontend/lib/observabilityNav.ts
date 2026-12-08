import type { ObservabilityView, ObservabilityViewState } from "@/lib/observabilityView";
import { observabilitySurfaceHref } from "@/lib/observabilityView";

export type ObservabilityNavItem = {
  view: ObservabilityView;
  label: string;
  pathSuffix: string;
};

export type ObservabilityNavGroup = {
  id: string;
  label: string;
  items: ObservabilityNavItem[];
};

export const OBSERVABILITY_NAV_GROUPS: ObservabilityNavGroup[] = [
  {
    id: "core",
    label: "Core",
    items: [
      { view: "agent_overview", label: "Observability Overview", pathSuffix: "/overview" },
      { view: "detail", label: "Agent Detail", pathSuffix: "/detail" },
      { view: "activity", label: "Activity", pathSuffix: "/activity" },
      { view: "timeline", label: "Unified Timeline", pathSuffix: "/timeline" },
    ],
  },
  {
    id: "research",
    label: "Research & Knowledge",
    items: [
      { view: "research", label: "Research", pathSuffix: "/research" },
      { view: "evidence", label: "Evidence & Data", pathSuffix: "/evidence" },
      { view: "memory", label: "Memory", pathSuffix: "/memory" },
    ],
  },
  {
    id: "execution",
    label: "Execution & Quality",
    items: [
      { view: "execution", label: "Execution", pathSuffix: "/execution" },
      { view: "performance", label: "Performance", pathSuffix: "/performance" },
      { view: "trust", label: "Trust", pathSuffix: "/trust" },
      { view: "health", label: "Health", pathSuffix: "/health" },
      { view: "alerts", label: "Alerts", pathSuffix: "/alerts" },
    ],
  },
  {
    id: "decision",
    label: "Decision & Impact",
    items: [
      { view: "contribution", label: "Contribution", pathSuffix: "/contribution" },
      { view: "decision", label: "Decision", pathSuffix: "/decision" },
      { view: "impact", label: "Impact", pathSuffix: "/impact" },
      { view: "comparison", label: "Comparison", pathSuffix: "/comparison" },
    ],
  },
  {
    id: "communication",
    label: "Communication",
    items: [
      { view: "collaboration", label: "Collaboration", pathSuffix: "/collaboration" },
      { view: "conversation_timeline", label: "Conversation Timeline", pathSuffix: "/conversation-timeline" },
    ],
  },
  {
    id: "tools",
    label: "Tools",
    items: [
      { view: "search", label: "Search", pathSuffix: "/search" },
      { view: "audit", label: "Audit", pathSuffix: "/audit" },
      { view: "transparency", label: "Transparency", pathSuffix: "/transparency" },
      { view: "profile", label: "Profile", pathSuffix: "/profile" },
    ],
  },
];

export const RELATED_OBSERVABILITY_SURFACES: Partial<Record<ObservabilityView, ObservabilityNavItem[]>> = {
  trust: [
    { view: "evidence", label: "Evidence & Data", pathSuffix: "/evidence" },
    { view: "research", label: "Research", pathSuffix: "/research" },
    { view: "contribution", label: "Contribution", pathSuffix: "/contribution" },
    { view: "decision", label: "Decision", pathSuffix: "/decision" },
  ],
  contribution: [
    { view: "activity", label: "Activity", pathSuffix: "/activity" },
    { view: "evidence", label: "Evidence & Data", pathSuffix: "/evidence" },
    { view: "decision", label: "Decision", pathSuffix: "/decision" },
    { view: "impact", label: "Impact", pathSuffix: "/impact" },
  ],
  decision: [
    { view: "contribution", label: "Contribution", pathSuffix: "/contribution" },
    { view: "impact", label: "Impact", pathSuffix: "/impact" },
    { view: "trust", label: "Trust", pathSuffix: "/trust" },
  ],
  impact: [
    { view: "contribution", label: "Contribution", pathSuffix: "/contribution" },
    { view: "decision", label: "Decision", pathSuffix: "/decision" },
    { view: "comparison", label: "Comparison", pathSuffix: "/comparison" },
  ],
  execution: [
    { view: "performance", label: "Performance", pathSuffix: "/performance" },
    { view: "research", label: "Research", pathSuffix: "/research" },
    { view: "timeline", label: "Unified Timeline", pathSuffix: "/timeline" },
  ],
  health: [
    { view: "alerts", label: "Alerts", pathSuffix: "/alerts" },
    { view: "detail", label: "Agent Detail", pathSuffix: "/detail" },
    { view: "agent_overview", label: "Observability Overview", pathSuffix: "/overview" },
  ],
  audit: [
    { view: "timeline", label: "Unified Timeline", pathSuffix: "/timeline" },
    { view: "search", label: "Search", pathSuffix: "/search" },
  ],
  search: [
    { view: "timeline", label: "Unified Timeline", pathSuffix: "/timeline" },
    { view: "audit", label: "Audit", pathSuffix: "/audit" },
  ],
  alerts: [
    { view: "health", label: "Health", pathSuffix: "/health" },
    { view: "detail", label: "Agent Detail", pathSuffix: "/detail" },
  ],
  detail: [
    { view: "agent_overview", label: "Observability Overview", pathSuffix: "/overview" },
    { view: "timeline", label: "Unified Timeline", pathSuffix: "/timeline" },
    { view: "health", label: "Health", pathSuffix: "/health" },
  ],
  research: [
    { view: "evidence", label: "Evidence & Data", pathSuffix: "/evidence" },
    { view: "memory", label: "Memory", pathSuffix: "/memory" },
  ],
  evidence: [
    { view: "research", label: "Research", pathSuffix: "/research" },
    { view: "trust", label: "Trust", pathSuffix: "/trust" },
  ],
  memory: [
    { view: "research", label: "Research", pathSuffix: "/research" },
    { view: "evidence", label: "Evidence & Data", pathSuffix: "/evidence" },
  ],
  performance: [
    { view: "execution", label: "Execution", pathSuffix: "/execution" },
    { view: "contribution", label: "Contribution", pathSuffix: "/contribution" },
  ],
  activity: [
    { view: "timeline", label: "Unified Timeline", pathSuffix: "/timeline" },
    { view: "detail", label: "Agent Detail", pathSuffix: "/detail" },
  ],
  collaboration: [
    { view: "conversation_timeline", label: "Conversation Timeline", pathSuffix: "/conversation-timeline" },
  ],
  comparison: [
    { view: "impact", label: "Impact", pathSuffix: "/impact" },
    { view: "detail", label: "Agent Detail", pathSuffix: "/detail" },
  ],
  timeline: [
    { view: "search", label: "Search", pathSuffix: "/search" },
    { view: "audit", label: "Audit", pathSuffix: "/audit" },
  ],
  agent_overview: [
    { view: "detail", label: "Agent Detail", pathSuffix: "/detail" },
    { view: "timeline", label: "Unified Timeline", pathSuffix: "/timeline" },
    { view: "transparency", label: "Transparency", pathSuffix: "/transparency" },
  ],
  profile: [
    { view: "transparency", label: "Transparency", pathSuffix: "/transparency" },
    { view: "activity", label: "Activity", pathSuffix: "/activity" },
    { view: "detail", label: "Agent Detail", pathSuffix: "/detail" },
  ],
  transparency: [
    { view: "profile", label: "Profile", pathSuffix: "/profile" },
    { view: "activity", label: "Activity", pathSuffix: "/activity" },
    { view: "agent_overview", label: "Observability Overview", pathSuffix: "/overview" },
  ],
};

export const OBSERVABILITY_PRIVACY_PRIMARY = "Only observable agent metadata is shown.";
export const OBSERVABILITY_PRIVACY_SECONDARY = "Private reasoning and content are excluded.";

export const OBSERVABILITY_SURFACE_TITLES: Partial<Record<ObservabilityView, string>> = {
  agent_overview: "Observability Overview",
  detail: "Agent Detail",
  activity: "Activity",
  timeline: "Unified Timeline",
  research: "Research",
  evidence: "Evidence & Data",
  memory: "Memory",
  execution: "Execution",
  performance: "Performance",
  trust: "Trust",
  health: "Health",
  alerts: "Alerts",
  contribution: "Contribution",
  decision: "Decision",
  impact: "Impact",
  comparison: "Comparison",
  collaboration: "Collaboration",
  conversation_timeline: "Conversation Timeline",
  search: "Search",
  audit: "Audit",
  transparency: "Transparency",
  profile: "Profile",
};

export function allObservabilityNavItems(): ObservabilityNavItem[] {
  return OBSERVABILITY_NAV_GROUPS.flatMap((group) => group.items);
}

export function observabilityNavHref(
  projectId: string,
  runId: string,
  item: ObservabilityNavItem,
  viewState?: ObservabilityViewState,
): string {
  const base = `/workspace/${projectId}/runs/${runId}/agents${item.pathSuffix}`;
  if (!viewState) return base;
  return observabilitySurfaceHref(projectId, item.view, { ...viewState, run: viewState.run || runId });
}

export function extraAgentWorkspaceHref(
  projectId: string,
  runId: string,
  pathSuffix: string,
  viewState?: ObservabilityViewState,
): string {
  const base = `/workspace/${projectId}/runs/${runId}/agents${pathSuffix}`;
  if (!viewState) return base;
  const agent = viewState.agent || viewState.agents?.[0];
  const params = new URLSearchParams();
  if (agent) params.set("agent", agent);
  if (agent && viewState.event) params.set("event", viewState.event);
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

export function liveStateCopy(
  connection?: string,
  live?: boolean,
  terminal?: boolean,
): string | null {
  if (connection === "interrupted") return "Connection interrupted";
  if (connection === "restored") return "Live updates restored";
  if (live) return "● Live";
  if (terminal) return "Run completed";
  return null;
}
