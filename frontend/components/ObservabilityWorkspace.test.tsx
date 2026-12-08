import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AgentsSubNav } from "./AgentsSubNav";
import { ObservabilityChrome, ObservabilityGroupedNav } from "./ObservabilityWorkspace";
import { allObservabilityNavItems, OBSERVABILITY_NAV_GROUPS } from "@/lib/observabilityNav";

describe("Observability workspace polish", () => {
  it("lists every observability surface in grouped navigation", () => {
    render(
      <ObservabilityGroupedNav
        projectId="p1"
        runId="r1"
        viewState={{ view: "trust", run: "r1", agent: "a1", event: "e1" }}
        activeView="trust"
      />,
    );
    const nav = screen.getByTestId("observability-grouped-nav");
    expect(within(nav).getByText("Core")).toBeInTheDocument();
    expect(within(nav).getByText("Research & Knowledge")).toBeInTheDocument();
    expect(within(nav).getByText("Execution & Quality")).toBeInTheDocument();
    expect(within(nav).getByText("Decision & Impact")).toBeInTheDocument();
    expect(within(nav).getByText("Communication")).toBeInTheDocument();
    expect(within(nav).getByText("Tools")).toBeInTheDocument();
    const labels = allObservabilityNavItems().map((item) => item.label);
    expect(labels).toEqual([
      "Observability Overview",
      "Agent Detail",
      "Activity",
      "Unified Timeline",
      "Research",
      "Evidence & Data",
      "Memory",
      "Execution",
      "Performance",
      "Trust",
      "Health",
      "Alerts",
      "Contribution",
      "Decision",
      "Impact",
      "Comparison",
      "Collaboration",
      "Conversation Timeline",
      "Search",
      "Audit",
      "Transparency",
      "Profile",
    ]);
    for (const item of allObservabilityNavItems()) {
      const link = within(nav).getByRole("link", { name: item.label });
      expect(link).toHaveAttribute("href", expect.stringContaining(`/agents${item.pathSuffix}`));
      expect(link.getAttribute("href")).toContain("agent=a1");
      expect(link.getAttribute("href")).toContain("event=e1");
      expect(link.getAttribute("href")).not.toContain("view=");
    }
    expect(within(nav).getByRole("link", { name: "Trust" })).toHaveAttribute("aria-current", "page");
    expect(OBSERVABILITY_NAV_GROUPS).toHaveLength(6);
  });

  it("keeps comparison repeated agents and drops incompatible alert filters", () => {
    render(
      <ObservabilityGroupedNav
        projectId="p1"
        runId="r1"
        viewState={{
          view: "alerts",
          run: "r1",
          agents: ["a1", "a2"],
          agent: "a1",
          event: "e1",
          severity: "warning",
          domain: "trust",
          from: "2026-01-01",
        }}
        activeView="alerts"
      />,
    );
    const comparison = screen.getByRole("link", { name: "Comparison" });
    expect(comparison.getAttribute("href")).toContain("agent=a1");
    expect(comparison.getAttribute("href")).toContain("agent=a2");
    expect(comparison.getAttribute("href")).toContain("event=e1");
    expect(comparison.getAttribute("href")).not.toContain("severity=");
    const trust = screen.getByRole("link", { name: "Trust" });
    expect(trust.getAttribute("href")).toContain("agent=a1");
    expect(trust.getAttribute("href")).not.toContain("agent=a2");
    expect(trust.getAttribute("href")).not.toContain("severity=");
    expect(trust.getAttribute("href")).toContain("from=2026-01-01");
  });

  it("renders chrome: breadcrumb, privacy, live, loading, empty agent, related links", () => {
    const { rerender } = render(
      <ObservabilityChrome
        projectId="p1"
        runId="r1"
        viewState={{ view: "trust", run: "r1", agent: "launch-marketing" }}
        runState="EXPLORING"
        connection="live"
        live
        loading
      />,
    );
    expect(screen.getByTestId("observability-breadcrumb")).toHaveTextContent("Project");
    expect(screen.getByTestId("observability-breadcrumb")).toHaveTextContent("Run");
    expect(screen.getByTestId("observability-breadcrumb")).toHaveTextContent("Agents");
    expect(screen.getByTestId("observability-breadcrumb")).toHaveTextContent("Trust");
    expect(screen.getByTestId("observability-breadcrumb-agent")).toHaveTextContent("Agent launch-marketing");
    expect(screen.getByTestId("observability-privacy")).toHaveTextContent("Only observable agent metadata is shown.");
    expect(screen.getByTestId("observability-chrome")).toHaveTextContent("Private reasoning and content are excluded.");
    expect(screen.getByTestId("observability-live")).toHaveTextContent("● Live");
    expect(screen.getByTestId("observability-loading")).toHaveTextContent("Loading observability data");
    expect(screen.getByTestId("observability-related").getAttribute("aria-label")).toBe("Related observability");
    expect(within(screen.getByTestId("observability-related")).getByRole("link", { name: "Evidence & Data" })).toHaveAttribute(
      "href",
      expect.stringContaining("/agents/evidence?agent=launch-marketing"),
    );
    rerender(
      <ObservabilityChrome
        projectId="p1"
        runId="r1"
        viewState={{ view: "detail", run: "r1" }}
        connection="interrupted"
        terminal
      />,
    );
    expect(screen.getByTestId("observability-empty-agent")).toHaveTextContent("No agent selected.");
    expect(screen.getByTestId("observability-live")).toHaveTextContent("Connection interrupted");
    rerender(
      <ObservabilityChrome projectId="p1" runId="r1" viewState={{ view: "health", run: "r1" }} connection="restored" live />,
    );
    expect(screen.getByTestId("observability-live")).toHaveTextContent("Live updates restored");
    rerender(
      <ObservabilityChrome projectId="p1" runId="r1" viewState={{ view: "audit", run: "r1" }} terminal />,
    );
    expect(screen.getByTestId("observability-live")).toHaveTextContent("Run completed");
    expect(screen.getByTestId("observability-reset-view")).toHaveAttribute("href", "/workspace/p1/observability");
    expect(screen.queryByTestId("observability-clear-selection")).toBeNull();
  });

  it("preserves query on AgentsSubNav and keeps extra routes", () => {
    render(
      <AgentsSubNav
        projectId="p1"
        runId="r1"
        viewState={{ view: "contribution", run: "r1", agent: "a1", event: "e1" }}
      />,
    );
    expect(within(screen.getByTestId("observability-grouped-nav")).getByRole("link", { name: "Impact" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/impact?agent=a1&event=e1",
    );
    expect(screen.getByRole("link", { name: "Discussion" })).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/discussion?agent=a1&event=e1",
    );
    expect(screen.getByRole("navigation", { name: "Agent observability" })).toHaveAttribute("data-testid", "observability-grouped-nav");
    expect(screen.getByTestId("observability-reset-view")).toHaveAttribute("href", "/workspace/p1/observability");
    expect(screen.getByTestId("observability-clear-selection")).toHaveAttribute(
      "href",
      "/workspace/p1/runs/r1/agents/contribution",
    );
  });
});
