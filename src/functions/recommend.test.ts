import { describe, expect, it } from "vitest";
import type { Exercise } from "../hooks/useExercises";
import type { Workout, WorkoutSet } from "../hooks/useWorkouts";
import type { ExerciseRating } from "../hooks/useExerciseRatings";
import { recommendExercises, unfinishedLastTime } from "./recommend";
import type { WorkoutPlan } from "../hooks/useWorkoutPlans";
import { nameKey } from "./exerciseName";

const lib = (
  name: string,
  body_regions: string[],
  more: Partial<Exercise> = {},
): Exercise => ({
  id: name,
  user_id: null,
  name,
  category: "strength",
  purposes: [],
  body_regions,
  dosage: "3 × 10",
  equipment: null,
  description: null,
  steps: [],
  unilateral: false,
  ...more,
});

const NOW = new Date(2026, 11, 6, 12).getTime();
const daysBack = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const workout = (days: number, ...names: string[]): Workout =>
  ({
    id: `w${days}`,
    started_at: daysBack(days),
    activity: null,
    workout_sets: names.map(
      (exercise_name) => ({ exercise_name }) as WorkoutSet,
    ),
  }) as Workout;

const library = [
  lib("Squat", ["quad"]),
  lib("Leg curl", ["hamstring"]),
  lib("Bench press", ["chest"]),
  lib("Row", ["upper_back"]),
  lib("Banded pull-apart", ["upper_back"], { equipment: "Resistance band" }),
  lib("Hip flexor stretch", ["hip"], { category: "stretch" }),
];
const lookup = (name: string) =>
  library.find((e) => nameKey(e.name) === nameKey(name));

const run = (
  history: Workout[],
  ratings: Record<string, number> = {},
  disliked: string[] = [],
) =>
  recommendExercises({
    library,
    history,
    lookup,
    ratingOf: (name) =>
      ratings[name]
        ? ({ rating: ratings[name], reason: null } as ExerciseRating)
        : undefined,
    disliked,
    now: NOW,
  });

describe("recommended exercises", () => {
  it("leaves out muscles worked today or yesterday", () => {
    const names = run([workout(1, "Squat"), workout(0, "Bench press")]).map(
      (r) => r.exercise.name,
    );
    expect(names).not.toContain("Squat");
    expect(names).not.toContain("Bench press");
    expect(names).toContain("Leg curl");
  });

  it("prefers new exercises and says why", () => {
    const [first] = run([workout(3, "Row")]);
    expect(first.reasons).toContain("New to you");
    expect(first.exercise.name).not.toBe("Row");
  });

  it("follows your ratings and drops 1 or 2 stars and dislikes", () => {
    const recs = run([], { Row: 5, Squat: 2 }, ["Leg curl"]);
    const names = recs.map((r) => r.exercise.name);
    expect(names[0]).toBe("Row");
    expect(names).not.toContain("Squat");
    expect(names).not.toContain("Leg curl");
    expect(recs[0].reasons).toContain("You rated it 5★");
  });

  it("skips gear you don't have", () => {
    expect(run([]).map((r) => r.exercise.name)).not.toContain(
      "Banded pull-apart",
    );
  });

  it("leaves muscles fresh for the next plan day and skips today's", () => {
    const names = recommendExercises({
      library,
      history: [],
      lookup,
      ratingOf: () => undefined,
      spare: ["Front squat", "Leg curl"],
      skip: ["Row"],
      now: NOW,
    }).map((r) => r.exercise.name);
    expect(names).not.toContain("Squat");
    expect(names).not.toContain("Leg curl");
    expect(names).not.toContain("Row");
    expect(names).toContain("Bench press");
  });
});

describe("unfinished last time", () => {
  const plan = {
    id: "p1",
    plan: {
      sessions: [
        {
          day: "Day 1",
          focus: "",
          duration_minutes: 30,
          exercises: [
            { name: "Squat", sets: 3, reps: "5", rest_seconds: 90, notes: "" },
            { name: "Row", sets: 3, reps: "10", rest_seconds: 60, notes: "" },
            {
              name: "Leg curl",
              sets: 2,
              reps: "10",
              rest_seconds: 60,
              notes: "",
            },
          ],
        },
      ],
    },
  } as unknown as WorkoutPlan;
  const last = {
    ...workout(1, "Squat", "Squat", "Squat", "Row"),
    plan_id: "p1",
    plan_session: 0,
    plan_changes: { removed: [2] },
  } as Workout;

  it("lists the plan exercises with sets left, taken out ones too", () => {
    const left = unfinishedLastTime([last], [plan], NOW);
    expect(left.map((u) => [u.planned.name, u.planned.sets, u.done])).toEqual([
      ["Row", 2, 1],
      ["Leg curl", 2, 0],
    ]);
  });

  it("puts them first in the recommendations", () => {
    const recs = recommendExercises({
      library,
      history: [last],
      lookup,
      ratingOf: () => undefined,
      unfinished: unfinishedLastTime([last], [plan], NOW),
      now: NOW,
    });
    expect(recs.slice(0, 2).map((r) => r.exercise.name)).toEqual([
      "Row",
      "Leg curl",
    ]);
    expect(recs[0].reasons[0]).toBe("1 of 3 sets done yesterday");
    expect(recs[1].planned?.sets).toBe(2);
    expect(recs.filter((r) => r.exercise.name === "Row")).toHaveLength(1);
  });

  it("ignores old workouts", () => {
    expect(
      unfinishedLastTime([{ ...last, started_at: daysBack(20) }], [plan], NOW),
    ).toEqual([]);
  });
});
