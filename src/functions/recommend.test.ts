import { describe, expect, it } from "vitest";
import type { Exercise } from "../hooks/useExercises";
import type { Workout, WorkoutSet } from "../hooks/useWorkouts";
import type { ExerciseRating } from "../hooks/useExerciseRatings";
import { recommendExercises } from "./recommend";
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
