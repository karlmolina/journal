import { describe, expect, it } from "vitest";
import { forToday, planWeek, weekDone, weekStart } from "./planWeek";
import type { WorkoutPlan } from "../hooks/useWorkoutPlans";
import type { Workout } from "../hooks/useWorkouts";

const ex = (name: string, sets = 3, superset = "") => ({
  name,
  sets,
  reps: "10",
  rest_seconds: 60,
  notes: "",
  superset,
});

const plan = {
  id: "p",
  plan: {
    title: "Plan",
    summary: "",
    safety_notes: [],
    sessions: [
      {
        day: "",
        focus: "",
        duration_minutes: 30,
        exercises: [ex("Squat"), ex("Row", 3, "A")],
      },
      {
        day: "",
        focus: "",
        duration_minutes: 30,
        exercises: [ex("squat", 2), ex("Plank", 2)],
      },
    ],
  },
} as unknown as WorkoutPlan;

const workout = (started_at: string, names: string[]) =>
  ({
    started_at,
    workout_sets: names.map((exercise_name) => ({ exercise_name, side: null })),
  }) as unknown as Workout;

describe("planWeek", () => {
  it("starts the week on Monday", () => {
    // Wednesday Dec 23 2026.
    const start = weekStart(new Date(2026, 11, 23, 15));
    expect(start.getDay()).toBe(1);
    expect(start.getDate()).toBe(21);
    expect(weekStart(new Date(2026, 11, 27, 9)).getDate()).toBe(21);
  });

  it("lists each exercise once with the week's sets", () => {
    const now = new Date(2026, 11, 23, 15);
    const week = planWeek(
      plan,
      [
        workout(new Date(2026, 11, 22, 8).toISOString(), [
          "Squat",
          "Squat",
          "Plank",
          "Plank",
        ]),
        // Last week doesn't count.
        workout(new Date(2026, 11, 20, 8).toISOString(), ["Row", "Row", "Row"]),
      ],
      now,
    );
    expect(week.map((w) => [w.exercise.name, w.planned, w.done])).toEqual([
      ["Squat", 5, 2],
      ["Row", 3, 0],
      ["Plank", 2, 2],
    ]);
    expect(week.map(weekDone)).toEqual([false, false, true]);
    expect(forToday(week[0])).toMatchObject({ sets: 3, superset: "" });
    expect(forToday({ ...week[0], done: 4 }).sets).toBe(1);
  });
});
