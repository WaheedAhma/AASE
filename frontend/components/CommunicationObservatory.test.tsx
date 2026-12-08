import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CommunicationObservatory } from "./CommunicationObservatory";
import type { CommunicationsResponse } from "@/lib/api";

const sample: CommunicationsResponse = {
  run_id: "run-1",
  summary: { total_messages: 2, agent_count: 3 },
  communications: [
    {
      event_id: "e1",
      run_id: "run-1",
      message_id: "m1",
      sender_agent_id: "launch-marketing",
      receiver: "orchestrator",
      receiver_agent_id: "orchestrator",
      message_type: "proposal",
      timestamp: "2026-08-30T08:22:14.000Z",
      message: "Launch campaign this year.",
      trace_id: "trace-1",
      payload: { recommendation: "Launch campaign this year." },
      envelope: {},
    },
    {
      event_id: "e2",
      run_id: "run-1",
      message_id: "m2",
      sender_agent_id: "launch-risk",
      receiver: "orchestrator",
      receiver_agent_id: "orchestrator",
      message_type: "critique",
      timestamp: "2026-08-30T08:22:20.000Z",
      message: "Do not full-launch.",
      trace_id: "trace-2",
      payload: { recommendation: "Do not full-launch." },
      envelope: {},
    },
  ],
};

describe("CommunicationObservatory", () => {
  it("renders sender, receiver, and type from real records", () => {
    render(<CommunicationObservatory data={sample} />);
    expect(screen.getByTestId("comm-observatory")).toBeInTheDocument();
    expect(screen.getByTestId("comm-timeline")).toHaveTextContent("launch-marketing → orchestrator");
    expect(screen.getByTestId("comm-timeline")).toHaveTextContent("proposal");
    expect(screen.getByTestId("comm-graph")).toHaveTextContent("launch-marketing → orchestrator");
    expect(screen.getByTestId("comm-graph")).toHaveTextContent("launch-risk → orchestrator");
  });

  it("filters by agent", () => {
    render(<CommunicationObservatory data={sample} />);
    fireEvent.change(screen.getByTestId("comm-agent-filter"), {
      target: { value: "launch-marketing" },
    });
    expect(screen.getByTestId("comm-timeline")).toHaveTextContent("Launch campaign this year.");
    expect(screen.getByTestId("comm-timeline")).not.toHaveTextContent("Do not full-launch.");
    fireEvent.click(screen.getByText("Show all"));
    expect(screen.getByTestId("comm-timeline")).toHaveTextContent("Do not full-launch.");
  });

  it("shows empty state when there are no MessageBus records", () => {
    render(
      <CommunicationObservatory
        data={{ run_id: "r", communications: [], summary: { total_messages: 0, agent_count: 0 } }}
      />,
    );
    expect(screen.getByTestId("comm-empty")).toHaveTextContent(
      "No agent-to-agent communication recorded for this run.",
    );
  });
});
