import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { exercise, renderWorkout } from "../../test/workoutHarness";
import WeekInWorkout from "./WeekInWorkout";
import { totalVolume } from "../../functions/workoutSets";
import type { WorkoutSet } from "../../hooks/useWorkouts";

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const dialog = () => within(screen.getByRole("dialog"));

describe("Reps or Hold when editing an exercise", () => {
  it("turns a rep exercise into a hold and back", async () => {
    const user = userEvent.setup();
    const w = renderWorkout([exercise("Plank", { sets: 3, reps: "10" })]);
    render(<w.Harness />);

    await user.click(button("Plank options"));
    await user.click(dialog().getByRole("button", { name: "Edit exercise" }));
    const reps = dialog().getByLabelText("Reps or time per set");
    expect(dialog().getByRole("button", { name: "Reps" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(dialog().getByRole("button", { name: "Hold" }));
    expect(reps).toHaveValue("30 sec");
    await user.click(dialog().getByRole("button", { name: "Save" }));
    expect(w.workout().plan_changes?.edits?.[0]).toMatchObject({
      reps: "30 sec",
    });

    await user.click(button("Plank options"));
    await user.click(dialog().getByRole("button", { name: "Edit exercise" }));
    expect(dialog().getByRole("button", { name: "Hold" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(dialog().getByRole("button", { name: "Reps" }));
    expect(dialog().getByLabelText("Reps or time per set")).toHaveValue("10");
  });
});

describe("assisted weight", () => {
  it("saves a weight below 0 from the Edit form", async () => {
    const user = userEvent.setup();
    const w = renderWorkout([exercise("Dip", { sets: 3, reps: "8" })]);
    render(<w.Harness />);

    await user.click(button("Dip options"));
    await user.click(dialog().getByRole("button", { name: "Edit exercise" }));
    const weight = dialog().getByLabelText(/^Weight in/);
    await user.clear(weight);
    await user.type(weight, "-30");
    await user.click(dialog().getByRole("button", { name: "Save" }));

    expect(w.workout().plan_changes?.edits?.[0]).toMatchObject({
      weight: -30,
    });
    expect(screen.getByText(/8 at -30 lb/)).toBeInTheDocument();
  });

  it("adds nothing to the volume", () => {
    const set = (weight: number) =>
      ({ reps: 10, weight }) as unknown as WorkoutSet;
    expect(totalVolume([set(50), set(-30)])).toBe(500);
  });
});

describe("the + button along the bottom", () => {
  it("opens the add form", async () => {
    const user = userEvent.setup();
    const w = renderWorkout([exercise("Squat"), exercise("Bench")]);
    render(<w.Harness />);

    await user.click(button("Add an exercise"));
    expect(screen.getByLabelText("Reps or time per set")).toBeInTheDocument();
  });
});

describe("this week in the workout", () => {
  const week = [
    { exercise: exercise("Squat", { sets: 3 }), planned: 6, done: 6 },
    { exercise: exercise("Row", { sets: 3 }), planned: 6, done: 2 },
    { exercise: exercise("Dip", { sets: 3 }), planned: 3, done: 0 },
  ];

  it("lists what's left, done ones last, and adds one to today", async () => {
    const user = userEvent.setup();
    const added: string[] = [];
    render(
      <WeekInWorkout
        title="Strength"
        week={week}
        today={["Dip"]}
        onAdd={(w) => added.push(w.exercise.name)}
      />,
    );
    expect(screen.getByText("2 of 3 still to do")).toBeInTheDocument();
    const rows = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(rows[0]).toContain("Row");
    expect(rows[2]).toContain("Squat");
    expect(rows[2]).toContain("✓ Done");
    // Dip is already in today's workout.
    expect(
      screen.queryByRole("button", { name: "Add Dip to today" }),
    ).toBeNull();
    await user.click(button("Add Row to today"));
    expect(added).toEqual(["Row"]);

    await user.click(button(/This week/));
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });
});
