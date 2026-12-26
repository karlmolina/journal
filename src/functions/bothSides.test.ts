import { describe, expect, it } from "vitest";
import { bothSides, bothSidesGoal } from "./setTimerState";
import { applyPlanChanges, swappedReps } from "./planProgress";

const set = {
  exercise_name: "Lunge",
  reps: 8,
  weight: 20,
  duration_seconds: 61,
  side: "right" as const,
};

describe("bothSides", () => {
  it("splits one clock's time into a right and a left set", () => {
    const [right, left] = bothSides(set, true);
    expect(right).toMatchObject({
      side: "right",
      duration_seconds: 31,
      reps: 8,
    });
    expect(left).toMatchObject({ side: "left", duration_seconds: 30, reps: 8 });
  });

  it("leaves a one-side set alone", () => {
    expect(bothSides(set, false)).toEqual([set]);
  });

  it("doubles a hold's goal for both sides", () => {
    expect(bothSidesGoal(30, true)).toBe(60);
    expect(bothSidesGoal(30, false)).toBe(30);
    expect(bothSidesGoal(null, true)).toBe(null);
  });
});

describe("swappedReps", () => {
  it("drops a hold's time for a rep exercise from the library", () => {
    expect(
      swappedReps("Single-leg Romanian deadlift", "30 sec", "3 × 8 each side"),
    ).toBe("8");
  });

  it("keeps the plan's reps when it's the same kind of set", () => {
    expect(swappedReps("Split squat", "8-10", "3 x 12")).toBe("8-10");
    expect(swappedReps("Side plank", "30 sec", "3 × 45 sec")).toBe("30 sec");
  });

  it("goes by the last time without a library entry", () => {
    expect(
      swappedReps("Wall sit", "10", null, { reps: null, duration_seconds: 40 }),
    ).toBe("40 sec");
    expect(
      swappedReps("Row", "30 sec", null, { reps: 12, duration_seconds: 50 }),
    ).toBe("12");
  });

  it("guesses from the name with nothing else", () => {
    expect(swappedReps("Copenhagen plank", "10")).toBe("30 sec");
    expect(swappedReps("Goblet squat", "30 sec")).toBe("10");
  });
});

describe("applyPlanChanges with own", () => {
  it("gives a swapped-in exercise its own reps and sides", () => {
    const [e] = applyPlanChanges(
      [
        {
          name: "Hip thrust hold",
          sets: 3,
          reps: "30 sec",
          rest_seconds: 60,
          notes: "",
          unilateral: false,
        },
      ],
      { swaps: { 0: "Single-leg Romanian deadlift" } },
      () => ({ reps: "8", unilateral: true }),
    );
    expect(e).toMatchObject({ reps: "8", unilateral: true, sets: 3 });
  });
});
