import { describe, expect, it } from "vitest";
import {
  buildInvestigationSummary,
  buildObservabilityViewUrl,
  clearObservabilityFilters,
  clearObservabilitySelection,
  compatibleObservabilityState,
  normalizeObservabilityViewState,
  observabilitySurfaceHref,
  observabilityViewLabel,
  parseObservabilityViewState,
  parseObservabilitySearch,
  observabilityUrlNeedsCanonicalization,
  resetObservabilityViewUrl,
  serializeObservabilityViewState,
} from "./observabilityView";

describe("observabilityView", () => {
  it("parses empty and valid URL state", () => {
    expect(parseObservabilityViewState("")).toEqual({});
    expect(parseObservabilityViewState(new URLSearchParams())).toEqual({});
    expect(
      parseObservabilityViewState(
        "run=run-1&agent=researcher_1&event=evt-9&from=2026-01-01&to=2026-01-31&state=failed&sort=activity_count&order=desc&limit=50&stage=explore&type=exploration",
      ),
    ).toEqual({
      run: "run-1",
      agent: "researcher_1",
      event: "evt-9",
      stage: "explore",
      type: "exploration",
      sort: "activity_count",
      order: "desc",
      from: "2026-01-01",
      to: "2026-01-31",
      state: "failed",
      limit: 50,
    });
  });

  it("drops event without agent and agent without run", () => {
    expect(normalizeObservabilityViewState({ event: "e1", agent: "a1" })).toEqual({});
    expect(normalizeObservabilityViewState({ agent: "a1" })).toEqual({});
    expect(normalizeObservabilityViewState({ run: "r1", event: "e1" })).toEqual({ run: "r1" });
    expect(normalizeObservabilityViewState({ run: "r1", agent: "a1", event: "e1" })).toEqual({
      run: "r1",
      agent: "a1",
      event: "e1",
    });
  });

  it("ignores unsupported enums, empty values, and unsafe ids", () => {
    expect(
      parseObservabilityViewState({
        view: "leaderboard",
        run: " r1 ",
        agent: "",
        stage: "magic",
        type: "prompt",
        category: "winner",
        sort: "intelligence",
        order: "best",
        from: "not-a-date",
        state: "all",
        limit: "3",
        search: "secret body",
      }),
    ).toEqual({ run: "r1" });
    expect(parseObservabilityViewState({ run: "r1?x=1" })).toEqual({});
    expect(parseObservabilityViewState({ run: "r1", agent: "a b" })).toEqual({ run: "r1" });
  });

  it("serializes stably with canonical key order", () => {
    const query = serializeObservabilityViewState({
      limit: 50,
      order: "desc",
      sort: "activity_count",
      event: "e1",
      agent: "a1",
      run: "r1",
      from: "2026-02-01",
      state: "failed",
    });
    expect(query).toBe(
      "run=r1&agent=a1&event=e1&sort=activity_count&order=desc&from=2026-02-01&state=failed&limit=50",
    );
    expect(serializeObservabilityViewState(parseObservabilityViewState(query))).toBe(query);
  });

  it("builds deterministic URLs and preserves hierarchy", () => {
    expect(buildObservabilityViewUrl("p1", {})).toBe("/workspace/p1/observability");
    expect(buildObservabilityViewUrl("p1", { view: "overview", from: "2026-01-01" })).toBe(
      "/workspace/p1/observability?from=2026-01-01",
    );
    expect(buildObservabilityViewUrl("p1", { run: "r1" })).toBe("/workspace/p1/observability/drilldown?run=r1");
    expect(buildObservabilityViewUrl("p1", { run: "r1", agent: "a1", event: "e1" })).toBe(
      "/workspace/p1/observability/drilldown?run=r1&agent=a1&event=e1",
    );
    expect(buildObservabilityViewUrl("p1", { view: "drilldown" })).toBe("/workspace/p1/observability/drilldown");
    expect(buildObservabilityViewUrl("p1", { view: "investigation" })).toBe(
      "/workspace/p1/observability/investigation",
    );
    expect(buildObservabilityViewUrl("p1", { view: "investigation", run: "r1", agent: "a1", event: "e1" })).toBe(
      "/workspace/p1/observability/investigation?run=r1&agent=a1&event=e1",
    );
    expect(buildObservabilityViewUrl("p1", { view: "investigation", run: "r1", from: "2026-01-01" })).toBe(
      "/workspace/p1/observability/investigation?run=r1&from=2026-01-01",
    );
    expect(buildObservabilityViewUrl("p1", { view: "transparency", run: "r1", agent: "a1", event: "e1" })).toBe(
      "/workspace/p1/runs/r1/agents/transparency?agent=a1&event=e1",
    );
    expect(buildObservabilityViewUrl("p1", { view: "profile", run: "r1", agent: "a1", event: "e1" })).toBe(
      "/workspace/p1/runs/r1/agents/profile?agent=a1&event=e1",
    );
    expect(buildObservabilityViewUrl("p1", { view: "activity", run: "r1", agent: "a1", event: "e1" })).toBe(
      "/workspace/p1/runs/r1/agents/activity?agent=a1&event=e1",
    );
    expect(
      buildObservabilityViewUrl("p1", {
        view: "collaboration",
        run: "r1",
        agent: "a1",
        communication: "c1",
        event: "e1",
      }),
    ).toBe("/workspace/p1/runs/r1/agents/collaboration?agent=a1&communication=c1&event=e1");
    expect(normalizeObservabilityViewState({ run: "r1", agent: "a1", communication: "c1" })).toEqual({
      run: "r1",
      agent: "a1",
    });
    expect(
      normalizeObservabilityViewState({
        view: "collaboration",
        run: "r1",
        communication: "c1",
      }),
    ).toEqual({ view: "collaboration", run: "r1" });
    expect(
      serializeObservabilityViewState({
        view: "collaboration",
        run: "r1",
        agent: "a1",
        communication: "c1",
        event: "e1",
      }),
    ).toBe("view=collaboration&run=r1&agent=a1&communication=c1&event=e1");
    expect(
      clearObservabilityFilters({
        view: "collaboration",
        run: "r1",
        agent: "a1",
        communication: "c1",
        event: "e1",
        from: "2026-01-01",
      }),
    ).toEqual({
      view: "collaboration",
      run: "r1",
      agent: "a1",
      communication: "c1",
      event: "e1",
    });
    expect(
      clearObservabilitySelection({
        view: "collaboration",
        run: "r1",
        agent: "a1",
        communication: "c1",
        event: "e1",
        from: "2026-01-01",
      }),
    ).toEqual({
      view: "collaboration",
      from: "2026-01-01",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "conversation_timeline",
        run: "r1",
        agent: "a1",
        event: "e1",
        category: "research",
        from: "2026-01-01",
        to: "2026-01-31",
        limit: 50,
      }),
    ).toBe(
      "/workspace/p1/runs/r1/agents/conversation-timeline?agent=a1&event=e1&category=research&from=2026-01-01&to=2026-01-31&limit=50",
    );
    expect(parseObservabilityViewState({ view: "conversation_timeline", run: "r1", category: "proposal" })).toEqual({
      view: "conversation_timeline",
      run: "r1",
      category: "proposal",
    });
    expect(parseObservabilityViewState({ run: "r1", category: "proposal" })).toEqual({ run: "r1" });
    expect(
      serializeObservabilityViewState({
        view: "conversation_timeline",
        run: "r1",
        agent: "a1",
        event: "e1",
        category: "memory",
      }),
    ).toBe("view=conversation_timeline&run=r1&agent=a1&event=e1&category=memory");
    expect(
      clearObservabilitySelection({
        view: "conversation_timeline",
        run: "r1",
        agent: "a1",
        event: "e1",
        category: "communication",
        from: "2026-01-01",
      }),
    ).toEqual({
      view: "conversation_timeline",
      category: "communication",
      from: "2026-01-01",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "research",
        run: "r1",
        agent: "a1",
        event: "e1",
        source: "src-1",
        from: "2026-01-01",
        to: "2026-01-31",
        limit: 50,
      }),
    ).toBe(
      "/workspace/p1/runs/r1/agents/research?agent=a1&event=e1&source=src-1&from=2026-01-01&to=2026-01-31&limit=50",
    );
    expect(parseObservabilityViewState({ view: "research", run: "r1", agent: "a1", source: "src-1" })).toEqual({
      view: "research",
      run: "r1",
      agent: "a1",
      source: "src-1",
    });
    expect(normalizeObservabilityViewState({ run: "r1", agent: "a1", source: "src-1" })).toEqual({
      run: "r1",
      agent: "a1",
    });
    expect(
      serializeObservabilityViewState({
        view: "research",
        run: "r1",
        agent: "a1",
        event: "e1",
        source: "src-1",
      }),
    ).toBe("view=research&run=r1&agent=a1&event=e1&source=src-1");
    expect(
      clearObservabilitySelection({
        view: "research",
        run: "r1",
        agent: "a1",
        event: "e1",
        source: "src-1",
        from: "2026-01-01",
      }),
    ).toEqual({
      view: "research",
      from: "2026-01-01",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "memory",
        run: "r1",
        agent: "a1",
        memory: "m1",
        event: "e1",
        from: "2026-01-01",
        limit: 50,
      }),
    ).toBe("/workspace/p1/runs/r1/agents/memory?agent=a1&event=e1&memory=m1&from=2026-01-01&limit=50");
    expect(normalizeObservabilityViewState({ run: "r1", agent: "a1", memory: "m1" })).toEqual({
      run: "r1",
      agent: "a1",
    });
    expect(
      serializeObservabilityViewState({
        view: "memory",
        run: "r1",
        agent: "a1",
        memory: "m1",
        event: "e1",
      }),
    ).toBe("view=memory&run=r1&agent=a1&event=e1&memory=m1");
    expect(
      clearObservabilitySelection({
        view: "memory",
        run: "r1",
        agent: "a1",
        memory: "m1",
        event: "e1",
        from: "2026-01-01",
      }),
    ).toEqual({
      view: "memory",
      from: "2026-01-01",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "performance",
        run: "r1",
        agent: "a1",
        event: "e1",
        from: "2026-01-01",
        limit: 50,
      }),
    ).toBe("/workspace/p1/runs/r1/agents/performance?agent=a1&event=e1&from=2026-01-01&limit=50");
    expect(
      serializeObservabilityViewState({
        view: "performance",
        run: "r1",
        agent: "a1",
        event: "e1",
      }),
    ).toBe("view=performance&run=r1&agent=a1&event=e1");
    expect(
      buildObservabilityViewUrl("p1", {
        view: "decision",
        run: "r1",
        agent: "a1",
        event: "e1",
        candidate: "c1",
        from: "2026-01-01",
      }),
    ).toBe("/workspace/p1/runs/r1/agents/decision?agent=a1&event=e1&candidate=c1&from=2026-01-01");
    expect(
      serializeObservabilityViewState({
        view: "decision",
        run: "r1",
        agent: "a1",
        candidate: "c1",
      }),
    ).toBe("view=decision&run=r1&agent=a1&candidate=c1");
    expect(normalizeObservabilityViewState({ run: "r1", agent: "a1", candidate: "c1" })).toEqual({
      run: "r1",
      agent: "a1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "evidence",
        run: "r1",
        agent: "a1",
        event: "e1",
        source: "src-1",
        evidence: "ev-1",
        from: "2026-01-01",
      }),
    ).toBe(
      "/workspace/p1/runs/r1/agents/evidence?agent=a1&event=e1&source=src-1&evidence=ev-1&from=2026-01-01",
    );
    expect(
      serializeObservabilityViewState({
        view: "evidence",
        run: "r1",
        agent: "a1",
        evidence: "ev-1",
      }),
    ).toBe("view=evidence&run=r1&agent=a1&evidence=ev-1");
    expect(normalizeObservabilityViewState({ run: "r1", agent: "a1", evidence: "ev-1" })).toEqual({
      run: "r1",
      agent: "a1",
    });
    expect(
      clearObservabilitySelection({
        view: "evidence",
        run: "r1",
        agent: "a1",
        event: "e1",
        source: "src-1",
        evidence: "ev-1",
        from: "2026-01-01",
      }),
    ).toEqual({
      view: "evidence",
      from: "2026-01-01",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "execution",
        run: "r1",
        agent: "a1",
        event: "e1",
        from: "2026-01-01",
      }),
    ).toBe("/workspace/p1/runs/r1/agents/execution?agent=a1&event=e1&from=2026-01-01");
    expect(
      serializeObservabilityViewState({
        view: "execution",
        run: "r1",
        agent: "a1",
        event: "e1",
      }),
    ).toBe("view=execution&run=r1&agent=a1&event=e1");
    expect(
      buildObservabilityViewUrl("p1", {
        view: "trust",
        run: "r1",
        agent: "a1",
        event: "e1",
        from: "2026-01-01",
      }),
    ).toBe("/workspace/p1/runs/r1/agents/trust?agent=a1&event=e1&from=2026-01-01");
    expect(
      serializeObservabilityViewState({
        view: "trust",
        run: "r1",
        agent: "a1",
        event: "e1",
      }),
    ).toBe("view=trust&run=r1&agent=a1&event=e1");
    expect(normalizeObservabilityViewState({ view: "trust", run: "r1", event: "e1" })).toEqual({
      view: "trust",
      run: "r1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "contribution",
        run: "r1",
        agent: "a1",
        event: "e1",
        from: "2026-01-01",
      }),
    ).toBe("/workspace/p1/runs/r1/agents/contribution?agent=a1&event=e1&from=2026-01-01");
    expect(
      serializeObservabilityViewState({
        view: "contribution",
        run: "r1",
        agent: "a1",
        event: "e1",
      }),
    ).toBe("view=contribution&run=r1&agent=a1&event=e1");
    expect(normalizeObservabilityViewState({ view: "contribution", run: "r1", event: "e1" })).toEqual({
      view: "contribution",
      run: "r1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "impact",
        run: "r1",
        agent: "a1",
        event: "e1",
        candidate: "c1",
        from: "2026-01-01",
      }),
    ).toBe("/workspace/p1/runs/r1/agents/impact?agent=a1&event=e1&candidate=c1&from=2026-01-01");
    expect(
      serializeObservabilityViewState({
        view: "impact",
        run: "r1",
        agent: "a1",
        candidate: "c1",
      }),
    ).toBe("view=impact&run=r1&agent=a1&candidate=c1");
    expect(normalizeObservabilityViewState({ view: "impact", run: "r1", candidate: "c1" })).toEqual({
      view: "impact",
      run: "r1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "agent_overview",
        run: "r1",
        agent: "a1",
        event: "e1",
        from: "2026-01-01",
      }),
    ).toBe("/workspace/p1/runs/r1/agents/overview?agent=a1&event=e1&from=2026-01-01");
    expect(
      serializeObservabilityViewState({
        view: "agent_overview",
        run: "r1",
        agent: "a1",
        event: "e1",
      }),
    ).toBe("view=agent_overview&run=r1&agent=a1&event=e1");
    expect(normalizeObservabilityViewState({ view: "agent_overview", run: "r1", event: "e1" })).toEqual({
      view: "agent_overview",
      run: "r1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "timeline",
        run: "r1",
        agent: "a1",
        event: "e1",
        category: "research",
        from: "2026-01-01",
      }),
    ).toBe("/workspace/p1/runs/r1/agents/timeline?agent=a1&event=e1&category=research&from=2026-01-01");
    expect(normalizeObservabilityViewState({ view: "timeline", run: "r1", event: "e1" })).toEqual({
      view: "timeline",
      run: "r1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "search",
        run: "r1",
        agent: "a1",
        event: "e1",
        category: "research",
        q: "evt-9",
        status: "completed",
        from: "2026-01-01",
      }),
    ).toBe("/workspace/p1/runs/r1/agents/search?agent=a1&event=e1&category=research&from=2026-01-01&status=completed&q=evt-9");
    expect(normalizeObservabilityViewState({ view: "search", run: "r1", event: "e1" })).toEqual({
      view: "search",
      run: "r1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "audit",
        run: "r1",
        agent: "a1",
        event: "e1",
        category: "research",
        status: "completed",
        from: "2026-01-01",
        format: "csv",
      }),
    ).toBe("/workspace/p1/runs/r1/agents/audit?agent=a1&event=e1&category=research&from=2026-01-01&status=completed&format=csv");
    expect(normalizeObservabilityViewState({ view: "audit", run: "r1", event: "e1" })).toEqual({
      view: "audit",
      run: "r1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "health",
        run: "r1",
        agent: "a1",
        event: "e1",
        from: "2026-01-01",
        to: "2026-02-01",
        limit: 200,
        offset: 0,
      }),
    ).toBe("/workspace/p1/runs/r1/agents/health?agent=a1&event=e1&from=2026-01-01&to=2026-02-01&limit=200&offset=0");
    expect(normalizeObservabilityViewState({ view: "health", run: "r1", event: "e1" })).toEqual({
      view: "health",
      run: "r1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "alerts",
        run: "r1",
        agent: "a1",
        event: "e1",
        severity: "warning",
        domain: "trust",
        from: "2026-01-01",
        to: "2026-02-01",
        limit: 200,
        offset: 0,
      }),
    ).toBe(
      "/workspace/p1/runs/r1/agents/alerts?agent=a1&event=e1&from=2026-01-01&to=2026-02-01&domain=trust&severity=warning&limit=200&offset=0",
    );
    expect(normalizeObservabilityViewState({ view: "alerts", run: "r1", event: "e1" })).toEqual({
      view: "alerts",
      run: "r1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "comparison",
        run: "r1",
        agents: ["a1", "a2"],
        event: "e1",
        from: "2026-01-01",
        limit: 200,
      }),
    ).toBe("/workspace/p1/runs/r1/agents/comparison?event=e1&from=2026-01-01&limit=200&agent=a1&agent=a2");
    expect(normalizeObservabilityViewState({ view: "comparison", run: "r1", event: "e1" })).toEqual({
      view: "comparison",
      run: "r1",
    });
    expect(
      buildObservabilityViewUrl("p1", {
        view: "detail",
        run: "r1",
        agent: "a1",
        event: "e1",
        from: "2026-01-01",
        to: "2026-02-01",
        limit: 200,
        offset: 0,
      }),
    ).toBe("/workspace/p1/runs/r1/agents/detail?agent=a1&event=e1&from=2026-01-01&to=2026-02-01&limit=200&offset=0");
    expect(normalizeObservabilityViewState({ view: "detail", run: "r1", event: "e1" })).toEqual({
      view: "detail",
      run: "r1",
    });
    expect(normalizeObservabilityViewState({ run: "r1", event: "e1" })).toEqual({ run: "r1" });
    expect(buildObservabilityViewUrl("p1", { run: "r1" })).toBe("/workspace/p1/observability/drilldown?run=r1");
    expect(buildObservabilityViewUrl("p1", { run: "r1" }, "https://example.test/")).toBe(
      "https://example.test/workspace/p1/observability/drilldown?run=r1",
    );
    expect(resetObservabilityViewUrl("p1")).toBe("/workspace/p1/observability");
  });

  it("labels views and clears filters without dropping selection", () => {
    expect(observabilityViewLabel({})).toBe("Project overview");
    expect(observabilityViewLabel({ run: "ABC123" })).toBe("Run ABC123");
    expect(observabilityViewLabel({ run: "ABC123", agent: "researcher" })).toBe("Run ABC123 · Agent researcher");
    expect(observabilityViewLabel({ run: "ABC123", agent: "researcher", event: "e1" }, { eventType: "exploration" })).toBe(
      "Run ABC123 · Agent researcher · Event exploration",
    );
    expect(clearObservabilityFilters({ run: "r1", agent: "a1", from: "2026-01-01", state: "failed" })).toEqual({
      run: "r1",
      agent: "a1",
    });
    expect(
      clearObservabilitySelection({
        view: "investigation",
        run: "r1",
        agent: "a1",
        event: "e1",
        from: "2026-01-01",
        state: "failed",
      }),
    ).toEqual({
      view: "investigation",
      from: "2026-01-01",
      state: "failed",
    });
    expect(parseObservabilityViewState({ view: "investigation", run: "r1" })).toEqual({
      view: "investigation",
      run: "r1",
    });
  });

  it("builds a factual summary without secrets or bodies", () => {
    const text = buildInvestigationSummary({
      projectId: "p1",
      state: { run: "r1", agent: "a1", event: "e1", stage: "explore", type: "exploration" },
      runState: "SYNTHESIZING",
      eventType: "exploration",
      eventStage: "explore",
    });
    expect(text).toContain("Project: p1");
    expect(text).toContain("Run: r1");
    expect(text).toContain("Agent: a1");
    expect(text).toContain("Event: exploration");
    expect(text).toContain("Stage: explore");
    expect(text).toContain("State: SYNTHESIZING");
    expect(text).toContain("Selected filters:");
    expect(text.toLowerCase()).not.toContain("prompt");
    expect(text.toLowerCase()).not.toContain("chain_of_thought");
    expect(text.toLowerCase()).not.toContain("cot");
    expect(text.toLowerCase()).not.toContain("api key");
    expect(text.toLowerCase()).not.toContain("secret");
    expect(text.toLowerCase()).not.toContain("memory body");
    expect(text).not.toContain("intelligence score");
  });

  it("preserves agent/event and drops incompatible filters when switching surfaces", () => {
    const fromAlerts = compatibleObservabilityState(
      {
        view: "alerts",
        run: "r1",
        agent: "a1",
        event: "e1",
        from: "2026-01-01",
        to: "2026-02-01",
        severity: "warning",
        domain: "trust",
        limit: 200,
      },
      "trust",
    );
    expect(fromAlerts).toEqual({
      view: "trust",
      run: "r1",
      agent: "a1",
      event: "e1",
      from: "2026-01-01",
      to: "2026-02-01",
    });
    const toSearch = compatibleObservabilityState(
      {
        view: "trust",
        run: "r1",
        agent: "a1",
        event: "e1",
        severity: "warning",
        q: "launch",
      },
      "search",
    );
    expect(toSearch.severity).toBeUndefined();
    expect(toSearch.q).toBe("launch");
    const comparison = compatibleObservabilityState(
      { view: "detail", run: "r1", agents: ["a1", "a2"], agent: "a1", event: "e1", domain: "trust" },
      "comparison",
    );
    expect(comparison.agents).toEqual(["a1", "a2"]);
    expect(comparison.event).toBe("e1");
    expect(comparison.domain).toBeUndefined();
    const fromComparison = compatibleObservabilityState(
      { view: "comparison", run: "r1", agents: ["a1", "a2"], event: "e1" },
      "detail",
    );
    expect(fromComparison.agent).toBe("a1");
    expect(fromComparison.agents).toBeUndefined();
    expect(fromComparison.event).toBe("e1");
    const eventDropped = compatibleObservabilityState({ view: "detail", run: "r1", event: "e1" }, "activity");
    expect(eventDropped.event).toBeUndefined();
    const href = observabilitySurfaceHref("p1", "health", {
      view: "alerts",
      run: "r1",
      agent: "a1",
      event: "e1",
      severity: "warning",
      from: "2026-01-01",
    });
    expect(href).toBe("/workspace/p1/runs/r1/agents/health?agent=a1&event=e1&from=2026-01-01");
    expect(href).not.toContain("view=");
    expect(href).not.toContain("severity=");
    expect(resetObservabilityViewUrl("p1")).toBe("/workspace/p1/observability");
    expect(clearObservabilitySelection({ view: "trust", run: "r1", agent: "a1", event: "e1", from: "2026-01-01" })).toEqual({
      view: "trust",
      from: "2026-01-01",
    });
  });

  it("parses run URLs with repeated agents and strips incompatible filters", () => {
    const comparison = parseObservabilitySearch(
      new URLSearchParams("agent=a1&agent=a2&event=e1&severity=warning&from=2026-01-01"),
      { view: "comparison", run: "r1" },
    );
    expect(comparison.agents).toEqual(["a1", "a2"]);
    expect(comparison.event).toBe("e1");
    expect(comparison.severity).toBeUndefined();
    expect(comparison.from).toBe("2026-01-01");
    const trust = parseObservabilitySearch(
      new URLSearchParams("agent=a1&event=e1&severity=warning&domain=trust&from=2026-01-01"),
      { view: "trust", run: "r1" },
    );
    expect(trust).toEqual({
      view: "trust",
      run: "r1",
      agent: "a1",
      event: "e1",
      from: "2026-01-01",
    });
    const noEvent = parseObservabilitySearch(new URLSearchParams("event=e1&severity=warning"), {
      view: "activity",
      run: "r1",
    });
    expect(noEvent.event).toBeUndefined();
    expect(noEvent.severity).toBeUndefined();
    const investigation = parseObservabilitySearch(
      new URLSearchParams("run=r1&agent=a1&event=e1&severity=warning"),
      { view: "investigation" },
    );
    expect(investigation.event).toBe("e1");
    expect(investigation.severity).toBeUndefined();
    const dirty = observabilityUrlNeedsCanonicalization(
      "p1",
      "/workspace/p1/runs/r1/agents/trust",
      "agent=a1&event=e1&severity=warning",
      trust,
    );
    expect(dirty).toBe("/workspace/p1/runs/r1/agents/trust?agent=a1&event=e1&from=2026-01-01");
    expect(
      observabilityUrlNeedsCanonicalization(
        "p1",
        "/workspace/p1/runs/r1/agents/trust",
        "from=2026-01-01&event=e1&agent=a1",
        trust,
      ),
    ).toBeNull();
  });
});
