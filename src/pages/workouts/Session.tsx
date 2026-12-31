import { useCallback, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import ActiveWorkout, {
  type PlannedWorkout,
} from "../../components/workouts/ActiveWorkout";
import { forToday, planWeek, weekDone } from "../../functions/planWeek";
import useAutoStop from "../../hooks/useAutoStop";
import WeekInWorkout from "../../components/workouts/WeekInWorkout";
import WorkoutHistoryCard from "../../components/workouts/WorkoutHistoryCard";
import Chip from "../../components/Chip";
import SupersetGroup from "../../components/workouts/SupersetGroup";
import ErrorBanner from "../../components/ErrorBanner";
import ActivityForm from "../../components/workouts/ActivityForm";
import { activityChoices } from "../../functions/activities";
import useDraft from "../../hooks/useDraft";
import { useAuth } from "../../context/AuthContext";
import useWorkouts, {
  type SetInput,
  type Workout,
  type WorkoutSet,
} from "../../hooks/useWorkouts";
import useExercises, { type Exercise } from "../../hooks/useExercises";
import useExerciseNotes from "../../hooks/useExerciseNotes";
import useInjuries from "../../hooks/useInjuries";
import useWorkoutPlans, {
  type PlannedExercise,
  type WorkoutPlan,
} from "../../hooks/useWorkoutPlans";
import { equipmentFor } from "../../functions/equipment";
import { guessBodyParts } from "../../functions/bodyPartScores";
import { planSupersets, type Supersets } from "../../functions/supersets";
import {
  addToWorkoutAfter,
  applyPlanChanges,
  followPlanEdit,
  currentPlans,
  grewFrom,
  placeAfter,
  dayLabel,
  describeTarget,
  nextSessionIndex,
  supersetLetter,
  supersetRuns,
  setsDone,
  dislikedNames,
  lastSetOf,
  swappedReps,
} from "../../functions/planProgress";
import {
  recommendExercises,
  unfinishedLastTime,
} from "../../functions/recommend";
import Recommended from "../../components/workouts/Recommended";
import useExerciseRatings from "../../hooks/useExerciseRatings";
import { asPlanned } from "../../functions/planEditor";
import { nameKey } from "../../functions/exerciseName";
import { removeFromPlanDay, withoutExercise } from "../../functions/planEditor";
import { queueDelete } from "../../functions/undoDelete";
import useProgression from "../../hooks/useProgression";
import { lastTimeSummary } from "../../functions/progression";
import { exerciseSuggestions } from "../../functions/exerciseSuggestions";

// Only today's workout can be picked back up; an older one is history.
const startedToday = (w: Workout) =>
  new Date(w.started_at).toDateString() === new Date().toDateString();

// One planned exercise in the Up next card's list: its name and target.
function PlanDayExercise({ exercise: e }: { exercise: PlannedExercise }) {
  return (
    <div className="py-1">
      <p className="font-bold leading-snug">{e.name}</p>
      <p className="text-sm font-semibold text-base-content/60 dark:text-base-content/80 tabular-nums">
        {describeTarget(e)}
        {!supersetLetter(e) &&
          e.rest_seconds > 0 &&
          ` · rest ${e.rest_seconds}s`}
      </p>
    </div>
  );
}

export function UpNext({
  plan,
  plans = [],
  next,
  lookup,
  onPickPlan,
  onStart,
}: {
  plan: WorkoutPlan;
  // Every plan you follow, to pick which one's up next.
  plans?: WorkoutPlan[];
  next: number;
  lookup: (name: string) => Exercise | undefined;
  onPickPlan?: (id: string) => void;
  // Missing while a workout is going.
  onStart?: (session: number) => void;
}) {
  const sessions = plan.plan.sessions;
  const [chosen, setChosen] = useState<number | null>(null);
  // Tapping the day shows its exercises.
  const [open, setOpen] = useState(false);
  const index = chosen !== null && chosen < sessions.length ? chosen : next;
  const session = sessions[index];
  const equipment = useMemo(
    () => equipmentFor(session.exercises, lookup),
    [session, lookup],
  );
  return (
    <section className="rounded-2xl bg-base-content/5 dark:bg-base-content/9 px-4 py-5 sm:px-5 flex flex-col gap-1">
      {plans.length > 1 && onPickPlan && (
        <div className="flex flex-wrap gap-1.5 mb-2" aria-label="Your plans">
          {plans.map((p) => (
            <Chip
              key={p.id}
              selected={p.id === plan.id}
              onClick={() => onPickPlan(p.id)}
            >
              {p.plan.title}
            </Chip>
          ))}
        </div>
      )}
      <button
        type="button"
        className="-mx-2 -my-1 px-2 py-1 rounded-xl text-left flex flex-col gap-1 cursor-pointer"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls="up-next-exercises"
      >
        <span className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75">
          {index === next ? "Up next" : "From your plan"} · {plan.plan.title}
        </span>
        <span className="text-lg font-bold leading-snug">
          {dayLabel(index)}: {session.focus}
        </span>
        <span className="flex items-center gap-1.5 text-sm font-medium text-base-content/60 dark:text-base-content/80">
          {session.exercises.length}{" "}
          {session.exercises.length === 1 ? "exercise" : "exercises"} · about{" "}
          {session.duration_minutes} min
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className={`shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>
      {open && (
        <ol
          id="up-next-exercises"
          className="mt-2 flex flex-col gap-2 animate-expand-in"
          aria-label={`${dayLabel(index)} exercises`}
        >
          {supersetRuns(session.exercises).map(({ letter, indices }) => (
            <li key={indices[0]}>
              {letter ? (
                <SupersetGroup
                  size={indices.length}
                  progress={`${Math.max(
                    ...indices.map((j) => session.exercises[j].sets),
                  )} rounds`}
                  rest={Math.max(
                    0,
                    ...indices.map((j) => session.exercises[j].rest_seconds),
                  )}
                >
                  <div className="flex flex-col px-2.5 pb-1">
                    {indices.map((j) => (
                      <PlanDayExercise
                        key={j}
                        exercise={session.exercises[j]}
                      />
                    ))}
                  </div>
                </SupersetGroup>
              ) : (
                <PlanDayExercise exercise={session.exercises[indices[0]]} />
              )}
            </li>
          ))}
        </ol>
      )}
      <div className="mt-3 flex flex-col gap-1.5">
        <p className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75">
          Equipment
        </p>
        {equipment.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {equipment.map((need) => (
              <li key={need.item} className="text-sm leading-snug">
                <span className="font-bold">{need.item}</span>
                {need.optional && (
                  <span className="text-base-content/55 dark:text-base-content/75">
                    {" "}
                    (optional)
                  </span>
                )}
                <span className="text-base-content/55 dark:text-base-content/75">
                  {" "}
                  · {need.exercises.join(", ")}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm font-medium">Nothing needed</p>
        )}
      </div>
      {sessions.length > 1 && (
        <div className="flex flex-wrap gap-1.5 mt-2" aria-label="Plan days">
          {sessions.map((_, i) => (
            <Chip key={i} selected={i === index} onClick={() => setChosen(i)}>
              {dayLabel(i)}
            </Chip>
          ))}
        </div>
      )}
      {onStart && (
        <button
          type="button"
          className="btn btn-primary btn-lg rounded-full font-bold mt-3 active:scale-95 transition"
          onClick={() => onStart(index)}
        >
          Start {dayLabel(index)}
        </button>
      )}
    </section>
  );
}

export default function Session() {
  const { user } = useAuth();
  const userId = user?.id;
  const {
    active,
    history,
    loading,
    hasMore,
    error,
    dismissError,
    loadMore,
    start,
    pause,
    resume,
    setElapsed,
    setPastElapsed,
    setPastNotes,
    logActivity,
    updateActivity,
    finish,
    reopen,
    discard,
    setSupersets,
    setPlanChanges,
    removeWorkout,
    addSet,
    updateSet,
    removeSets,
    splitSet,
  } = useWorkouts(userId);
  const { exercises, byLowerName, ensureExercise } = useExercises(userId);
  const { plans, addExercise, saveSession } = useWorkoutPlans(userId);
  const notes = useExerciseNotes(userId);
  const { injuries } = useInjuries(userId);
  const exerciseNotes = { notes, injuries };
  const ratings = useExerciseRatings(userId);
  const { ratingOf, rate } = ratings;
  // The form for a workout like yoga: "new", or the id of the one changed.
  const [activityForm, setActivityForm] = useDraft<string | null>(
    "activity",
    "open",
    null,
  );
  const choices = useMemo(() => activityChoices(history), [history]);
  const editedActivity = history.find((w) => w.id === activityForm);
  // The plans you follow; Up next shows the one picked last.
  const current = useMemo(() => currentPlans(plans), [plans]);
  const [pickedPlan, setPickedPlan] = useDraft<string | null>(
    "up-next",
    "plan",
    null,
  );
  const latestPlan = current.find((p) => p.id === pickedPlan) ?? current[0];
  // Looking at the plan and past workouts while a workout is going.
  const [browsing, setBrowsing] = useState(false);
  // Set by the library's "Log this exercise" button.
  const initialExercise: string | undefined = useLocation().state?.exercise;

  const suggestions = useMemo(
    () =>
      exerciseSuggestions(active ? [active, ...history] : history, exercises),
    [active, history, exercises],
  );

  // Every set links to the library; a name that isn't there yet is added as
  // your own exercise.
  const linkExercise = useCallback(
    (set: SetInput) => {
      const link = ensureExercise(set.exercise_name, set.side !== null);
      return {
        set: { ...set, exercise_id: link?.id ?? null },
        saved: link?.saved,
      };
    },
    [ensureExercise],
  );
  const handleAddSet = useCallback(
    (input: SetInput) => {
      const { set, saved } = linkExercise(input);
      addSet(set, saved);
    },
    [addSet, linkExercise],
  );
  const handleUpdateSet = useCallback(
    (prev: WorkoutSet, changes: SetInput) => {
      const { set, saved } = linkExercise(changes);
      updateSet(prev, set, saved);
    },
    [updateSet, linkExercise],
  );

  // The plan session the running workout follows, if it still exists, with
  // the exercises swapped or ended in this workout. Plans that don't say whether an exercise is one side at a time take it
  // from the library.
  const planned = useMemo((): PlannedWorkout | undefined => {
    const plan = active?.plan_id
      ? plans.find((p) => p.id === active.plan_id)
      : undefined;
    const session = plan?.plan.sessions[active?.plan_session ?? -1];
    // An exercise swapped in goes by its own reps and sides, not the one
    // it replaced (past workouts only: today's sets of it followed the swap).
    const own = (name: string, replaced: PlannedExercise) => {
      const found = byLowerName.get(nameKey(name));
      const last = lastSetOf(name, history);
      return {
        reps: swappedReps(name, replaced.reps, found?.dosage, last),
        unilateral: found?.unilateral ?? (last ? last.side != null : false),
      };
    };
    const withChanges = (exercises: PlannedExercise[]) =>
      applyPlanChanges(exercises, active?.plan_changes ?? null, own).map(
        (e) => ({
          ...e,
          unilateral:
            e.unilateral ??
            byLowerName.get(nameKey(e.name))?.unilateral ??
            false,
        }),
      );
    if (plan && session)
      return {
        planTitle: plan.plan.title,
        session: {
          ...session,
          day: dayLabel(active!.plan_session!),
          exercises: withChanges(session.exercises),
        },
      };
    // An empty workout with exercises added to it follows them like a plan.
    if (active && !active.plan_id && active.plan_changes?.added?.length)
      return {
        planTitle: "",
        free: true,
        session: {
          day: "",
          focus: "Workout",
          duration_minutes: 0,
          exercises: withChanges([]),
        },
      };
    return undefined;
  }, [active, plans, byLowerName, history]);

  // A blank workout from a plan's week view offers the plan's exercises
  // with sets left this week that aren't in today's list yet.
  const fromPlan = useMemo(() => {
    const plan = plans.find((p) => p.id === active?.plan_changes?.week_plan);
    if (!active || !plan) return undefined;
    const today = new Set(
      (active.plan_changes?.added ?? []).map((e) => nameKey(e.name)),
    );
    return planWeek(plan, [active, ...history])
      .filter((w) => !weekDone(w) && !today.has(nameKey(w.exercise.name)))
      .map(forToday);
  }, [active, plans, history]);

  // Left running while the app was closed a while: it ends when you left,
  // and the set going (if any) stops without saving. Continue workout picks
  // it back up.
  useAutoStop(active, (at) => {
    finish(active?.notes ?? "", at);
    try {
      localStorage.removeItem(`set_timer_${userId}`);
    } catch {
      // The set's clock just shows where it was.
    }
  });

  // The plan's week in the running workout: the plan it follows (or picked
  // from in the week view), else the one Up next shows.
  const weekPlan = active
    ? (plans.find(
        (p) =>
          p.id === active.plan_changes?.week_plan || p.id === active.plan_id,
      ) ?? latestPlan)
    : undefined;
  const week = useMemo(
    () => (weekPlan && active ? planWeek(weekPlan, [active, ...history]) : []),
    [weekPlan, active, history],
  );

  // An exercise added during the workout: to this workout only, or to its
  // plan day too, so later workouts of that day have it. Today it goes
  // right after the exercise at index `after`, or else at the end.
  const handleAddExercise = async (
    exercise: PlannedExercise,
    toPlan: boolean,
    after?: number,
  ) => {
    if (!active) return false;
    const found = byLowerName.get(exercise.name.toLowerCase());
    if (!found) ensureExercise(exercise.name, false);
    const named = { ...exercise, name: found?.name ?? exercise.name };
    const plan = plans.find((p) => p.id === active.plan_id);
    const session = active.plan_session;
    const planLength =
      plan && session != null
        ? (plan.plan.sessions[session]?.exercises.length ?? 0)
        : 0;
    const addedBefore = active.plan_changes?.added?.length ?? 0;
    if (toPlan && plan && session != null) {
      const grew = grewFrom(planLength);
      const changes =
        followPlanEdit(active, plan, session, grew) ?? active.plan_changes;
      // It joins the plan day at its end, right before the ones added today.
      if (after !== undefined)
        setPlanChanges(
          placeAfter(
            changes,
            planLength + 1 + addedBefore,
            planLength,
            grew(after),
          ),
        );
      else if (changes) setPlanChanges(changes);
      return addExercise(plan, session, named);
    }
    setPlanChanges(
      addToWorkoutAfter(active.plan_changes, planLength, named, after),
    );
    return true;
  };

  // The running workout's plan and day, when it follows one.
  const activePlan = active?.plan_id
    ? plans.find((p) => p.id === active.plan_id)
    : undefined;
  const activeDay =
    active?.plan_session != null
      ? activePlan?.plan.sessions[active.plan_session]
      : undefined;

  // Takes a plan exercise out of its plan day for good, so later workouts of
  // that day don't have it. With sets done today, today keeps it (ended).
  const handleRemoveFromPlan = (index: number, keepToday: boolean) => {
    if (!active || !activePlan || !activeDay) return;
    const session = active.plan_session!;
    const before = activeDay.exercises;
    const removed = before[index];
    if (!removed) return;
    const after = withoutExercise(before, index);
    const changesBefore = active.plan_changes;
    setPlanChanges(
      removeFromPlanDay(
        changesBefore,
        before.length,
        index,
        removed,
        keepToday,
      ),
    );
    saveSession(
      activePlan,
      session,
      after,
      `Couldn't take ${removed.name} out of the plan.`,
    );
    queueDelete({
      message: `${removed.name} taken out of ${dayLabel(session)}`,
      rows: [],
      // Already saved; undo puts it back, when nothing changed since.
      commit: () => Promise.resolve({ error: null }),
      undo: () => {
        saveSession(
          {
            ...activePlan,
            plan: {
              ...activePlan.plan,
              sessions: activePlan.plan.sessions.map((s, i) =>
                i === session ? { ...s, exercises: after } : s,
              ),
            },
          },
          session,
          before,
          `Couldn't put ${removed.name} back.`,
        );
        setPlanChanges(changesBefore ?? {});
      },
      onError: () => {},
    });
  };

  // Marks a plan exercise as not liked, for the next plan to replace.
  const handleDislike = (index: number, disliked: boolean) => {
    if (!active || !activePlan || !activeDay) return;
    saveSession(
      activePlan,
      active.plan_session!,
      activeDay.exercises.map((e, j) => (j === index ? { ...e, disliked } : e)),
      "Couldn't save that.",
    );
  };

  const isUnilateral = useCallback(
    (name: string) => {
      const k = nameKey(name);
      const target = planned?.session.exercises.find(
        (e) => nameKey(e.name) === k,
      );
      return target?.unilateral ?? byLowerName.get(k)?.unilateral ?? false;
    },
    [planned, byLowerName],
  );

  const lookup = useCallback(
    (name: string) => byLowerName.get(nameKey(name)),
    [byLowerName],
  );

  // The plan day after today's workout: the one after the day being done,
  // or else the one Up next.
  const tomorrow = useMemo(() => {
    const plan = activePlan ?? latestPlan;
    const count = plan?.plan.sessions.length ?? 0;
    if (!plan || count === 0) return [];
    const next =
      activePlan && active?.plan_session != null
        ? (active.plan_session + 1) % count
        : nextSessionIndex(plan, plans, history);
    return plan.plan.sessions[next]?.exercises.map((e) => e.name) ?? [];
  }, [activePlan, latestPlan, active?.plan_session, plans, history]);

  // Exercises to add at the end of today's workout (see recommendExercises):
  // not the muscles today works, nor the ones the next plan day needs.
  // What the last plan workout left undone, offered first.
  const unfinished = useMemo(
    () => unfinishedLastTime(history, plans),
    [history, plans],
  );
  const recommend = useCallback(
    (count: number) =>
      recommendExercises({
        library: [...byLowerName.values()],
        history: active ? [active, ...history] : history,
        lookup,
        ratingOf,
        disliked: dislikedNames(plans),
        spare: [
          ...tomorrow,
          ...(planned?.session.exercises.map((e) => e.name) ?? []),
        ],
        skip: [
          ...(planned?.session.exercises.map((e) => e.name) ?? []),
          ...(active?.workout_sets.map((s) => s.exercise_name) ?? []),
        ],
        unfinished,
        count,
      }),
    [
      byLowerName,
      active,
      history,
      lookup,
      ratingOf,
      plans,
      tomorrow,
      planned,
      unfinished,
    ],
  );
  // Adds the picked ones at the end of today's workout, in the order picked.
  const addRecommended = (
    picked: { exercise: Exercise; planned?: PlannedExercise }[],
  ) => {
    if (!active) return;
    const planLength = activeDay?.exercises.length ?? 0;
    let changes = active.plan_changes;
    for (const r of picked) {
      const found = byLowerName.get(nameKey(r.exercise.name));
      if (!found) ensureExercise(r.exercise.name, false);
      changes = addToWorkoutAfter(
        changes,
        planLength,
        r.planned ?? asPlanned(r.exercise),
      );
    }
    if (changes) setPlanChanges(changes);
  };

  // The numbers a new set starts with (see setPrefill), and a nudge up from
  // last time before an exercise's first set (see useProgression).
  const { prefillFor, progression } = useProgression(
    active,
    history,
    planned?.session.exercises,
  );

  // What you did the last time you did an exercise, for its card.
  const lastTime = useCallback(
    (name: string) => lastTimeSummary(name, history, active?.id),
    [history, active?.id],
  );

  // A past workout's supersets: its own, or else its plan session's.
  // "Day 2 · Upper body" for a workout that followed a plan day.
  const planDayOf = useCallback(
    (w: Workout) => {
      if (!w.plan_id || w.plan_session == null) return undefined;
      const session = plans.find((p) => p.id === w.plan_id)?.plan.sessions[
        w.plan_session
      ];
      const plan = plans.find((p) => p.id === w.plan_id);
      const day = dayLabel(w.plan_session);
      const label = session ? `${day} · ${session.focus}` : day;
      // With more than one plan, which one too.
      return current.length > 1 && plan
        ? `${plan.plan.title} · ${label}`
        : label;
    },
    [plans, current.length],
  );

  // Whether a plan workout did every exercise of its day (or ended it early),
  // so there's nothing left to continue.
  const planFinished = useCallback(
    (w: Workout) => {
      const session = plans.find((p) => p.id === w.plan_id)?.plan.sessions[
        w.plan_session ?? -1
      ];
      return (
        !!session &&
        applyPlanChanges(session.exercises, w.plan_changes).every(
          (e) =>
            e.ended ||
            setsDone(
              {
                ...e,
                unilateral:
                  e.unilateral ??
                  byLowerName.get(nameKey(e.name))?.unilateral ??
                  false,
              },
              w.workout_sets,
            ) >= e.sets,
        )
      );
    },
    [plans, byLowerName],
  );

  const supersetsOf = useCallback(
    (w: Workout): Supersets => {
      if (w.supersets) return w.supersets;
      const plan = w.plan_id
        ? plans.find((p) => p.id === w.plan_id)
        : undefined;
      const session = plan?.plan.sessions[w.plan_session ?? -1];
      return session
        ? planSupersets(applyPlanChanges(session.exercises, w.plan_changes))
        : [];
    },
    [plans],
  );

  // The body parts an exercise works, from the library or a guess from its
  // name. Past workout cards sum them up by muscle group.
  const bodyPartsOf = useCallback(
    (name: string) => {
      const exercise = lookup(name);
      if (exercise?.category === "cardio") return ["cardio"];
      const regions = exercise?.body_regions ?? [];
      return regions.length > 0 ? regions : guessBodyParts(name);
    },
    [lookup],
  );

  return (
    <>
      {error && <ErrorBanner message={error} onDismiss={dismissError} />}
      {notes.error && (
        <ErrorBanner message={notes.error} onDismiss={notes.dismissError} />
      )}
      {ratings.error && (
        <ErrorBanner message={ratings.error} onDismiss={ratings.dismissError} />
      )}

      {active && (
        // Kept going (hidden) while you look at the plan and past workouts.
        <div className={browsing ? "hidden" : "contents"}>
          <button
            type="button"
            className="btn btn-ghost btn-sm rounded-full font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)] self-start -mt-1 mb-1"
            onClick={() => {
              setBrowsing(true);
              window.scrollTo(0, 0);
            }}
          >
            ← Plan and past workouts
          </button>
          <ActiveWorkout
            key={active.id}
            workout={active}
            suggestions={suggestions}
            planned={planned}
            timerKey={`set_timer_${userId}`}
            prefillFor={prefillFor}
            progression={progression}
            lastTime={lastTime}
            isUnilateral={isUnilateral}
            lookup={lookup}
            exerciseNotes={exerciseNotes}
            initialExercise={initialExercise}
            onPause={pause}
            onResume={resume}
            onElapsedChange={setElapsed}
            onFinish={(workoutNotes) => {
              finish(workoutNotes);
              // Back to the top of the page, where the finished workout
              // and what's next now are.
              requestAnimationFrame(() =>
                scrollTo({
                  top: 0,
                  behavior: matchMedia("(prefers-reduced-motion: reduce)")
                    .matches
                    ? "auto"
                    : "smooth",
                }),
              );
            }}
            onDiscard={discard}
            onSupersetsChange={setSupersets}
            onPlanChange={setPlanChanges}
            onAddExercise={handleAddExercise}
            fromPlan={fromPlan}
            onRemoveFromPlan={activeDay ? handleRemoveFromPlan : undefined}
            onDislike={activeDay ? handleDislike : undefined}
            ratings={{ ratingOf, rate }}
            onAddSet={handleAddSet}
            onUpdateSet={handleUpdateSet}
            onRemoveSets={removeSets}
            onSplitSet={splitSet}
            recommended={
              <Recommended recommend={recommend} onAdd={addRecommended} />
            }
            week={
              weekPlan && (
                <WeekInWorkout
                  title={weekPlan.plan.title}
                  week={week}
                  today={[
                    ...(planned?.session.exercises.map((e) => e.name) ?? []),
                    ...active.workout_sets.map((s) => s.exercise_name),
                  ]}
                  onAdd={(w) => handleAddExercise(forToday(w), false)}
                />
              )
            }
          />
        </div>
      )}
      {(!active || browsing) && (
        <div className="flex flex-col pb-6">
          {active && (
            <button
              type="button"
              className="sticky top-2 z-30 mb-3 rounded-2xl bg-primary text-primary-content px-4 py-3 text-sm font-bold text-left cursor-pointer shadow-lg"
              onClick={() => {
                setBrowsing(false);
                window.scrollTo(0, 0);
              }}
            >
              Your workout is still going. Back to it →
            </button>
          )}
          {latestPlan ? (
            <div className="flex flex-col gap-2">
              <UpNext
                plan={latestPlan}
                plans={current}
                next={nextSessionIndex(latestPlan, plans, history)}
                lookup={lookup}
                onPickPlan={setPickedPlan}
                onStart={
                  active
                    ? undefined
                    : (session) =>
                        start({ plan_id: latestPlan.id, plan_session: session })
                }
              />
              {!active && (
                <button
                  type="button"
                  className="btn btn-ghost rounded-full font-bold self-center"
                  onClick={() => start()}
                >
                  Start an empty workout
                </button>
              )}
            </div>
          ) : active ? null : (
            <section className="rounded-2xl bg-base-content/5 dark:bg-base-content/9 px-4 py-8 flex flex-col items-center text-center gap-1">
              <p className="text-lg font-bold">Ready to train?</p>
              <p className="text-sm font-medium text-base-content/55 dark:text-base-content/75 mb-4">
                The stopwatch starts as soon as you tap.
              </p>
              <button
                type="button"
                className="btn btn-primary btn-lg rounded-full font-bold px-8 active:scale-95 transition"
                onClick={() => start()}
              >
                Start workout
              </button>
              <Link
                to="/workouts/plan"
                className="mt-2 text-sm font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)] hover:underline"
              >
                Or have AI plan your week
              </Link>
            </section>
          )}

          {activityForm === "new" ? (
            <div className="mt-3">
              <ActivityForm
                choices={choices}
                onCancel={() => setActivityForm(null)}
                onSave={async (input) => {
                  setActivityForm(null);
                  return logActivity(input);
                }}
              />
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-ghost rounded-full font-bold self-center mt-1"
              onClick={() => setActivityForm("new")}
            >
              Log yoga or another workout
            </button>
          )}

          {history.length > 0 && (
            <h2 className="mt-8 mb-3 ml-1 text-sm font-bold tracking-wide text-base-content/60 dark:text-base-content/80">
              Past workouts
            </h2>
          )}
          <div className="flex flex-col gap-2">
            {history.map((w, i) =>
              w.id === activityForm && editedActivity ? (
                <ActivityForm
                  key={w.id}
                  workout={w}
                  choices={choices}
                  onCancel={() => setActivityForm(null)}
                  onSave={async (input) => {
                    setActivityForm(null);
                    return updateActivity(w.id, input);
                  }}
                />
              ) : (
                <WorkoutHistoryCard
                  key={w.id}
                  workout={w}
                  supersets={supersetsOf(w)}
                  planDay={planDayOf(w)}
                  bodyPartsOf={bodyPartsOf}
                  suggestions={suggestions}
                  isUnilateral={isUnilateral}
                  onUpdateSet={handleUpdateSet}
                  onSplitSet={splitSet}
                  onRemoveSets={removeSets}
                  onEdit={() => setActivityForm(w.id)}
                  onContinue={
                    i === 0 &&
                    !active &&
                    !w.activity &&
                    startedToday(w) &&
                    !planFinished(w)
                      ? () => reopen(w.id)
                      : undefined
                  }
                  onElapsedChange={(seconds) => setPastElapsed(w.id, seconds)}
                  onNotesChange={(notes) => setPastNotes(w.id, notes)}
                  onDelete={() => removeWorkout(w.id)}
                />
              ),
            )}
          </div>

          {loading ? (
            <div className="flex justify-center py-4 text-base-content/40 dark:text-base-content/70">
              <span className="loading loading-spinner loading-md"></span>
            </div>
          ) : (
            hasMore && (
              <button
                type="button"
                className="btn btn-ghost rounded-full font-bold mt-3 self-center"
                onClick={loadMore}
              >
                Show older workouts
              </button>
            )
          )}
        </div>
      )}
    </>
  );
}
