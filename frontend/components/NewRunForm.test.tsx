import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NewRunForm } from "./NewRunForm";
import { IcsNotice } from "./IcsNotice";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe("IcsNotice", () => {
  it("explains ICS is not a real-world probability", () => {
    render(<IcsNotice />);
    expect(screen.getByText(/Internal Consistency Score/i)).toBeInTheDocument();
    expect(screen.getByText(/not a real-world probability/i)).toBeInTheDocument();
  });
});

describe("NewRunForm", () => {
  it("asks the business question in plain language", () => {
    render(<NewRunForm projectId="11111111-1111-1111-1111-111111111111" />);
    expect(screen.getByTestId("new-run-form")).toBeInTheDocument();
    expect(screen.getByText(/The business question/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ask the strategy team/i })).toBeInTheDocument();
    expect(screen.getByText(/Spend cap/i)).toBeInTheDocument();
  });
});
