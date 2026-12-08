import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { SavedObservabilityView } from "./SavedObservabilityView";

describe("SavedObservabilityView", () => {
  const writeText = vi.fn();

  beforeEach(() => {
    writeText.mockReset();
    Object.assign(navigator, { clipboard: { writeText } });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("copies a project-level view link", async () => {
    writeText.mockResolvedValue(undefined);
    const onReset = vi.fn();
    render(
      <SavedObservabilityView
        projectId="p1"
        viewState={{ view: "overview" }}
        origin="https://example.test"
        inspectHref="/workspace/p1/observability/drilldown"
        onReset={onReset}
      />,
    );
    expect(screen.getByTestId("saved-view-label")).toHaveTextContent("Project overview");
    expect(screen.getByRole("link", { name: "Inspect" })).toHaveAttribute(
      "href",
      "/workspace/p1/observability/drilldown",
    );
    fireEvent.click(screen.getByRole("button", { name: "Share view" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("https://example.test/workspace/p1/observability"));
    expect(screen.getByTestId("saved-view-status")).toHaveTextContent("View link copied");
    fireEvent.click(screen.getByRole("button", { name: "Reset view" }));
    expect(onReset).toHaveBeenCalled();
  });

  it("shares run, agent, and event views and shows filters", async () => {
    writeText.mockResolvedValue(undefined);
    const onClear = vi.fn();
    const { rerender } = render(
      <SavedObservabilityView
        projectId="p1"
        viewState={{ run: "ABC123" }}
        origin="https://example.test"
        onReset={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share view" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith("https://example.test/workspace/p1/observability/drilldown?run=ABC123"),
    );
    rerender(
      <SavedObservabilityView
        projectId="p1"
        viewState={{ run: "ABC123", agent: "researcher", from: "2026-01-01", sort: "activity_count", order: "desc" }}
        origin="https://example.test"
        onReset={() => undefined}
        onClearFilters={onClear}
      />,
    );
    expect(screen.getByTestId("saved-view-label")).toHaveTextContent("Run ABC123 · Agent researcher");
    expect(screen.getByTestId("saved-view-filters")).toHaveTextContent("From:");
    expect(screen.getByTestId("saved-view-filters")).toHaveTextContent("Sort: activity_count ↓");
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClear).toHaveBeenCalled();
    rerender(
      <SavedObservabilityView
        projectId="p1"
        viewState={{ run: "ABC123", agent: "researcher", event: "e1" }}
        eventType="exploration"
        origin="https://example.test"
        onReset={() => undefined}
      />,
    );
    expect(screen.getByTestId("saved-view-label")).toHaveTextContent(
      "Run ABC123 · Agent researcher · Event exploration",
    );
    fireEvent.click(screen.getByRole("button", { name: "Share view" }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        "https://example.test/workspace/p1/observability/drilldown?run=ABC123&agent=researcher&event=e1",
      ),
    );
  });

  it("shows a manual fallback when clipboard fails and copies a safe summary", async () => {
    writeText.mockRejectedValue(new Error("denied"));
    render(
      <SavedObservabilityView
        projectId="p1"
        viewState={{ run: "r1", agent: "a1" }}
        runState="SYNTHESIZING"
        origin="https://example.test"
        onReset={() => undefined}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Share view" }));
    await waitFor(() => expect(screen.getByTestId("saved-view-status")).toHaveTextContent("Unable to copy view link"));
    expect(screen.getByLabelText("Copy URL manually")).toBeTruthy();
    writeText.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole("button", { name: "Copy investigation summary" }));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    const summary = String(writeText.mock.calls.at(-1)?.[0] || "");
    expect(summary).toContain("Project: p1");
    expect(summary).toContain("Run: r1");
    expect(summary.toLowerCase()).not.toContain("prompt");
    expect(summary.toLowerCase()).not.toContain("chain_of_thought");
    expect(summary).not.toContain("best agent");
  });
});
