import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgentMemoryPanel } from "./AgentMemoryPanel";
import type { AgentMemoryResponse } from "@/lib/api";

const packed: AgentMemoryResponse = {
  agent_id: "launch-marketing",
  project_id: "p1",
  run_id: "run-1",
  memory_count: 2,
  limit: 50,
  offset: 0,
  memories: [
    {
      id: "m1",
      agent_id: "launch-marketing",
      project_id: "p1",
      run_id: "run-1",
      memory_scope: "team",
      memory_type: "finding",
      content: "Price sensitivity is high among mass-market buyers.",
      source_type: "exploration",
      source_id: "evt-1",
      created_at: "2026-08-30T08:22:14.000Z",
      updated_at: "2026-08-30T08:22:14.000Z",
    },
    {
      id: "m2",
      agent_id: "launch-marketing",
      project_id: "p1",
      run_id: "run-1",
      memory_scope: "team",
      memory_type: "insight",
      content: "Recommend a controlled beta rather than a full launch.",
      source_type: "exploration",
      source_id: "evt-1",
      created_at: "2026-08-30T08:22:14.000Z",
      updated_at: "2026-08-30T08:22:14.000Z",
    },
  ],
};

describe("AgentMemoryPanel", () => {
  it("renders real memory records and metadata", async () => {
    const loadMemory = vi.fn().mockResolvedValue(packed);
    render(<AgentMemoryPanel runId="run-1" agentId="launch-marketing" loadMemory={loadMemory} />);
    expect(screen.getByTestId("memory-loading")).toBeTruthy();
    await waitFor(() => expect(screen.getAllByTestId("memory-card").length).toBe(2));
    expect(screen.getByTestId("agent-memory")).toHaveTextContent("Finding");
    expect(screen.getByTestId("agent-memory")).toHaveTextContent("Price sensitivity");
    expect(screen.getByTestId("agent-memory")).toHaveTextContent("Exploration event");
    expect(screen.getByTestId("agent-memory")).toHaveTextContent("team");
    expect(screen.getByTestId("agent-memory")).toHaveTextContent("run-1");
  });

  it("shows stored vs used-in-run counts", async () => {
    const loadMemory = vi.fn().mockResolvedValue(packed);
    render(
      <AgentMemoryPanel
        runId="run-1"
        agentId="launch-marketing"
        loadMemory={loadMemory}
        usedInRun={[
          {
            run_id: "run-1",
            event_id: "r1",
            agent_id: "launch-marketing",
            agent_name: null,
            agent_role: "domain_expert",
            event_type: "memory_retrieval",
            timestamp: "2026-08-30T08:22:14.000Z",
            status: null,
            message: "2 memories loaded for this run",
            payload: {
              memory_count: 2,
              memory_ids: ["m1", "m2"],
              memory_types: ["finding"],
              memory_scopes: ["team"],
            },
          },
        ]}
      />,
    );
    await waitFor(() => expect(screen.getByTestId("memory-stored-count")).toHaveTextContent("2"));
    expect(screen.getByTestId("memory-used-count")).toHaveTextContent("2");
    expect(screen.getByTestId("memory-used-list")).toHaveTextContent("2 memories loaded");
  });

  it("shows zero retrieved memories", async () => {
    const loadMemory = vi.fn().mockResolvedValue(packed);
    render(<AgentMemoryPanel runId="run-1" agentId="launch-marketing" loadMemory={loadMemory} />);
    await waitFor(() => expect(screen.getByTestId("memory-stored-count")).toHaveTextContent("2"));
    expect(screen.getByTestId("memory-used-count")).toHaveTextContent("0");
    expect(screen.getByTestId("memory-used-empty")).toBeTruthy();
  });

  it("shows empty state", async () => {
    const loadMemory = vi.fn().mockResolvedValue({
      ...packed,
      memory_count: 0,
      memories: [],
    });
    render(<AgentMemoryPanel runId="run-1" agentId="launch-marketing" loadMemory={loadMemory} />);
    await waitFor(() => expect(screen.getByTestId("memory-empty")).toBeTruthy());
    expect(screen.getByTestId("memory-empty")).toHaveTextContent("No persistent memory yet");
  });

  it("filters by memory type", async () => {
    const loadMemory = vi.fn().mockResolvedValue(packed);
    render(<AgentMemoryPanel runId="run-1" agentId="launch-marketing" loadMemory={loadMemory} />);
    await waitFor(() => expect(screen.getAllByTestId("memory-card").length).toBe(2));
    fireEvent.click(screen.getByRole("button", { name: "Finding" }));
    expect(screen.getAllByTestId("memory-card").length).toBe(1);
    expect(screen.getByTestId("agent-memory")).toHaveTextContent("Price sensitivity");
    expect(screen.getByTestId("agent-memory")).not.toHaveTextContent("controlled beta");
  });

  it("reloads when the agent changes", async () => {
    const loadMemory = vi.fn().mockImplementation((_run: string, agentId: string) =>
      Promise.resolve({
        ...packed,
        agent_id: agentId,
        memories: agentId === "launch-risk" ? [] : packed.memories,
        memory_count: agentId === "launch-risk" ? 0 : 2,
      }),
    );
    const { rerender } = render(
      <AgentMemoryPanel runId="run-1" agentId="launch-marketing" loadMemory={loadMemory} />,
    );
    await waitFor(() => expect(screen.getAllByTestId("memory-card").length).toBe(2));
    rerender(<AgentMemoryPanel runId="run-1" agentId="launch-risk" loadMemory={loadMemory} />);
    await waitFor(() => expect(screen.getByTestId("memory-empty")).toBeTruthy());
    expect(loadMemory).toHaveBeenCalledWith("run-1", "launch-risk", expect.anything());
  });

  it("shows error and retry", async () => {
    const loadMemory = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(packed);
    render(<AgentMemoryPanel runId="run-1" agentId="launch-marketing" loadMemory={loadMemory} />);
    await waitFor(() => expect(screen.getByTestId("memory-error")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getAllByTestId("memory-card").length).toBe(2));
  });
});
