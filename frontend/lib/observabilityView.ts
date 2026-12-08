export type ObservabilityView =
  | "overview"
  | "drilldown"
  | "investigation"
  | "transparency"
  | "profile"
  | "activity"
  | "collaboration"
  | "conversation_timeline"
  | "research"
  | "memory"
  | "performance"
  | "decision"
  | "evidence"
  | "execution"
  | "trust"
  | "contribution"
  | "impact"
  | "agent_overview"
  | "timeline"
  | "search"
  | "audit"
  | "health"
  | "alerts"
  | "comparison"
  | "detail";

export type ObservabilityViewState = {
  view?: ObservabilityView;
  run?: string;
  agent?: string;
  agents?: string[];
  communication?: string;
  event?: string;
  source?: string;
  evidence?: string;
  memory?: string;
  candidate?: string;
  stage?: string;
  type?: string;
  category?: string;
  sort?: string;
  order?: "asc" | "desc";
  from?: string;
  to?: string;
  state?: string;
  status?: string;
  q?: string;
  format?: string;
  domain?: string;
  severity?: string;
  limit?: number;
  offset?: number;
};

export const OBSERVABILITY_VIEW_KEYS = [
  "view",
  "run",
  "agent",
  "communication",
  "event",
  "source",
  "evidence",
  "memory",
  "candidate",
  "stage",
  "type",
  "category",
  "sort",
  "order",
  "from",
  "to",
  "state",
  "status",
  "q",
  "format",
  "domain",
  "severity",
  "limit",
  "offset",
] as const;

const VIEWS = new Set<string>([
  "overview",
  "drilldown",
  "investigation",
  "transparency",
  "profile",
  "activity",
  "collaboration",
  "conversation_timeline",
  "research",
  "memory",
  "performance",
  "decision",
  "evidence",
  "execution",
  "trust",
  "contribution",
  "impact",
  "agent_overview",
  "timeline",
  "search",
  "audit",
  "health",
  "alerts",
  "comparison",
  "detail",
]);
const STAGES = new Set(["explore", "meeting", "decision", "synthesis"]);
const TYPES = new Set([
  "conversation",
  "exploration",
  "proposal",
  "critique",
  "communication",
  "communication_sent",
  "communication_received",
  "memory_retrieval",
  "execution",
  "model_call",
  "candidate",
  "final_output",
  "agent_started",
  "agent_completed",
  "agent_failed",
]);
const CATEGORIES = new Set([
  "agent",
  "memory",
  "communication",
  "conversation",
  "execution",
  "system",
  "research",
  "decision",
  "model",
]);
const ALERT_DOMAINS = new Set([
  "activity",
  "research",
  "evidence",
  "memory",
  "execution",
  "performance",
  "trust",
  "contribution",
  "decision",
  "impact",
  "collaboration",
  "result",
]);
const ALERT_SEVERITIES = new Set(["info", "warning"]);
const UNIFIED_CATEGORIES = new Set([
  "activity",
  "research",
  "evidence",
  "memory",
  "communication",
  "execution",
  "model_call",
  "conversation",
  "contribution",
  "decision",
  "trust",
  "impact",
  "result",
]);
const TIMELINE_CATEGORIES = new Set([
  "agent_activity",
  "research",
  "memory",
  "communication",
  "conversation",
  "proposal",
  "critique",
  "decision",
  "result",
]);
const SORTS = new Set([
  "started_at",
  "duration",
  "activity_count",
  "communications",
  "memory_used",
  "model_calls",
  "execution_duration",
  "agent_id",
]);
const ORDERS = new Set(["asc", "desc"]);
const FORMATS = new Set(["json", "csv"]);
const STATES = new Set(["completed", "failed", "cancelled", "degraded", "active", "synthesizing"]);
const LIMITS = new Set([10, 20, 50, 100]);
const ID_MAX = 128;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const FILTER_KEYS = ["stage", "type", "category", "sort", "order", "from", "to", "state", "status", "q", "format", "domain", "severity", "limit", "offset"] as const;

