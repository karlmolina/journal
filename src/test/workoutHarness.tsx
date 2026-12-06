import type { ExerciseRating } from "../hooks/useExerciseRatings";
import { useState } from "react";
import { vi } from "vitest";
import ActiveWorkout from "../components/workouts/ActiveWorkout";
import type { PlannedExercise } from "../hooks/useWorkoutPlans";
import type { SetInput, Workout, WorkoutSet } from "../hooks/useWorkouts";
import type { ExerciseNotes } from "../hooks/useExerciseNotes";
import { addToWorkoutAfter, applyPlanChanges } from "../functions/planProgress";
import useProgression from "../hooks/useProgression";
import { nameKey } from "../functions/exerciseName";

// A planned exercise with the usual fields filled in.
export const exercise = (
  name: string,
  more: Partial<PlannedExercise> = {},
): PlannedExercise => ({
  name,
  sets: 2,
  reps: "8",
  rest_seconds: 60,
  notes: "",
  ...more,
});

const noNotes = (addNote: ExerciseNotes["addNote"]): ExerciseNotes =>
  ({
    notesFor: () => [],
    notesForInjury: () => [],
    addNote,
    updateNote: async () => true,
    removeNote: () => {},
    error: null,
    dismissError: () => {},
  }) as unknown as ExerciseNotes;

// The workout page's active workout for a plan day, with the sets kept in
// memory the way the Session page keeps them. `onAddSet` and `onRemoveSets`
// are spies, to check what would be saved. Added exercises go to this
// workout only, the way Session adds them.
export function renderWorkout(
  exercises: PlannedExercise[],
  sets: WorkoutSet[] = [],
  supersets: string[][] | null = null,
  // Finished workouts, newest first, for what you did last time.
  history: Workout[] = [],
  // A workout without a plan: `exercises` stand for the ones added to it.
  free = false,
) {
  const onAddSet = vi.fn();
  const onRemoveSets = vi.fn();
  const onAddExercise = vi.fn();
  const onRate = vi.fn();
  const onAddNote = vi.fn<ExerciseNotes["addNote"]>(async () => {});
  const notes = noNotes(onAddNote);
  let latest: Workout;
  let n = sets.length;

  function Harness() {
    const [workout, setWorkout] = useState<Workout>({
      id: "w1",
      started_at: new Date(Date.now() - 5 * 60_000).toISOString(),
      paused_at: null,
      paused_seconds: 0,
      ended_at: null,
      notes: null,
      activity: null,
      plan_id: "p1",
      plan_session: 0,
      supersets,
      plan_changes: null,
      workout_sets: sets,
    });
    latest = workout;
    // Star ratings by exercise name, the way useExerciseRatings keeps them.
    const [ratings, setRatings] = useState<Record<string, ExerciseRating>>({});
    // Today's exercises, with this workout's changes, as Session has them.
    const today = applyPlanChanges(exercises, workout.plan_changes);
    const { prefillFor, progression } = useProgression(workout, history, today);
    const unilateral = (name: string) =>
      exercises.find((e) => nameKey(e.name) === nameKey(name))?.unilateral ??
      false;
    const update = (sets: (all: WorkoutSet[]) => WorkoutSet[]) =>
      setWorkout((w) => ({ ...w, workout_sets: sets(w.workout_sets) }));
    return (
      <ActiveWorkout
        workout={workout}
        planned={
          free
            ? {
                planTitle: "",
                free: true,
                session: {
                  day: "",
                  focus: "Workout",
                  duration_minutes: 0,
                  exercises: today,
                },
              }
            : {
                planTitle: "Test plan",
                session: {
                  day: "Day 1",
                  focus: "Everything",
                  duration_minutes: 30,
                  exercises: today,
                },
              }
        }
        suggestions={["Goblet squat"]}
        timerKey="set_timer_test"
        prefillFor={prefillFor}
        progression={progression}
        isUnilateral={unilateral}
        lookup={() => undefined}
        exerciseNotes={{ notes, injuries: [] }}
        ratings={{
          ratingOf: (name) => ratings[nameKey(name)],
          rate: async (name, rating, reason) => {
            onRate(name, rating, reason);
            setRatings((r) => ({
              ...r,
              [nameKey(name)]: {
                name_key: nameKey(name),
                rating,
                reason: reason.trim() || null,
                updated_at: new Date().toISOString(),
              },
            }));
            return true;
          },
        }}
        onPause={() => {}}
        onResume={() => {}}
        onElapsedChange={() => {}}
        onFinish={() => {}}
        onDiscard={() => {}}
        onSupersetsChange={(supersets) =>
          setWorkout((w) => ({ ...w, supersets }))
        }
        onPlanChange={(plan_changes, supersets) =>
          setWorkout((w) => ({
            ...w,
            plan_changes,
            ...(supersets && { supersets }),
          }))
        }
        onAddExercise={async (exercise, toPlan, after) => {
          onAddExercise(exercise, toPlan, after);
          setWorkout((w) => ({
            ...w,
            plan_changes: addToWorkoutAfter(
              w.plan_changes,
              exercises.length,
              exercise,
              after,
            ),
          }));
          return true;
        }}
        onAddSet={(set: SetInput) => {
          onAddSet(set);
          n += 1;
          update((all) => [
            ...all,
            {
              id: `s${n}`,
              workout_id: "w1",
              exercise_id: null,
              rest_seconds: null,
              ...set,
              created_at: new Date(Date.now() + n).toISOString(),
            } as WorkoutSet,
          ]);
        }}
        onUpdateSet={(set, changes) =>
          update((all) =>
            all.map((s) => (s.id === set.id ? { ...s, ...changes } : s)),
          )
        }
        onRemoveSets={(gone) => {
          onRemoveSets(gone);
          update((all) => all.filter((s) => !gone.some((g) => g.id === s.id)));
        }}
        onSplitSet={() => {}}
      />
    );
  }

  return {
    Harness,
    onAddSet,
    onRemoveSets,
    onAddNote,
    onAddExercise,
    onRate,
    sets: () => latest.workout_sets,
    workout: () => latest,
  };
}

// A set already done, to start a workout part way through.
export const doneSet = (
  name: string,
  more: Partial<WorkoutSet> = {},
): WorkoutSet => ({
  id: `done-${name}-${Math.random()}`,
  workout_id: "w1",
  exercise_name: name,
  exercise_id: null,
  reps: 8,
  weight: null,
  duration_seconds: 30,
  side: null,
  rest_seconds: null,
  created_at: new Date(Date.now() - 60_000).toISOString(),
  ...more,
});
