import { describe, expect, it } from "vitest";
import type { PlannedExercise } from "../hooks/useWorkoutPlans";
import type { Workout, WorkoutSet } from "../hooks/useWorkouts";
import {
  addToWorkoutAfter,
  applyPlanChanges,
  currentExerciseIndex,
  endExercise,
  moveExercise,
  nextSessionIndex,
  nextSide,
  plannedReps,
  plannedSeconds,
  remapPlanChanges,
  editExercise,
  setPrefill,
  setSetCount,
  setSides,
  swapExercise,
  withSetCount,
  workoutOrder,
} from "./planProgress";

const ex = (name: string, more: Partial<PlannedExercise> = {}) => ({
  name,
  sets: 2,
  reps: "8",
  rest_seconds: 60,
  notes: "",
  ...more,
});
const set = (exercise_name: string, side: WorkoutSet["side"] = null) =>
  ({ exercise_name, side }) as WorkoutSet;

describe("plannedReps and plannedSeconds", () => {
  it("reads reps from a rep range", () => {
    expect(plannedReps("8-10")).toBe(8);
    expect(plannedReps("12")).toBe(12);
  });
  it("gives no reps for timed or distance targets", () => {
    expect(plannedReps("30 sec")).toBeNull();
    expect(plannedReps("400 m")).toBeNull();
    expect(plannedReps("1:30")).toBeNull();
  });
  it("reads times", () => {
    expect(plannedSeconds("15 min")).toBe(900);
    expect(plannedSeconds("30-45 sec")).toBe(30);
    expect(plannedSeconds("1:30")).toBe(90);
    expect(plannedSeconds("8-10")).toBeNull();
  });
});

describe("currentExerciseIndex", () => {
  const plan = [ex("Squat"), ex("Lunge", { unilateral: true })];
  it("is the first exercise with sets to go", () => {
    expect(currentExerciseIndex(plan, [])).toBe(0);
    expect(currentExerciseIndex(plan, [set("Squat"), set("squat ")])).toBe(1);
  });
  it("counts a one-sided set once both sides are done", () => {
    const sets = [set("Squat"), set("Squat"), set("Lunge", "right")];
    expect(currentExerciseIndex(plan, sets)).toBe(1);
    sets.push(set("Lunge", "left"), set("Lunge", "right"));
    expect(currentExerciseIndex(plan, sets)).toBe(1);
    sets.push(set("Lunge", "left"));
    expect(currentExerciseIndex(plan, sets)).toBeNull();
  });
});

describe("nextSide", () => {
  it("starts on the right, then evens up with the left", () => {
    expect(nextSide("Lunge", [])).toBe("right");
    expect(nextSide("Lunge", [set("Lunge", "right")])).toBe("left");
    expect(
      nextSide("Lunge", [set("Lunge", "right"), set("Lunge", "left")]),
    ).toBe("right");
  });
});

describe("nextSessionIndex", () => {
  const plan = (id: string, revised_from: string | null = null) => ({
    id,
    revised_from,
    plan: { sessions: [{}, {}, {}] },
  });
  const workout = (plan_id: string, plan_session: number) =>
    ({ plan_id, plan_session }) as Workout;

  it("is the day after the last one done, wrapping around", () => {
    const p = plan("p1");
    // @ts-expect-error only the fields it reads
    expect(nextSessionIndex(p, [p], [])).toBe(0);
    // @ts-expect-error only the fields it reads
    expect(nextSessionIndex(p, [p], [workout("p1", 1)])).toBe(2);
    // @ts-expect-error only the fields it reads
    expect(nextSessionIndex(p, [p], [workout("p1", 2)])).toBe(0);
  });
  it("counts workouts done on an earlier version of the plan", () => {
    const old = plan("p1");
    const revised = plan("p2", "p1");
    // @ts-expect-error only the fields it reads
    expect(nextSessionIndex(revised, [old, revised], [workout("p1", 0)])).toBe(
      1,
    );
  });
});

describe("plan changes for one workout", () => {
  const day = [ex("Squat", { weight: 100 }), ex("Row"), ex("Plank")];

  it("swaps an exercise, keeping sets and rest but not weight", () => {
    const changes = swapExercise(null, 0, "Goblet squat", "Squat");
    const [first] = applyPlanChanges(day, changes);
    expect(first).toMatchObject({
      name: "Goblet squat",
      sets: 2,
      rest_seconds: 60,
      swapped_from: "Squat",
    });
    expect(first.weight).toBeUndefined();
  });

  it("swapping back to the plan's exercise undoes the swap", () => {
    const swapped = swapExercise(null, 0, "Goblet squat", "Squat");
    const back = swapExercise(swapped, 0, "squat", "Squat");
    expect(applyPlanChanges(day, back)[0].name).toBe("Squat");
  });

  it("changes how many sets (rounds) exercises have today", () => {
    const changes = setSetCount(null, [0, 1], 4);
    expect(applyPlanChanges(day, changes).map((e) => e.sets)).toEqual([
      4, 4, 2,
    ]);
    // A swap keeps today's count, and a move takes it along.
    const swapped = swapExercise(changes, 0, "Goblet squat", "Squat");
    expect(applyPlanChanges(day, swapped)[0].sets).toBe(4);
    const moved = remapPlanChanges(changes, (i) => (i + 1) % 3);
    expect(moved.sets).toEqual({ "1": 4, "2": 4 });
  });

  it("changes the sets in a plan day", () => {
    expect(withSetCount(day, [1, 2], 5).map((e) => e.sets)).toEqual([2, 5, 5]);
  });

  it("ends an exercise early, and picks it back up", () => {
    const ended = endExercise(null, 1, true);
    expect(applyPlanChanges(day, ended)[1].ended).toBe(true);
    expect(applyPlanChanges(day, endExercise(ended, 1, false))[1].ended).toBe(
      undefined,
    );
  });

  it("switches sides just for today, and back", () => {
    const one = setSides(null, 2, true, false);
    expect(applyPlanChanges(day, one)[2]).toMatchObject({
      unilateral: true,
      sides_changed: true,
    });
    expect(setSides(one, 2, false, false).sides).toEqual({});
  });

  it("adds an exercise right after another, or at the end", () => {
    const names = (changes: Parameters<typeof applyPlanChanges>[1]) =>
      applyPlanChanges(day, changes).map((e) => e.name);
    const first = addToWorkoutAfter(null, 3, ex("Curl"), 0);
    expect(names(first)).toEqual(["Squat", "Curl", "Row", "Plank"]);
    // The next one after the one just added, in today's order.
    const second = addToWorkoutAfter(first, 3, ex("Dip"), 3);
    expect(names(second)).toEqual(["Squat", "Curl", "Dip", "Row", "Plank"]);
    // With no place given it goes last, keeping the order so far.
    expect(names(addToWorkoutAfter(second, 3, ex("Run")))).toEqual([
      "Squat",
      "Curl",
      "Dip",
      "Row",
      "Plank",
      "Run",
    ]);
  });

  it("puts today's order first, then anything left out", () => {
    expect(workoutOrder({ order: [2, 0, 2, 9] }, 3)).toEqual([2, 0, 1]);
    const names = applyPlanChanges(day, { order: [2, 0, 1] }).map(
      (e) => e.name,
    );
    expect(names).toEqual(["Plank", "Squat", "Row"]);
  });
});