function cleanId(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (!text || text.length > ID_MAX) return undefined;
  if (/[?&=#/\s]/.test(text)) return undefined;
  return text;
}

function pickEnum(value: unknown, allowed: Set<string>): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim().toLowerCase();
  return allowed.has(text) ? text : undefined;
}

function pickDate(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (DATE_RE.test(text)) return text;
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) return text;
  return undefined;
}

function pickLimit(value: unknown, view?: string): number | undefined {
  const n = typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isInteger(n)) return undefined;
  if ((view === "audit" || view === "health" || view === "alerts" || view === "comparison" || view === "detail") && n >= 1 && n <= 1000) return n;
  if (view === "search" && n >= 1 && n <= 200) return n;
  if (view === "timeline" && n >= 1 && n <= 1000) return n;
  if (!LIMITS.has(n)) return undefined;
  return n;
}

function pickOffset(value: unknown): number | undefined {
  if (value == null || value === "") return undefined;
  const n = typeof value === "number" ? value : Number(String(value).trim());
  if (!Number.isInteger(n) || n < 0) return undefined;
  return n;
}

function pickQuery(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (!text || text.length > 256) return undefined;
  if (/[?&=#]/.test(text)) return undefined;
  return text;
}

function pickRecordStatus(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (!text || text.length > 128) return undefined;
  if (/[?&=#]/.test(text)) return undefined;
  return text;
}

function asRecord(input: URLSearchParams | string | Record<string, string | null | undefined> | null | undefined) {
  if (!input) return {} as Record<string, string>;
  if (typeof input === "string") {
    const query = input.startsWith("?") ? input.slice(1) : input.includes("?") ? input.split("?")[1] || "" : input;
    return Object.fromEntries(new URLSearchParams(query).entries());
  }
  if (input instanceof URLSearchParams) return Object.fromEntries(input.entries());
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value != null && String(value).trim()) out[key] = String(value);
  }
  return out;
}

export function parseObservabilityViewState(
  input: URLSearchParams | string | Record<string, string | string[] | null | undefined> | null | undefined,
): ObservabilityViewState {
  const raw = asRecord(input as URLSearchParams | string | Record<string, string | null | undefined> | null | undefined);
  const view = pickEnum(raw.view, VIEWS) as ObservabilityView | undefined;
  const agentList =
    input instanceof URLSearchParams
      ? input.getAll("agent")
      : typeof input === "string"
        ? new URLSearchParams(input.startsWith("?") ? input.slice(1) : input.includes("?") ? input.split("?")[1] || "" : input).getAll("agent")
        : Array.isArray((input as { agents?: string[] } | null)?.agents)
          ? ((input as { agents?: string[] }).agents || [])
          : raw.agent
            ? [raw.agent]
            : [];
  const agents = [...new Set(agentList.map((item) => cleanId(item)).filter((item): item is string => Boolean(item)))];
  return normalizeObservabilityViewState({
    view,
    run: cleanId(raw.run),
    agent: agents[0] || cleanId(raw.agent),
    agents,
    communication: cleanId(raw.communication),
    event: cleanId(raw.event),
    source: cleanId(raw.source),
    evidence: cleanId(raw.evidence),
    memory: cleanId(raw.memory),
    candidate: cleanId(raw.candidate),
    stage: pickEnum(raw.stage, STAGES),
    type: pickEnum(raw.type, TYPES),
    category: pickEnum(
      raw.category,
      view === "conversation_timeline"
        ? TIMELINE_CATEGORIES
        : view === "timeline" || view === "search" || view === "audit" || view === "health" || view === "alerts" || view === "comparison" || view === "detail"
          ? UNIFIED_CATEGORIES
          : CATEGORIES,
    ),
    sort: pickEnum(raw.sort, SORTS),
    order: pickEnum(raw.order, ORDERS) as "asc" | "desc" | undefined,
    from: pickDate(raw.from),
    to: pickDate(raw.to),
    state: pickEnum(raw.state, STATES),
    status: pickRecordStatus(raw.status),
    q: pickQuery(raw.q),
    format: pickEnum(raw.format, FORMATS),
    domain: pickEnum(raw.domain, ALERT_DOMAINS),
    severity: pickEnum(raw.severity, ALERT_SEVERITIES),
    limit: pickLimit(raw.limit, view),
    offset: pickOffset(raw.offset),
  });
}

export function normalizeObservabilityViewState(state: ObservabilityViewState): ObservabilityViewState {
  const run = cleanId(state.run);
  const agents = [
    ...new Set(
      (state.agents?.length ? state.agents : state.agent ? [state.agent] : [])
        .map((item) => cleanId(item))
        .filter((item): item is string => Boolean(item)),
    ),
  ];
  const agent = run ? agents[0] || cleanId(state.agent) : undefined;
  const view: ObservabilityView | undefined =
    state.view === "overview" ||
    state.view === "drilldown" ||
    state.view === "investigation" ||
    state.view === "transparency" ||
    state.view === "profile" ||
    state.view === "activity" ||
    state.view === "collaboration" ||
    state.view === "conversation_timeline" ||
    state.view === "research" ||
    state.view === "memory" ||
    state.view === "performance" ||
    state.view === "decision" ||
    state.view === "evidence" ||
    state.view === "execution" ||
    state.view === "trust" ||
    state.view === "contribution" ||
    state.view === "impact" ||
    state.view === "agent_overview" ||
    state.view === "timeline" ||
    state.view === "search" ||
    state.view === "audit" ||
    state.view === "health" ||
    state.view === "alerts" ||
    state.view === "comparison" ||
    state.view === "detail"
      ? state.view
      : undefined;
  const communication = run && agent && view === "collaboration" ? cleanId(state.communication) : undefined;
  const event = run && (view === "comparison" ? agents.length > 0 : Boolean(agent)) ? cleanId(state.event) : undefined;
  const source = run && agent && (view === "research" || view === "evidence") ? cleanId(state.source) : undefined;
  const evidence = run && agent && view === "evidence" ? cleanId(state.evidence) : undefined;
  const memory = run && agent && view === "memory" ? cleanId(state.memory) : undefined;
  const candidate = run && agent && (view === "decision" || view === "impact") ? cleanId(state.candidate) : undefined;
  const next: ObservabilityViewState = {};
  if (view) next.view = view;
  if (run) next.run = run;
  if (agent) next.agent = agent;
  if (view === "comparison" && agents.length) next.agents = agents;
  if (communication) next.communication = communication;
  if (event) next.event = event;
  if (source) next.source = source;
  if (evidence) next.evidence = evidence;
  if (memory) next.memory = memory;
  if (candidate) next.candidate = candidate;
  if (state.stage && STAGES.has(state.stage)) next.stage = state.stage;
  if (state.type && TYPES.has(state.type)) next.type = state.type;
  const categorySet =
    view === "conversation_timeline"
      ? TIMELINE_CATEGORIES
      : view === "timeline" || view === "search" || view === "audit" || view === "health" || view === "alerts" || view === "comparison" || view === "detail"
        ? UNIFIED_CATEGORIES
        : CATEGORIES;
  if (state.category && categorySet.has(state.category)) next.category = state.category;
  if (state.sort && SORTS.has(state.sort)) next.sort = state.sort;
  if (state.order && ORDERS.has(state.order)) next.order = state.order;
  if (state.from && (DATE_RE.test(state.from) || /^\d{4}-\d{2}-\d{2}T/.test(state.from))) next.from = state.from;
  if (state.to && (DATE_RE.test(state.to) || /^\d{4}-\d{2}-\d{2}T/.test(state.to))) next.to = state.to;
  if (state.state && STATES.has(state.state)) next.state = state.state;
  const recordStatus = pickRecordStatus(state.status);
  if (recordStatus) next.status = recordStatus;
  const query = pickQuery(state.q);
  if (query) next.q = query;
  if (state.format && FORMATS.has(state.format)) next.format = state.format;
  if (state.domain && ALERT_DOMAINS.has(state.domain)) next.domain = state.domain;
  if (state.severity && ALERT_SEVERITIES.has(state.severity)) next.severity = state.severity;
  if (state.limit != null) {
    const limit = pickLimit(state.limit, view);
    if (limit != null) next.limit = limit;
  }
  if (state.offset != null) {
    const offset = pickOffset(state.offset);
    if (offset != null) next.offset = offset;
  }
  return next;
}

export function serializeObservabilityViewState(state: ObservabilityViewState): string {
  const normalized = normalizeObservabilityViewState(state);
  const params = new URLSearchParams();
  for (const key of OBSERVABILITY_VIEW_KEYS) {
    if (key === "agent" && normalized.view === "comparison" && (normalized.agents?.length || 0) > 1) continue;
    const value = normalized[key];
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  if (normalized.view === "comparison" && (normalized.agents?.length || 0) > 1) {
    for (const id of normalized.agents || []) params.append("agent", id);
  }
  return params.toString();
}

export function buildObservabilityViewUrl(
  projectId: string,
  state: ObservabilityViewState,
  origin?: string,
): string {
  const normalized = normalizeObservabilityViewState(state);
  const detailView = normalized.view === "detail";
  const comparisonView = !detailView && normalized.view === "comparison";
  const alertsView = !detailView && !comparisonView && normalized.view === "alerts";
  const healthView = !alertsView && !detailView && !comparisonView && normalized.view === "health";
  const auditView = !alertsView && !healthView && !detailView && !comparisonView && normalized.view === "audit";
  const searchView = !alertsView && !healthView && !auditView && !detailView && !comparisonView && normalized.view === "search";
  const timelineView = !alertsView && !healthView && !auditView && !searchView && !detailView && !comparisonView && normalized.view === "timeline";
  const agentOverviewView = !alertsView && !healthView && !auditView && !searchView && !timelineView && !detailView && !comparisonView && normalized.view === "agent_overview";
  const impactView = !agentOverviewView && normalized.view === "impact";
  const contributionView = !impactView && normalized.view === "contribution";
  const trustView = !contributionView && normalized.view === "trust";
  const executionView = !trustView && normalized.view === "execution";
  const evidenceView = !trustView && !executionView && normalized.view === "evidence";
  const decisionView = !evidenceView && normalized.view === "decision";
  const performanceView = !evidenceView && !decisionView && normalized.view === "performance";
  const memoryView = !performanceView && normalized.view === "memory";
  const research = !memoryView && normalized.view === "research";
  const conversationTimeline = !memoryView && !research && normalized.view === "conversation_timeline";
  const collaboration = !memoryView && !research && !conversationTimeline && normalized.view === "collaboration";
  const activity = !memoryView && !research && !conversationTimeline && !collaboration && normalized.view === "activity";
  const profile = !memoryView && !research && !conversationTimeline && !collaboration && !activity && normalized.view === "profile";
  const transparency =
    !memoryView &&
    !research &&
    !conversationTimeline &&
    !collaboration &&
    !activity &&
    !profile &&
    normalized.view === "transparency";
  const investigation =
    !memoryView &&
    !research &&
    !conversationTimeline &&
    !collaboration &&
    !activity &&
    !profile &&
    !transparency &&
    normalized.view === "investigation";
  const drilldown =
    !detailView &&
    !comparisonView &&
    !alertsView &&
    !healthView &&
    !auditView &&
    !searchView &&
    !timelineView &&
    !agentOverviewView &&
    !memoryView &&
    !research &&
    !conversationTimeline &&
    !collaboration &&
    !activity &&
    !profile &&
    !transparency &&
    !investigation &&
    (normalized.view === "drilldown" || Boolean(normalized.run));
  const runScoped = detailView || comparisonView || alertsView || healthView || auditView || searchView || timelineView || agentOverviewView || impactView || contributionView || trustView || executionView || evidenceView || decisionView || performanceView || memoryView || research || conversationTimeline || collaboration || activity || profile || transparency;
  const path = detailView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/detail`
      : `/workspace/${projectId}/observability`
    : comparisonView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/comparison`
      : `/workspace/${projectId}/observability`
    : alertsView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/alerts`
      : `/workspace/${projectId}/observability`
    : healthView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/health`
      : `/workspace/${projectId}/observability`
    : auditView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/audit`
      : `/workspace/${projectId}/observability`
    : searchView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/search`
      : `/workspace/${projectId}/observability`
    : timelineView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/timeline`
      : `/workspace/${projectId}/observability`
    : agentOverviewView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/overview`
      : `/workspace/${projectId}/observability`
    : impactView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/impact`
      : `/workspace/${projectId}/observability`
    : contributionView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/contribution`
      : `/workspace/${projectId}/observability`
    : trustView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/trust`
      : `/workspace/${projectId}/observability`
    : executionView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/execution`
      : `/workspace/${projectId}/observability`
    : evidenceView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/evidence`
      : `/workspace/${projectId}/observability`
    : decisionView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/decision`
      : `/workspace/${projectId}/observability`
    : performanceView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/performance`
      : `/workspace/${projectId}/observability`
    : memoryView
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/memory`
      : `/workspace/${projectId}/observability`
    : research
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/research`
      : `/workspace/${projectId}/observability`
    : conversationTimeline
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/conversation-timeline`
      : `/workspace/${projectId}/observability`
    : collaboration
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/collaboration`
      : `/workspace/${projectId}/observability`
    : activity
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/activity`
      : `/workspace/${projectId}/observability`
    : profile
    ? normalized.run
      ? `/workspace/${projectId}/runs/${normalized.run}/agents/profile`
      : `/workspace/${projectId}/observability`
    : transparency
      ? normalized.run
        ? `/workspace/${projectId}/runs/${normalized.run}/agents/transparency`
        : `/workspace/${projectId}/observability`
    : investigation
      ? `/workspace/${projectId}/observability/investigation`
      : drilldown
        ? `/workspace/${projectId}/observability/drilldown`
        : `/workspace/${projectId}/observability`;
  const params = new URLSearchParams(serializeObservabilityViewState(normalized));
  if (detailView || comparisonView || alertsView || healthView || auditView || searchView || timelineView || agentOverviewView || impactView || contributionView || trustView || executionView || evidenceView || decisionView || performanceView || memoryView || research || conversationTimeline || collaboration || activity || profile || transparency) params.delete("view");
  else if (investigation || drilldown) params.delete("view");
  else if (normalized.view === "overview") params.delete("view");
  if (runScoped) params.delete("run");
  const query = params.toString();
  const relative = query ? `${path}?${query}` : path;
  if (!origin) return relative;
  return `${origin.replace(/\/$/, "")}${relative}`;
}

export function observabilityViewLabel(
  state: ObservabilityViewState,
  extras?: { eventType?: string | null },
): string {
  const normalized = normalizeObservabilityViewState(state);
  if (!normalized.run) return "Project overview";
  const run = `Run ${normalized.run}`;
  if (!normalized.agent) return run;
  const agent = `${run} · Agent ${normalized.agent}`;
  if (!normalized.event) return agent;
  const eventName = extras?.eventType || "Event";
  return `${agent} · Event ${eventName}`;
}

export function observabilityFilterSummary(state: ObservabilityViewState): { label: string; value: string }[] {
  const normalized = normalizeObservabilityViewState(state);
  const rows: { label: string; value: string }[] = [];
  if (normalized.stage) rows.push({ label: "Stage", value: normalized.stage });
  if (normalized.type) rows.push({ label: "Type", value: normalized.type });
  if (normalized.category) rows.push({ label: "Category", value: normalized.category });
  if (normalized.from) rows.push({ label: "From", value: normalized.from });
  if (normalized.to) rows.push({ label: "To", value: normalized.to });
  if (normalized.state) rows.push({ label: "State", value: normalized.state });
  if (normalized.status) rows.push({ label: "Status", value: normalized.status });
  if (normalized.q) rows.push({ label: "Search", value: normalized.q });
  if (normalized.format) rows.push({ label: "Format", value: normalized.format });
  if (normalized.domain) rows.push({ label: "Domain", value: normalized.domain });
  if (normalized.severity) rows.push({ label: "Severity", value: normalized.severity });
  if (normalized.sort) {
    const arrow = normalized.order === "asc" ? "↑" : normalized.order === "desc" ? "↓" : "";
    rows.push({ label: "Sort", value: `${normalized.sort}${arrow ? ` ${arrow}` : ""}` });
  } else if (normalized.order) {
    rows.push({ label: "Order", value: normalized.order });
  }
  if (normalized.limit != null) rows.push({ label: "Limit", value: String(normalized.limit) });
  return rows;
}

export function hasObservabilityFilters(state: ObservabilityViewState): boolean {
  return observabilityFilterSummary(state).length > 0;
}

export function clearObservabilityFilters(state: ObservabilityViewState): ObservabilityViewState {
  const normalized = normalizeObservabilityViewState(state);
  const next: ObservabilityViewState = {};
  if (normalized.view) next.view = normalized.view;
  if (normalized.run) next.run = normalized.run;
  if (normalized.agent) next.agent = normalized.agent;
  if (normalized.agents?.length) next.agents = normalized.agents;
  if (normalized.communication) next.communication = normalized.communication;
  if (normalized.event) next.event = normalized.event;
  if (normalized.source) next.source = normalized.source;
  if (normalized.evidence) next.evidence = normalized.evidence;
  if (normalized.memory) next.memory = normalized.memory;
  if (normalized.candidate) next.candidate = normalized.candidate;
  return next;
}

export function clearObservabilitySelection(state: ObservabilityViewState): ObservabilityViewState {
  const normalized = normalizeObservabilityViewState(state);
  const next: ObservabilityViewState = {};
  if (normalized.view) next.view = normalized.view;
  if (normalized.stage) next.stage = normalized.stage;
  if (normalized.type) next.type = normalized.type;
  if (normalized.category) next.category = normalized.category;
  if (normalized.sort) next.sort = normalized.sort;
  if (normalized.order) next.order = normalized.order;
  if (normalized.from) next.from = normalized.from;
  if (normalized.to) next.to = normalized.to;
  if (normalized.state) next.state = normalized.state;
  if (normalized.status) next.status = normalized.status;
  if (normalized.q) next.q = normalized.q;
  if (normalized.format) next.format = normalized.format;
  if (normalized.domain) next.domain = normalized.domain;
  if (normalized.severity) next.severity = normalized.severity;
  if (normalized.limit != null) next.limit = normalized.limit;
  if (normalized.offset != null) next.offset = normalized.offset;
  return next;
}

export function buildInvestigationSummary(input: {
  projectId: string;
  state: ObservabilityViewState;
  runState?: string | null;
  eventType?: string | null;
  eventStage?: string | null;
}): string {
  const normalized = normalizeObservabilityViewState(input.state);
  const lines = [`Project: ${input.projectId}`];
  if (normalized.run) lines.push(`Run: ${normalized.run}`);
  if (normalized.agent) lines.push(`Agent: ${normalized.agent}`);
  if (normalized.event) lines.push(`Event: ${input.eventType || normalized.event}`);
  if (input.eventStage || normalized.stage) lines.push(`Stage: ${input.eventStage || normalized.stage}`);
  if (input.runState) lines.push(`State: ${input.runState}`);
  const filters = observabilityFilterSummary(normalized);
  if (filters.length) {
    lines.push("");
    lines.push("Selected filters:");
    for (const row of filters) lines.push(`${row.label}: ${row.value}`);
  }
  lines.push("");
  lines.push(
    "Observability data reflects recorded system activity and relationships. It does not measure intelligence, reasoning quality, or agent value.",
  );
  return lines.join("\n");
}

export function resetObservabilityViewUrl(projectId: string): string {
  return `/workspace/${projectId}/observability`;
}

const EVENT_SUPPORTED_VIEWS = new Set<ObservabilityView>([
  "overview",
  "drilldown",
  "investigation",
  "agent_overview",
  "activity",
  "collaboration",
  "conversation_timeline",
  "research",
  "evidence",
  "memory",
  "execution",
  "performance",
  "trust",
  "contribution",
  "decision",
  "impact",
  "timeline",
  "search",
  "audit",
  "health",
  "alerts",
  "comparison",
  "detail",
  "profile",
  "transparency",
]);

const VIEW_FILTERS: Partial<Record<ObservabilityView, ReadonlyArray<keyof ObservabilityViewState>>> = {
  agent_overview: ["from", "to", "limit", "offset"],
  activity: ["from", "to", "limit", "stage", "type", "category"],
  collaboration: ["from", "to", "limit", "communication"],
  conversation_timeline: ["from", "to", "limit", "category"],
  research: ["from", "to", "limit", "source"],
  evidence: ["from", "to", "limit", "source", "evidence"],
  memory: ["from", "to", "limit", "memory"],
  execution: ["from", "to", "limit"],
  performance: ["from", "to", "limit", "sort", "order"],
  trust: ["from", "to", "limit"],
  contribution: ["from", "to", "limit"],
  decision: ["from", "to", "limit", "candidate"],
  impact: ["from", "to", "limit", "candidate"],
  timeline: ["from", "to", "limit", "offset", "category"],
  search: ["from", "to", "limit", "offset", "category", "q", "status"],
  audit: ["from", "to", "limit", "offset", "category", "status", "format"],
  health: ["from", "to", "limit", "offset", "category"],
  alerts: ["from", "to", "limit", "offset", "severity", "domain"],
  comparison: ["from", "to", "limit", "offset"],
  detail: ["from", "to", "limit", "offset"],
  profile: ["from", "to"],
  transparency: ["from", "to", "limit"],
  overview: ["from", "to", "limit", "state"],
  drilldown: ["from", "to", "limit", "offset", "stage", "type", "category", "sort", "order", "state", "status", "q"],
  investigation: ["from", "to", "limit", "offset", "stage", "type", "category", "sort", "order", "state", "status", "q"],
};

export function viewSupportsEvent(view?: ObservabilityView): boolean {
  return Boolean(view && EVENT_SUPPORTED_VIEWS.has(view));
}

export function compatibleObservabilityState(
  state: ObservabilityViewState,
  destView: ObservabilityView,
): ObservabilityViewState {
  const allowed = new Set(VIEW_FILTERS[destView] || ["from", "to", "limit", "offset"]);
  const next: ObservabilityViewState = { view: destView, run: state.run };
  if (destView === "comparison") {
    const agents = state.agents?.length ? state.agents : state.agent ? [state.agent] : [];
    if (agents.length) {
      next.agents = agents;
      next.agent = agents[0];
    }
    if (agents.length && state.event) next.event = state.event;
  } else {
    next.agent = state.agent || state.agents?.[0];
    if (viewSupportsEvent(destView) && next.agent && state.event) next.event = state.event;
  }
  const copyKeys: Array<keyof ObservabilityViewState> = [
    "communication",
    "source",
    "evidence",
    "memory",
    "candidate",
    "stage",
    "type",
    "category",
    "sort",
    "order",
    "from",
    "to",
    "state",
    "status",
    "q",
    "format",
    "domain",
    "severity",
    "limit",
    "offset",
  ];
  for (const key of copyKeys) {
    if (!allowed.has(key)) continue;
    const value = state[key];
    if (value !== undefined && value !== null && value !== "") {
      (next as Record<string, unknown>)[key] = value;
    }
  }
  return normalizeObservabilityViewState(next);
}

export function observabilitySurfaceHref(
  projectId: string,
  destView: ObservabilityView,
  state: ObservabilityViewState,
): string {
  return buildObservabilityViewUrl(projectId, compatibleObservabilityState(state, destView));
}

export function parseObservabilitySearch(
  search: { toString(): string },
  extras: { view: ObservabilityView; run?: string },
): ObservabilityViewState {
  const params = new URLSearchParams(search.toString());
  params.set("view", extras.view);
  if (extras.run) params.set("run", extras.run);
  const parsed = parseObservabilityViewState(params);
  return compatibleObservabilityState(
    {
      ...parsed,
      view: extras.view,
      run: extras.run || parsed.run,
      agent: parsed.agent,
      agents: parsed.agents,
      event: parsed.event,
    },
    extras.view,
  );
}

export function observabilityUrlNeedsCanonicalization(
  projectId: string,
  pathname: string,
  search: string,
  viewState: ObservabilityViewState,
): string | null {
  const canonical = buildObservabilityViewUrl(projectId, viewState);
  const [canonicalPath, canonicalQuery = ""] = canonical.split("?");
  if (canonicalPath !== pathname) return canonical;
  const current = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const wanted = new URLSearchParams(canonicalQuery);
  const keys = new Set([...current.keys(), ...wanted.keys()]);
  for (const key of keys) {
    if (current.getAll(key).join("\0") !== wanted.getAll(key).join("\0")) return canonical;
  }
  return null;
}

export { FILTER_KEYS as OBSERVABILITY_FILTER_KEYS };
