import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PlanNotes from "./PlanNotes";
import PainSlider from "./PainSlider";

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" } }),
}));

describe("notes on a plan", () => {
  it("adds a note and deletes one", async () => {
    const onAdd = vi.fn().mockResolvedValue(true);
    const onRemove = vi.fn();
    render(
      <PlanNotes
        planId="p1"
        notes={[{ text: "Love the holds", at: "2026-12-01T12:00:00Z" }]}
        onAdd={onAdd}
        onRemove={onRemove}
      />,
    );
    expect(screen.getByText("Love the holds")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "+ Add a note" }));
    await userEvent.type(
      screen.getByLabelText("Note on this plan"),
      "Day 2 is too long",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(onAdd).toHaveBeenCalledWith("Day 2 is too long");
    expect(
      await screen.findByRole("button", { name: "+ Add a note" }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Delete note: Love the holds" }),
    );
    expect(onRemove).toHaveBeenCalledWith(0);
  });
});

describe("pain rating", () => {
  it("describes what the level feels like", () => {
    render(<PainSlider value={4} onChange={() => {}} />);
    expect(screen.getByText(/You feel it while you move/)).toBeInTheDocument();
  });
});