describe("moveExercise", () => {
  it("moves a superset as a whole past its neighbor", () => {
    const day = [
      ex("Squat"),
      ex("Push-up", { superset: "A" }),
      ex("Row", { superset: "a" }),
    ];
    const moved = moveExercise(day, 0, 1);
    expect(moved?.exercises.map((e) => e.name)).toEqual([
      "Push-up",
      "Row",
      "Squat",
    ]);
    expect(moved?.from).toEqual([1, 2, 0]);
  });
  it("moves within a superset past its partner", () => {
    const day = [
      ex("Push-up", { superset: "A" }),
      ex("Row", { superset: "A" }),
    ];
    expect(moveExercise(day, 1, -1)?.exercises.map((e) => e.name)).toEqual([
      "Row",
      "Push-up",
    ]);
  });
  it("can't move past the ends", () => {
    expect(moveExercise([ex("Squat"), ex("Row")], 0, -1)).toBeNull();
  });
});

describe("setPrefill", () => {
  const workout = (...sets: Partial<WorkoutSet>[]) =>
    ({ workout_sets: sets as WorkoutSet[] }) as Workout;
  const squat = (weight: number | null, reps = 5) =>
    ({ exercise_name: "Squat", weight, reps }) as Partial<WorkoutSet>;
  const plan = [ex("Squat", { reps: "8", weight: 100 })];

  it("uses this workout's last set of the exercise for the weight", () => {
    const active = workout(
      squat(110),
      { exercise_name: "Row", weight: 50 },
      squat(115),
    );
    expect(setPrefill("squat", active, [], plan)).toMatchObject({
      weight: 115,
      reps: 5,
    });
  });

  it("starts from last time's set on a later day, over the plan", () => {
    const active = workout({ exercise_name: "Row", weight: 50 });
    expect(
      setPrefill("Squat", active, [workout(squat(90, 6))], plan),
    ).toMatchObject({ weight: 90, reps: 6 });
  });

  it("uses the plan's numbers the first time", () => {
    expect(setPrefill("Squat", workout(), [], plan)).toMatchObject({
      weight: 100,
      reps: 8,
    });
  });

  it("falls back to last time without a plan weight", () => {
    expect(
      setPrefill("Squat", workout(), [workout(squat(90, 6))]),
    ).toMatchObject({ weight: 90, reps: 6 });
  });
});

describe("editing an exercise for one workout", () => {
  const plan = [ex("Squat", { weight: 100 }), ex("Row")];

  it("changes its numbers and notes on top of the plan", () => {
    const changes = editExercise(null, 0, { reps: "5", weight: 120 });
    expect(applyPlanChanges(plan, changes)[0]).toMatchObject({
      name: "Squat",
      reps: "5",
      weight: 120,
      edited: true,
    });
  });

  it("drops the edits when it's swapped for another", () => {
    const edited = editExercise(null, 0, { weight: 120 });
    const swapped = swapExercise(edited, 0, "Front squat", "Squat");
    expect(applyPlanChanges(plan, swapped)[0].weight).toBeUndefined();
  });

  it("follows the exercise when the plan day is reordered", () => {
    const changes = editExercise(null, 0, { reps: "5" });
    const moved = remapPlanChanges(changes, (i) => 1 - i);
    expect(moved.edits).toEqual({ 1: { reps: "5" } });
  });

  it("starts the next set at a weight changed after the last one", () => {
    const active = {
      workout_sets: [
        {
          exercise_name: "Squat",
          weight: 100,
          reps: 8,
          created_at: "2026-11-24T10:00:00Z",
        },
      ],
    } as Workout;
    const later = [
      { ...plan[0], weight: 120, weight_changed_at: "2026-11-24T10:01:00Z" },
    ];
    const earlier = [
      { ...plan[0], weight: 120, weight_changed_at: "2026-11-24T09:59:00Z" },
    ];
    expect(setPrefill("Squat", active, [], later).weight).toBe(120);
    expect(setPrefill("Squat", active, [], earlier).weight).toBe(100);
  });
});
