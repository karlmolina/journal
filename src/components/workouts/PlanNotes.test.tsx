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

describe("comments on a plan day", () => {
  it("shows only that day's comments and saves a new one", async () => {
    const onAdd = vi.fn().mockResolvedValue(true);
    const onRemove = vi.fn();
    const setOpen = vi.fn();
    render(
      <PlanNotes
        planId="p1"
        day={1}
        open
        setOpen={setOpen}
        notes={[
          { text: "Love the holds", at: "2026-12-01T12:00:00Z" },
          { text: "Too long", at: "2026-12-02T12:00:00Z", day: 1 },
          { text: "Easy", at: "2026-12-02T12:00:00Z", day: 0 },
        ]}
        onAdd={onAdd}
        onRemove={onRemove}
      />,
    );
    expect(screen.getByText("Too long")).toBeInTheDocument();
    expect(screen.queryByText("Love the holds")).not.toBeInTheDocument();
    expect(screen.queryByText("Easy")).not.toBeInTheDocument();
    await userEvent.type(
      screen.getByLabelText("Comment on this day"),
      "Knee felt off",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save comment" }));
    expect(onAdd).toHaveBeenCalledWith("Knee felt off");
    expect(setOpen).toHaveBeenCalledWith(false);
    await userEvent.click(
      screen.getByRole("button", { name: "Delete note: Too long" }),
    );
    expect(onRemove).toHaveBeenCalledWith(1);
  });
});

describe("pain rating", () => {
  it("describes what the level feels like", () => {
    render(<PainSlider value={4} onChange={() => {}} />);
    expect(screen.getByText(/You feel it while you move/)).toBeInTheDocument();
  });
});
