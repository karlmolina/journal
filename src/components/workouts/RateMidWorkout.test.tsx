import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { doneSet, exercise, renderWorkout } from "../../test/workoutHarness";

const dialog = () => within(screen.getByRole("dialog"));

describe("rating an exercise mid-workout", () => {
  it("rates it from the Options drawer, with an optional why", async () => {
    const user = userEvent.setup();
    const w = renderWorkout(
      [exercise("Squat", { sets: 3 }), exercise("Bench")],
      [doneSet("Squat")],
    );
    render(<w.Harness />);

    await user.click(screen.getByRole("button", { name: "Bench options" }));
    // Just the stars until one is picked.
    expect(
      dialog().queryByLabelText("Why you rated it that way"),
    ).not.toBeInTheDocument();
    await user.click(dialog().getByRole("radio", { name: "4 stars" }));
    await user.type(
      dialog().getByLabelText("Why you rated it that way"),
      "Easy on my shoulder",
    );
    await user.click(dialog().getByRole("button", { name: "Save rating" }));
    expect(w.onRate).toHaveBeenCalledWith("Bench", 4, "Easy on my shoulder");

    // Saved: the stars stay picked, no Save button left.
    expect(dialog().getByRole("radio", { name: "4 stars" })).toBeChecked();
    expect(
      dialog().queryByRole("button", { name: "Save rating" }),
    ).not.toBeInTheDocument();
  });
});
