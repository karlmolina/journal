import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { exercise, renderWorkout } from "../../test/workoutHarness";
import {
  flushDeletes,
  pendingDelete,
  undoDelete,
} from "../../functions/undoDelete";

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const noButton = (name: string | RegExp) =>
  expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
const time = () =>
  (screen.getByRole("textbox", { name: "Time" }) as HTMLInputElement).value;

describe("pausing and resetting the set's clock", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  it("stands still while paused and saves only the time it ran", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const w = renderWorkout([exercise("Plank", { sets: 2, reps: "30 sec" })]);
    render(<w.Harness />);

    await user.click(button("Start"));
    await wait(10_000);
    await user.click(button("Pause"));
    const paused = time();
    await wait(20_000);
    expect(time()).toBe(paused);

    await user.click(button("Resume"));
    await wait(5_000);
    await user.click(button("Finish"));

    const seconds = w.onAddSet.mock.calls[0][0].duration_seconds;
    expect(seconds).toBeGreaterThanOrEqual(14);
    expect(seconds).toBeLessThanOrEqual(16);
  });

  it("goes back to 0:00 on Reset and keeps going", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const w = renderWorkout([exercise("Plank", { sets: 2, reps: "30 sec" })]);
    render(<w.Harness />);

    await user.click(button("Start"));
    await wait(12_000);
    await user.click(button("Reset"));
    expect(time()).toBe("0:00");
    await wait(4_000);
    await user.click(button("Finish"));

    const seconds = w.onAddSet.mock.calls[0][0].duration_seconds;
    expect(seconds).toBeGreaterThanOrEqual(3);
    expect(seconds).toBeLessThanOrEqual(5);
  });
});

describe("removing an exercise from today", () => {
  afterEach(() => flushDeletes());

  it("takes it out of the workout, and Undo puts it back", async () => {
    const user = userEvent.setup();
    const w = renderWorkout([
      exercise("Squat"),
      exercise("Bench"),
      exercise("Lunge"),
    ]);
    render(<w.Harness />);

    await user.click(button("Bench options"));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Remove from today",
      }),
    );

    noButton("Bench options");
    expect(button("Lunge options")).toBeInTheDocument();
    expect(w.workout().plan_changes?.removed).toEqual([1]);

    // The toast's Undo.
    act(() => undoDelete(pendingDelete()!.id));
    expect(button("Bench options")).toBeInTheDocument();
    expect(w.workout().plan_changes?.removed).toEqual([]);
  });

  it("isn't offered once a set of it is done", async () => {
    const user = userEvent.setup();
    const w = renderWorkout([exercise("Squat"), exercise("Bench")]);
    render(<w.Harness />);

    await user.click(button("Start"));
    await user.click(button("Finish"));
    await user.click(button("Squat options"));
    expect(
      within(screen.getByRole("dialog")).queryByRole("button", {
        name: "Remove from today",
      }),
    ).toBeNull();
  });
});
