// A plan done as a weekly set of exercises instead of days in order: each
// day you start a blank workout, pick what you want from the plan, and see
// which exercises still have sets left this week.
import type { PlannedExercise, WorkoutPlan } from "../hooks/useWorkoutPlans";
import type { Workout } from "../hooks/useWorkouts";
import { nameKey } from "./exerciseName";
import { countSets } from "./supersets";

export interface WeekExercise {
  // The first time it's in the plan, with its reps, rest and weight.
  exercise: PlannedExercise;
  // Its sets across every day of the plan.
  planned: number;
  // Sets of it logged so far this week.
  done: number;
}

// Monday 00:00 of the week `now` is in, local time.
export function weekStart(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

// Every exercise of the plan once, in plan order, with how many of its sets
// are done this week.
export function planWeek(
  plan: WorkoutPlan,
  workouts: Workout[],
  now = new Date(),
): WeekExercise[] {
  const since = weekStart(now).getTime();
  const sets = workouts
    .filter((w) => Date.parse(w.started_at) >= since)
    .flatMap((w) => w.workout_sets);
  const byName = new Map<string, WeekExercise>();
  for (const session of plan.plan.sessions)
    for (const e of session.exercises) {
      const key = nameKey(e.name);
      const seen = byName.get(key);
      if (seen) seen.planned += e.sets;
      else byName.set(key, { exercise: e, planned: e.sets, done: 0 });
    }
  for (const w of byName.values())
    w.done = countSets(w.exercise.name, !!w.exercise.unilateral, sets);
  return [...byName.values()];
}

export const weekDone = (w: WeekExercise) => w.done >= w.planned;

// A plan exercise as it goes into today's blank workout: the rest of this
// week's sets (at most its usual count), and no superset, since today's
// circuits are picked in the workout.
export function forToday(w: WeekExercise): PlannedExercise {
  const left = Math.max(1, w.planned - w.done);
  return {
    ...w.exercise,
    sets: Math.min(left, w.exercise.sets),
    superset: "",
    disliked: undefined,
  };
}
