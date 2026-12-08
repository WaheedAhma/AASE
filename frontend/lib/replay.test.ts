import { describe, expect, it } from "vitest";
import type { AgentReplayItem } from "@/lib/api";
import {
  categoryForReplayType,
  filterReplayItems,
  firstEventForStage,
  replayActivityCounts,
  safeReplayDetails,
} from "@/lib/replay";

const row = (overrides?: Partial<AgentReplayItem>): AgentReplayItem => ({
  event_id: "e1",
  timestamp: "2026-08-30T10:00:00.000Z",
  type: "exploration",
  stage: "explore",
  title: "Exploration",
  message: "findings",
  status: null,
  source: "agent_event",
  category: "evidence",
  metadata: { finding_count: 3, evidence_ref_count: 5, prompt: "nope" },
  ...overrides,
});

describe("replay helpers", () => {
  it("maps categories and allow-lists safe details", () => {
    expect(categoryForReplayType("agent_started")).toBe("lifecycle");
    expect(categoryForReplayType("memory_retrieval")).toBe("memory");
    expect(categoryForReplayType("proposal")).toBe("decision");
    const details = safeReplayDetails(row());
    expect(details.some((item) => item.label === "Findings" && item.value === "3")).toBe(true);
    expect(details.some((item) => item.value === "nope")).toBe(false);
    const filtered = filterReplayItems([row(), row({ type: "execution", event_id: "e2" })], {
      category: "research",
    });
    expect(filtered.map((item) => item.type)).toEqual(["exploration"]);
    expect(firstEventForStage([row({ type: "conversation", stage: "meeting", event_id: "e3" })], "meeting")?.event_id).toBe("e3");
    expect(replayActivityCounts([row()]).explore).toBe(1);
  });
});
