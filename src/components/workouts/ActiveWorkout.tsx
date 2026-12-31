import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  PlanChanges,
  SetInput,
  Workout,
  WorkoutSet,
} from "../../hooks/useWorkouts";
import { elapsedSeconds } from "../../hooks/useWorkouts";
import type {
  PlannedExercise,
  PlannedSession,
} from "../../hooks/useWorkoutPlans";
import type { Exercise } from "../../hooks/useExercises";
import type { ExerciseNotesProps } from "./ExerciseNote";
import useClock from "../../hooks/useClock";
import useWakeLock from "../../hooks/useWakeLock";
import { formatClock } from "../../functions/formatDuration";
import {
  currentExerciseIndex,
  describeTarget,
  endExercise,
  removeFromWorkout,
  FIRST_SIDE,
  moveInRuns,
  moveItem,
  nextSide,
  SECOND_SIDE,
  setsDone,
  setSides,
  swapExercise,
  type SessionExercise,
  setSetCount,
  editExercise,
  MAX_ROUNDS,
  addToWorkout,
} from "../../functions/planProgress";
import { WEIGHT_UNIT } from "../../functions/workoutSets";
import { queueDelete } from "../../functions/undoDelete";
import {
  countSets,
  joinSupersets,
  nextInSuperset,
  planSupersets,
  renameInSupersets,
  splitSuperset,
  supersetOf,
  type Supersets,
} from "../../functions/supersets";
import SetList from "./SetList";
import Chip from "../Chip";
import SetForm from "./SetForm";
import { bothSides } from "../../functions/setTimerState";
import SetTimer, {
  type ProgressionChoice,
  type SlotContent,
  type TimerControl,
  type TimerPhase,
} from "./SetTimer";
import ExerciseHowTo from "./ExerciseHowTo";
import { LastTime } from "./ExerciseHeader";
import SupersetGroup from "./SupersetGroup";
import { DragSortList, Grip } from "../DragSort";
import type { DragSort } from "../../hooks/useDragSort";
import AddPlanExercise from "./AddPlanExercise";
import StepActions, { type Step } from "./StepActions";
import type { ExerciseRating } from "../../hooks/useExerciseRatings";
import SupersetLink from "./SupersetLink";
import FloatingBar from "./FloatingBar";
import WorkoutClockDialog from "./WorkoutClockDialog";
import scrollToTop, { isGliding } from "../../functions/scrollToTop";
import { sameName } from "../../functions/exerciseName";
import { cardClass } from "../styles";
import useDraft, { clearDraft } from "../../hooks/useDraft";

// Tinted to stand out: the rest you're in, and the exercise you're on.
const restCardClass =
  "rounded-2xl bg-primary/10 dark:bg-primary/15 px-4 py-4 sm:px-5";

// Rest between sets when the plan doesn't say.
const DEFAULT_REST = 90;

export interface PlannedWorkout {
  planTitle: string;
  // An empty workout following the exercises added to it, with no plan.
  free?: boolean;
  // The plan's session with this workout's swaps and early ends applied.
  session: Omit<PlannedSession, "exercises"> & { exercises: SessionExercise[] };
}

interface ActiveWorkoutProps {
  workout: Workout;
  planned?: PlannedWorkout;
  suggestions: string[];
  timerKey: string;
  prefillFor: (exercise: string) => Partial<SetInput>;
  // A nudge up from last time for an exercise's first set, if there is one.
  progression?: (exercise: string) => ProgressionChoice | undefined;
  // What you did the last time you did an exercise, in one line.
  lastTime?: (exercise: string) => string | null;
  // Whether an exercise is done one side at a time.
  isUnilateral: (exercise: string) => boolean;
  // The library entry for an exercise, for its description.
  lookup: (exercise: string) => Exercise | undefined;
  // Your own notes on exercises.
  exerciseNotes: ExerciseNotesProps;
  onPause: () => void;
  onResume: () => void;
  // Sets the workout clock to this many seconds.
  onElapsedChange: (seconds: number) => void;
  onFinish: (notes: string) => void;
  onDiscard: () => void;
  onSupersetsChange: (supersets: Supersets) => void;
  // A swap passes the supersets with the exercise renamed, when the workout
  // has its own.
  onPlanChange: (changes: PlanChanges, supersets?: Supersets) => void;
  // Adds an exercise to this workout, or to its plan day too. Today it goes
  // right after the exercise at index `after`, or else at the end.
  onAddExercise: (
    exercise: PlannedExercise,
    toPlan: boolean,
    after?: number,
  ) => Promise<boolean>;
  // A plan's exercises with sets left this week, for a blank workout started
  // from the plan's week view; tapping one adds it.
  fromPlan?: PlannedExercise[];
  // Takes a plan exercise (by its plan index) out of its plan day for good;
  // with sets done today, today keeps it.
  onRemoveFromPlan?: (index: number, keepToday: boolean) => void;
  // Marks a plan exercise as not liked, for the next plan to replace.
  onDislike?: (index: number, disliked: boolean) => void;
  // Your star ratings of exercises, rated right from an exercise's Options.
  ratings?: {
    ratingOf: (exercise: string) => ExerciseRating | undefined;
    rate: (exercise: string, stars: number, reason: string) => Promise<boolean>;
  };
  initialExercise?: string;
  onAddSet: (set: SetInput) => void;
  onUpdateSet: (set: WorkoutSet, changes: SetInput) => void;
  onRemoveSets: (sets: WorkoutSet[]) => void;
  onSplitSet: (set: WorkoutSet) => void;
  // Exercises to add at the end, shown under the workout.
  recommended?: ReactNode;
  // The plan's exercises for the week, with what's left of each.
  week?: ReactNode;
}

// Between two planned exercises: whether they're a superset, and a tap to
// pair them up or split them.
export default function ActiveWorkout({
  workout,
  planned,
  suggestions,
  timerKey,
  prefillFor,
  progression,
  lastTime,
  isUnilateral,
  lookup,
  exerciseNotes,
  initialExercise,
  onPause,
  onResume,
  onElapsedChange,
  onFinish,
  onDiscard,
  onSupersetsChange,
  onPlanChange,
  onAddExercise,
  fromPlan,
  onRemoveFromPlan,
  onDislike,
  ratings,
  onAddSet,
  onUpdateSet,
  onRemoveSets,
  onSplitSet,
  recommended,
  week,
}: ActiveWorkoutProps) {
  const paused = workout.paused_at !== null;
  // One clock drives the workout time and the set and rest timers.
  const clockOrigin = Date.parse(workout.started_at);
  const now = useClock(clockOrigin);
  // Keep the screen on for the whole workout, except while it's paused.
  useWakeLock(!paused);
  const sets = workout.workout_sets;
  // Timed in the plan: no reps to fill in.
  const isHold = (name: string) => prefillFor(name).duration_seconds != null;
  // When the last set was saved: the time since then is rest.
  const lastSetEnd = sets.length
    ? Math.max(...sets.map((s) => Date.parse(s.created_at)))
    : undefined;
  // An exercise finished early counts as done with the sets it has.
  const exercises: Step[] = (planned?.session.exercises ?? []).map((e) => ({
    ...e,
    planned_sets: e.sets,
    sets: e.ended ? Math.min(e.sets, setsDone(e, sets)) : e.sets,
  }));
  const indexOf = (name: string) =>
    exercises.findIndex((e) => sameName(e.name, name));
  // A superset's rounds go in the order its exercises are on the page.
  const at = (name: string) => {
    const i = indexOf(name);
    return i === -1 ? Infinity : i;
  };
  const supersets = (workout.supersets ?? planSupersets(exercises)).map((g) =>
    [...g].sort((a, b) => at(a) - at(b)),
  );
  const done = (name: string, all = sets) =>
    countSets(name, isUnilateral(name), all);
  // Planned exercises have a number of sets; anything else goes on and on.
  const targetOf = (name: string) => exercises[indexOf(name)]?.sets ?? Infinity;

  // The exercise picked in the checklist; otherwise the next one in the
  // superset just done, or the first unfinished one.
  const [picked, setPicked] = useState<number | null>(null);
  const auto = (() => {
    const last = sets.at(-1);
    const group = last && supersetOf(last.exercise_name, supersets);
    if (last && group) {
      // A first side is followed by the second before moving on.
      const i =
        last.side === FIRST_SIDE &&
        isUnilateral(last.exercise_name) &&
        nextSide(last.exercise_name, sets) === SECOND_SIDE
          ? indexOf(last.exercise_name)
          : indexOf(
              nextInSuperset(last.exercise_name, group, done, targetOf).next ??
                "",
            );
      if (i !== -1 && setsDone(exercises[i], sets) < exercises[i].sets)
        return i;
    }
    return currentExerciseIndex(exercises, sets);
  })();
  const selectedIndex = picked ?? auto;
  const selected =
    selectedIndex !== null ? exercises[selectedIndex] : undefined;

  // One-side-at-a-time exercises alternate, starting with the left.
  const sideFor = (name: string) =>
    name.trim() && isUnilateral(name) ? nextSide(name, sets) : null;

  const restFor = (name: string) => {
    const e = exercises[indexOf(name)];
    return e ? e.rest_seconds : DEFAULT_REST;
  };

  // In a superset the next exercise follows with no rest, and the rest comes
  // after the round (the longest any of its exercises asks for).
  const afterSet = (set: SetInput, earlier: SetInput[] = []) => {
    const all = [...sets, ...earlier, set] as WorkoutSet[];
    // The plan's last set: nothing left to rest for.
    if (
      exercises.length > 0 &&
      currentExerciseIndex(exercises, sets) !== null &&
      currentExerciseIndex(exercises, all) === null
    )
      return { rest: 0, planDone: true };
    const group = supersetOf(set.exercise_name, supersets);
    if (!group) return { rest: restFor(set.exercise_name) };
    const { next, rest } = nextInSuperset(
      set.exercise_name,
      group,
      (n) => done(n, all),
      targetOf,
    );
    return {
      rest: rest ? Math.max(...group.map(restFor)) : 0,
      next: next ?? undefined,
    };
  };

  // The exercise picked before the last set, to go back to with it.
  // This workout's changes as they are now, for an undo a while later.
  const latestChanges = useRef(workout.plan_changes);
  latestChanges.current = workout.plan_changes;
  const pickedBefore = useRef<number | null>(null);
  // Without a plan, every exercise done joins the list, like a plan's, so
  // the superset button between two cards can link it to its neighbour. One
  // already on the list gets a set more once it's past its count.
  const joinList = (saved: SetInput[]) => {
    const set = saved.at(-1);
    if (!set || (planned && !planned.free)) return;
    const name = set.exercise_name.trim();
    if (!name) return;
    const count = done(name, [...sets, ...saved] as WorkoutSet[]);
    const i = indexOf(name);
    if (i === -1)
      onPlanChange(
        addToWorkout(workout.plan_changes, {
          name,
          sets: Math.max(count, 1),
          reps:
            set.reps != null
              ? String(set.reps)
              : set.duration_seconds
                ? `${set.duration_seconds}s`
                : "10",
          rest_seconds: DEFAULT_REST,
          notes: "",
          ...(set.weight != null && { weight: set.weight }),
        }),
      );
    else if (count > exercises[i].planned_sets && count <= MAX_ROUNDS) {
      const group = groupOf(i);
      onPlanChange(
        setSetCount(
          workout.plan_changes,
          (group ? members(group) : [exercises[i]]).map((m) => m.index),
          count,
        ),
      );
    }
  };
  // How many sets the last save added: two for both sides on one clock.
  const [savedCount, setSavedCount] = useState(1);
  const handleSave = (saved: SetInput[]) => {
    const set = saved.at(-1);
    if (!set) return;
    pickedBefore.current = picked;
    setSavedCount(saved.length);
    for (const s of saved) onAddSet(s);
    joinList(saved);
    // Once the picked exercise has all its sets, or it's in a superset, go
    // back to following the plan, which moves through the superset.
    if (supersetOf(set.exercise_name, supersets)) setPicked(null);
    else if (
      selected &&
      set.exercise_name.toLowerCase() === selected.name.toLowerCase() &&
      setsDone(selected, [...sets, ...saved] as WorkoutSet[]) >= selected.sets
    )
      setPicked(null);
  };
  const [timerPhase, setTimerPhase] = useState<TimerPhase>("ready");
  // After every planned set, the empty exercise card waits until asked for.
  const [extraOpen, setExtraOpen] = useState(false);
  // Read by the scrolling below, which can run before the phase's state does.
  const phaseNow = useRef<TimerPhase>("ready");
  const onPhaseChange = useCallback((phase: TimerPhase) => {
    phaseNow.current = phase;
    setTimerPhase(phase);
  }, []);
  const setBusy = timerPhase === "running" || timerPhase === "logging";
  // The timer, to stop the set going or carry it on as another exercise.
  const timerControl = useRef<TimerControl>(null);
  // A rest shows in the next exercise's card, on its start button.
  const [slot, setSlot] = useState<SlotContent>("none");
  const [fixingLast, setFixingLast] = useState(false);
  const resting = slot !== "none" && !!selected;
  // The set just stopped, fixable in place until the next one starts.
  const fixingSets = fixingLast ? sets.slice(-savedCount) : [];
  const fixing = fixingSets.at(-1);
  // Its exercise stays the current card until you go on, even when that
  // was its last set and the plan has moved on.
  const held =
    timerPhase === "done" && fixing ? indexOf(fixing.exercise_name) : -1;
  const shownIndex = held !== -1 ? held : selectedIndex;
  const shown = shownIndex !== null ? exercises[shownIndex] : undefined;
  // A workout without a plan keeps it open: there's nothing to finish
  // first, so the next exercise is always one name away.
  const showEmpty =
    exercises.length === 0 ||
    extraOpen ||
    timerPhase !== "ready" ||
    !!planned?.free;
  // Which set it is: the one just done while it's being fixed, else the next.
  const setLabel =
    shown &&
    `${supersetOf(shown.name, supersets) ? "Round" : "Set"} ${Math.min(
      setsDone(
        shown,
        held !== -1 ? sets.filter((s) => !fixingSets.includes(s)) : sets,
      ) + 1,
      shown.planned_sets,
    )} of ${shown.planned_sets}`;
  const target =
    shown &&
    `${setLabel} · ${shown.reps}${shown.weight != null ? ` at ${shown.weight} ${WEIGHT_UNIT}` : ""}`;

  // Keep the current exercise at the top: when the workout opens, when the
  // plan moves on to another exercise and whenever a set starts.
  const currentCard = useRef<HTMLElement>(null);
  // Under the set just finished, for the button on to the rest or next set.
  const [doneSlot, setDoneSlot] = useState<HTMLElement | null>(null);
  const toCurrent = () => currentCard.current;
  // When the plan moves on, a rest starts or a set starts; one scroll for
  // all of them, once the page settles.
  // A set just finished stays where it is (the how-to folds to make room
  // for it) until you go on.
  const seen = useRef<{
    index: number | null;
    rest: boolean;
    busy: boolean;
  }>(null);
  useEffect(() => {
    const before = seen.current;
    seen.current = {
      index: selectedIndex,
      rest: resting,
      busy: setBusy,
    };
    if (phaseNow.current === "done") return;
    if (
      !before ||
      before.index !== selectedIndex ||
      (resting && !before.rest) ||
      (setBusy && !before.busy)
    )
      scrollToTop(toCurrent);
  });
  // While a rest starts and ends, the cards above can change (the set just
  // finished leaves); hold the exercise where it was on screen so the page
  // glides from there rather than jumping. The clocks re-render every
  // second, so only a real move counts (phones scroll in fractions of a
  // pixel), and never during a glide, which the nudge would stop.
  const cardTop = useRef<{ el: HTMLElement; top: number } | null>(null);
  const wasResting = useRef(resting);
  useLayoutEffect(() => {
    const el = currentCard.current;
    const before = cardTop.current;
    if ((wasResting.current || resting) && el && before?.el === el) {
      const shift = el.getBoundingClientRect().top + scrollY - before.top;
      if (Math.abs(shift) >= 1 && !isGliding())
        scrollBy({ top: shift, behavior: "instant" });
    }
    wasResting.current = resting;
    cardTop.current = el
      ? { el, top: el.getBoundingClientRect().top + scrollY }
      : null;
  });

  // Moving exercises around, just for today.
  const [ordering, setOrdering] = useState(false);
  // An exercise held to move it: every card is just its name meanwhile.
  const [lifted, setLifted] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  // The add-exercise form, and whether it adds to the plan day too.
  // Kept through a refresh until added, cancelled or finished.
  const draft = `workout:${workout.id}`;
  const [adding, setAdding] = useDraft(draft, "adding", false);
  const addFormRef = useRef<HTMLDivElement>(null);
  const [addToPlan, setAddToPlan] = useDraft(draft, "addToPlan", false);
  // The exercise (its index) the form adds after, opened from its Options;
  // null adds at the end.
  const [addAfter, setAddAfter] = useDraft<number | null>(
    draft,
    "addAfter",
    null,
  );
  const [notes, setNotes] = useDraft(draft, "notes", "");
  const elapsed = formatClock(elapsedSeconds(workout, now));

  // Show the running time in the browser tab too.
  useEffect(() => {
    const previous = document.title;
    document.title = `${elapsed} · Workout`;
    return () => {
      document.title = previous;
    };
  }, [elapsed]);

  const started = new Date(workout.started_at).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });

  // An exercise whose Options drawer opens once its card is the current
  // one: tapped in the card off the list, it joins the list first.
  const [optionsFor, setOptionsFor] = useState<string | null>(null);
  const openOptions = (name: string) => {
    setOptionsFor(name);
    void another(name).then((ok) => {
      if (!ok) setOptionsFor(null);
    });
  };
  // The card off the list names an exercise, so it can make way for a new
  // one.
  const [timerNamed, setTimerNamed] = useState(false);

  // In a plan the rest shows in the exercise's card, under its title and
  // sets; otherwise it heads the timer.
  const timer = (
    inPlan = false,
    aboveClock?: ReactNode,
    headerTitle?: ReactNode,
  ) => (
    <SetTimer
      workoutId={workout.id}
      storageKey={timerKey}
      now={now}
      clockOrigin={clockOrigin}
      lastSetEnd={lastSetEnd}
      exercise={selected?.name ?? initialExercise ?? ""}
      target={target || undefined}
      setLabel={setLabel || undefined}
      notes={shown?.notes || undefined}
      goal={shown?.goal || undefined}
      suggestions={suggestions}
      prefillFor={prefillFor}
      progression={progression}
      lastTime={lastTime}
      afterSet={afterSet}
      sideFor={sideFor}
      lookup={lookup}
      exerciseNotes={exerciseNotes}
      onSave={handleSave}
      onUnfinish={() => {
        // Finish was a mistake: the set comes back out and keeps going.
        if (fixingSets.length) onRemoveSets(fixingSets);
        setPicked(pickedBefore.current);
      }}
      onLoggedChange={setFixingLast}
      aboveClock={aboveClock}
      onSlotChange={setSlot}
      onPhaseChange={onPhaseChange}
      restInCard={inPlan}
      doneSlot={doneSlot}
      // A plan's exercise cards swap from their Options drawer instead.
      hideChange={inPlan}
      headerTitle={headerTitle}
      // Off the list, its title moves it into the list and opens the same
      // options as a listed exercise.
      onOptions={inPlan ? undefined : openOptions}
      onNamedChange={inPlan ? undefined : setTimerNamed}
      controlRef={timerControl}
    />
  );

  // The set just stopped, fixable in place until the next one starts: its
  // time on the big clock, side, reps and weight, saving as they change.
  // Named when it sits in a card that isn't its exercise's own.
  // Both sides saved from one clock are fixed together: one time for the
  // two, split between them again as it changes.
  const fixingEditor = (fixed: WorkoutSet[], named = false) => {
    const s = fixed.at(-1)!;
    const pair = fixed.length === 2;
    const total = pair
      ? fixed.reduce((sum, f) => sum + (f.duration_seconds ?? 0), 0) || null
      : s.duration_seconds;
    const goal = prefillFor(s.exercise_name).duration_seconds;
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-col rounded-2xl bg-base-content/5 p-3">
          {named && (
            <p className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75 mb-1">
              Just done · {s.exercise_name}
              {pair
                ? " · Right and left"
                : s.side && ` · ${s.side[0].toUpperCase()}${s.side.slice(1)}`}
            </p>
          )}
          <SetForm
            key={s.id}
            suggestions={suggestions}
            hideExercise
            bigTime
            goalSeconds={pair && goal != null ? goal * 2 : goal}
            hold={isHold(s.exercise_name)}
            initial={pair ? { ...s, side: null, duration_seconds: total } : s}
            onChange={(changes) => {
              if (!pair) return onUpdateSet(s, changes);
              const [right, left] = bothSides(changes, true);
              onUpdateSet(fixed[0], {
                ...right,
                rest_seconds: fixed[0].rest_seconds,
              });
              onUpdateSet(fixed[1], { ...left, rest_seconds: 0 });
            }}
          />
        </div>
        {/* Right under it: on to the rest or the next set. */}
        <div ref={setDoneSlot} className="empty:hidden" />
      </div>
    );
  };

  const setList = (list: WorkoutSet[], newestFirst = false) => (
    <SetList
      sets={list}
      suggestions={suggestions}
      onUpdate={onUpdateSet}
      onRemove={onRemoveSets}
      onSplit={onSplitSet}
      isUnilateral={isUnilateral}
      isHold={isHold}
      newestFirst={newestFirst}
    />
  );

  const setsOf = (name: string) =>
    sets.filter((s) => sameName(s.exercise_name, name));

  const groupOf = (i: number) => supersetOf(exercises[i].name, supersets);
  const members = (group: string[]) =>
    exercises.filter((e) => supersetOf(e.name, [group]));
  // The rest after a round: the longest any of its exercises asks for.
  const roundRest = (group: string[]) =>
    Math.max(0, ...members(group).map((e) => e.rest_seconds));
  // Which round you're on: one past the fewest sets of anything unfinished.
  const roundOf = (group: string[]) => {
    const all = members(group);
    const rounds = Math.max(...all.map((e) => e.planned_sets));
    const open = all.filter((e) => setsDone(e, sets) < e.sets);
    if (open.length === 0) return "Done";
    const round = Math.min(...open.map((e) => setsDone(e, sets))) + 1;
    return `Round ${Math.min(round, rounds)} of ${rounds}`;
  };
  // The fewest sets (a superset's rounds) these exercises can go down to:
  // never fewer than you've already done, or none.
  const leastSets = (all: Step[]) =>
    Math.max(1, ...all.map((e) => setsDone(e, sets)));
  // One set (or round) fewer or more, just this workout.
  const countButtons = (all: Step[]) => {
    const count = Math.max(...all.map((e) => e.planned_sets));
    const least = leastSets(all);
    const to = (n: number) => () =>
      onPlanChange(
        setSetCount(
          workout.plan_changes,
          all.map((e) => e.index),
          n,
        ),
      );
    return {
      fewer: count > least ? to(count - 1) : undefined,
      more: count < MAX_ROUNDS ? to(count + 1) : undefined,
    };
  };
  const roundButtons = (group: string[]) => countButtons(members(group));

  // Every exercise in the plan's order, each a card of its own: the ones
  // done sit above the current one with their sets, still editable, and
  // what's still to come sits below.
  const card = (i: number, grip?: ReactNode) => {
    const e = exercises[i];
    const doneSets = setsDone(e, sets);
    const complete = doneSets >= e.sets;
    const current = i === shownIndex;
    const next = i === selectedIndex;
    const logged = setsOf(e.name);
    // Whether it was swapped in, and how far along it is; the current
    // exercise says which set is next under its title.
    const status =
      complete && !current
        ? e.ended
          ? "Finished early"
          : "Done"
        : !current && doneSets > 0
          ? `${Math.min(doneSets, e.planned_sets)} of ${e.planned_sets} sets done`
          : null;
    const label = (e.swapped_from || (e.added && !planned?.free) || status) && (
      <p className="flex justify-between gap-2 text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75 tabular-nums">
        <span>
          {e.swapped_from
            ? `Instead of ${e.swapped_from}`
            : e.added && !planned?.free && "Just today"}
        </span>
        <span>{status}</span>
      </p>
    );
    // Its sets so far, the one just stopped among them (its row follows
    // the edits below as they save) and fixable under the list.
    const loggedSets = logged.length > 0 && (
      <div className="flex flex-col gap-2">
        {/* Mounted from the first set, so the sets that join it ease in. */}
        <SetList
          sets={logged}
          suggestions={suggestions}
          onUpdate={onUpdateSet}
          onRemove={onRemoveSets}
          onSplit={onSplitSet}
          isUnilateral={isUnilateral}
          isHold={isHold}
          hideNames
        />
        {fixing &&
          logged.some((s) => s.id === fixing.id) &&
          fixingEditor(fixingSets)}
      </div>
    );
    const group = groupOf(i);
    // Swaps it for another exercise (or, given the same name, keeps it),
    // with any other changes to make along with it.
    const swap = (
      name: string,
      more: (changes: PlanChanges) => PlanChanges = (c) => c,
    ) => {
      if (sameName(name, e.name)) {
        onPlanChange(more(workout.plan_changes ?? {}));
        return;
      }
      // The set going was this other exercise: it carries on as that.
      if (current && setBusy) timerControl.current?.rename(name);
      onPlanChange(
        more(
          swapExercise(
            workout.plan_changes,
            e.index,
            name,
            e.swapped_from ?? e.name,
          ),
        ),
        workout.supersets
          ? renameInSupersets(workout.supersets, e.name, name.trim())
          : undefined,
      );
      // Swapping one that's done means it was the other exercise all
      // along, so its sets go with it.
      if (complete)
        for (const s of logged)
          onUpdateSet(s, {
            exercise_name: name.trim(),
            reps: s.reps,
            weight: s.weight,
            duration_seconds: s.duration_seconds,
            side: s.side,
          });
    };
    const actions = (titleClassName: string) => (
      <StepActions
        titleClassName={titleClassName}
        // A fresh form for each exercise.
        key={e.name}
        step={e}
        sets={logged}
        exerciseNotes={exerciseNotes}
        regions={lookup(e.name)?.body_regions}
        rating={
          ratings && {
            value: ratings.ratingOf(e.name),
            onRate: (stars, reason) => ratings.rate(e.name, stars, reason),
          }
        }
        startOpen={current && !!optionsFor && sameName(optionsFor, e.name)}
        onOpened={() => setOptionsFor(null)}
        complete={complete}
        suggestions={suggestions}
        // Mid-set, the set going stops without being saved.
        onPick={
          !next && !complete
            ? () => {
                if (setBusy) timerControl.current?.stop();
                setPicked(i);
              }
            : undefined
        }
        stopping={setBusy && !current ? shown?.name : undefined}
        running={setBusy && current}
        onSwap={(name) => swap(name)}
        count={{
          label: group ? "Rounds" : "Sets",
          value: e.planned_sets,
          ...countButtons(group ? members(group) : [e]),
        }}
        editDraft={`${draft}:edit:${e.index}`}
        onEdit={async (edited) => {
          const renamed = !sameName(edited.name, e.name);
          // A new weight counts from the next set on.
          const weightChanged = renamed
            ? edited.weight != null
            : (edited.weight ?? null) !== (e.weight ?? null);
          const edit = {
            reps: edited.reps,
            weight: edited.weight ?? null,
            rest_seconds: edited.rest_seconds,
            notes: edited.notes,
            weight_changed_at: weightChanged
              ? new Date().toISOString()
              : renamed
                ? undefined
                : e.weight_changed_at,
          };
          const all = group ? members(group) : [e];
          const count = Math.min(
            MAX_ROUNDS,
            Math.max(edited.sets, leastSets(all)),
          );
          swap(edited.name, (changes) => {
            const next = editExercise(changes, e.index, edit);
            return count === e.planned_sets
              ? next
              : setSetCount(
                  next,
                  all.map((m) => m.index),
                  count,
                );
          });
          return true;
        }}
        onAddAfter={() => {
          setAdding(true);
          setAddToPlan(false);
          setAddAfter(e.index);
        }}
        onRest={(s, rest_seconds) =>
          onUpdateSet(s, {
            exercise_name: s.exercise_name,
            reps: s.reps,
            weight: s.weight,
            duration_seconds: s.duration_seconds,
            side: s.side,
            rest_seconds,
          })
        }
        onSides={(unilateral) =>
          onPlanChange(
            setSides(
              workout.plan_changes,
              e.index,
              unilateral,
              // How it is without this workout's switch.
              e.sides_changed ? !e.unilateral : !!e.unilateral,
            ),
          )
        }
        // Only before any of its sets: after that, End early.
        onRemove={
          logged.length === 0 && !(setBusy && current)
            ? () => {
                onPlanChange(
                  removeFromWorkout(workout.plan_changes, e.index, true),
                );
                if (picked !== null && picked >= i)
                  setPicked(picked === i ? null : picked - 1);
                queueDelete({
                  message: `${e.name} removed`,
                  rows: [],
                  // Already saved; undo puts it back.
                  commit: () => Promise.resolve({ error: null }),
                  undo: () =>
                    onPlanChange(
                      removeFromWorkout(latestChanges.current, e.index, false),
                    ),
                  onError: () => {},
                });
              }
            : undefined
        }
        // A plan exercise, not one added today or swapped in.
        planDay={
          planned && !planned.free && !e.added && !e.swapped_from
            ? planned.session.day
            : undefined
        }
        onRemoveFromPlan={
          onRemoveFromPlan &&
          planned &&
          !planned.free &&
          !e.added &&
          !e.swapped_from &&
          !(setBusy && current)
            ? () => {
                const keep = logged.length > 0;
                if (!keep && picked !== null && picked >= i)
                  setPicked(picked === i ? null : picked - 1);
                onRemoveFromPlan(e.index, keep);
              }
            : undefined
        }
        onDislike={
          onDislike && planned && !planned.free && !e.added && !e.swapped_from
            ? (disliked) => onDislike(e.index, disliked)
            : undefined
        }
        onEnd={(ended) => {
          onPlanChange(endExercise(workout.plan_changes, e.index, ended));
          // Move on to what's next once it's done.
          if (ended && next) setPicked(null);
        }}
      />
    );

    // While moving them around, each is just its name and arrows.
    if (ordering)
      return (
        <section
          className={`${current ? restCardClass : cardClass} flex items-center gap-2`}
        >
          {grip}
          <div className="flex-1 min-w-0">
            {label}
            <p
              className={`text-xl font-bold leading-tight ${complete ? "text-base-content/70 dark:text-base-content/85" : ""}`}
            >
              {e.name}
            </p>
            <p className="text-sm font-semibold text-base-content/60 dark:text-base-content/80 tabular-nums">
              {describeTarget({ ...e, sets: e.planned_sets })}
            </p>
          </div>
          <div className="flex gap-1">
            {([-1, 1] as const).map((direction) => (
              <button
                key={direction}
                type="button"
                className="btn btn-sm btn-circle bg-base-content/8 border-0 shadow-none text-base"
                onClick={() => move(i, direction)}
                disabled={moveInRuns(runIndices, i, direction) === null}
                aria-label={`Move ${e.name} ${direction < 0 ? "up" : "down"}`}
              >
                {direction < 0 ? "↑" : "↓"}
              </button>
            ))}
          </div>
        </section>
      );

    if (current)
      return (
        // The timer, with the rest and the start button, stays in this card
        // from phase to phase.
        <section
          ref={currentCard}
          className={`${restCardClass} scroll-mt-4 flex flex-col gap-3`}
        >
          {label}
          {/* The title opens the options, mid-set too: swap it for
              another exercise. */}
          {timer(
            true,
            loggedSets,
            actions("text-4xl font-extrabold leading-tight tracking-tight"),
          )}
        </section>
      );

    return (
      <section className={`${cardClass} flex flex-col gap-2`}>
        {label}
        <div>
          <div className="flex items-start justify-between gap-2">
            {actions(
              `text-xl font-bold leading-tight ${complete ? "text-base-content/70 dark:text-base-content/85" : ""}`,
            )}
          </div>
          <p className="text-sm font-semibold text-base-content/60 dark:text-base-content/80 tabular-nums">
            {describeTarget({ ...e, sets: e.planned_sets })}
            {!group && e.rest_seconds > 0 && ` · rest ${e.rest_seconds}s`}
          </p>
          {!complete && e.notes && (
            <p className="text-sm font-medium text-base-content/60 dark:text-base-content/80">
              {e.notes}
            </p>
          )}
          {!complete && e.goal && (
            <p className="text-sm font-medium text-base-content/60 dark:text-base-content/80">
              Goal: {e.goal}
            </p>
          )}
          {!complete && lastTime?.(e.name) && (
            <div className="text-sm text-base-content/60 dark:text-base-content/80">
              <LastTime text={lastTime(e.name)!} />
            </div>
          )}
        </div>
        {!complete && <ExerciseHowTo exercise={lookup(e.name)} />}
        {loggedSets}
        {anotherButton(e.name)}
      </section>
    );
  };

  // Exercises next to each other in the same superset share one outline.
  const runs: { group?: string[]; indices: number[] }[] = [];
  exercises.forEach((_, i) => {
    const group = groupOf(i);
    const last = runs.at(-1);
    if (group && last?.group === group) last.indices.push(i);
    else runs.push({ group, indices: [i] });
  });
  const runIndices = runs.map((r) => r.indices);
  // Today's order changes; the plan and the exercise picked stay as they are.
  const reorder = (from: number[] | null) => {
    if (!from) return;
    onPlanChange({
      ...workout.plan_changes,
      order: from.map((j) => exercises[j].index),
    });
    if (picked !== null) setPicked(from.indexOf(picked));
  };
  const move = (i: number, direction: -1 | 1) =>
    reorder(moveInRuns(runIndices, i, direction));
  // Dragged to a new place: a whole run among the runs, or an exercise
  // within its superset.
  const dropRun = (from: number, to: number) =>
    reorder(moveItem(runIndices, from, to).flat());
  const dropInRun = (r: number) => (from: number, to: number) =>
    reorder(
      runIndices.flatMap((indices, k) =>
        k === r ? moveItem(indices, from, to) : indices,
      ),
    );

  // Exercises done that aren't in the plan, each with a card where it was
  // done: before the first plan exercise started after it, and never below
  // the current one.
  const offPlan: { name: string; at: number }[] = [];
  for (const set of sets) {
    if (indexOf(set.exercise_name) !== -1) continue;
    if (offPlan.some((o) => sameName(o.name, set.exercise_name))) continue;
    const first = set.created_at;
    const later = exercises.findIndex((e) => {
      const start = setsOf(e.name)[0]?.created_at;
      return !start || start > first;
    });
    const at = later === -1 ? exercises.length : later;
    offPlan.push({
      name: set.exercise_name,
      at: selectedIndex === null ? at : Math.min(at, selectedIndex),
    });
  }
  // The form opened from an exercise's Options sits right under it, or
  // under its whole superset; otherwise at the bottom.
  const addRun =
    adding && addAfter !== null
      ? runs.findIndex((r) =>
          r.indices.some((i) => exercises[i].index === addAfter),
        )
      : -1;
  // Placed between runs, so a superset's outline stays whole.
  const runStart = (i: number) =>
    runs.find((r) => r.indices.includes(i))?.indices[0] ?? exercises.length;
  const offPlanBefore = (start: number) =>
    offPlan
      .filter((o) => runStart(o.at) === start)
      .map((o) => (
        <li key={`off:${o.name}`}>
          <section className={`${cardClass} flex flex-col gap-2`}>
            {/* Without a plan, every exercise is just part of the workout. */}
            {!planned?.free && (
              <p className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75">
                Not in the plan
              </p>
            )}
            <p className="text-xl font-bold leading-tight">{o.name}</p>
            <SetList
              sets={setsOf(o.name)}
              suggestions={suggestions}
              onUpdate={onUpdateSet}
              onRemove={onRemoveSets}
              onSplit={onSplitSet}
              isUnilateral={isUnilateral}
              isHold={isHold}
              hideNames
            />
            {anotherButton(o.name)}
          </section>
        </li>
      ));

  const link = (i: number, linked: boolean) => (
    <SupersetLink
      linked={linked}
      onToggle={() =>
        onSupersetsChange(
          linked
            ? splitSuperset(supersets, exercises[i].name)
            : joinSupersets(
                supersets,
                exercises[i - 1].name,
                exercises[i].name,
              ),
        )
      }
    />
  );
  const grip = (sort: DragSort, k: number, name: string) => (
    <Grip sort={sort} index={k} label={`Drag ${name} to move it`} />
  );
  // One more exercise for this workout, or (in a plan) its plan day too.
  const planDay = planned && !planned.free ? planned.session.day : undefined;
  const addOne = async (exercise: PlannedExercise) => {
    const last = addRun === -1 ? undefined : runs[addRun].indices.at(-1)!;
    const ok = await onAddExercise(
      exercise,
      !!planDay && addToPlan,
      last === undefined ? undefined : exercises[last].index,
    );
    // Added above the exercise you're on: you stay on it.
    if (ok && last !== undefined && selectedIndex !== null)
      if (selectedIndex > last) setPicked(selectedIndex + 1);
    return ok;
  };
  const addForm = (
    <div ref={addFormRef} className="scroll-mt-4">
      <AddPlanExercise
        submitLabel={addToPlan && planDay ? `Add to ${planDay}` : "Add"}
        draft={`${draft}:add`}
        above={
          !planDay && fromPlan?.length ? (
            <div className="flex flex-col gap-1.5">
              <p className="text-sm font-bold text-base-content/70 dark:text-base-content/80">
                From your plan, still to do this week
              </p>
              <div className="flex flex-wrap gap-1.5" role="group">
                {fromPlan.map((e) => (
                  <button
                    key={e.name}
                    type="button"
                    className="rounded-full bg-base-content/8 px-3 py-1.5 text-sm font-bold cursor-pointer active:scale-95 transition"
                    onClick={() => addOne(e)}
                  >
                    + {e.name}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            planDay && (
              <div className="flex flex-wrap gap-1.5" role="group">
                <Chip selected={!addToPlan} onClick={() => setAddToPlan(false)}>
                  Just today
                </Chip>
                <Chip selected={addToPlan} onClick={() => setAddToPlan(true)}>
                  Every {planDay}
                </Chip>
              </div>
            )
          )
        }
        suggestions={suggestions}
        onAdd={addOne}
        onCancel={() => {
          setAdding(false);
          setAddAfter(null);
        }}
      />
    </div>
  );
  // Not mid-set, like Reorder: the timer stays with the set it's timing.
  const holdable = !ordering && !setBusy && exercises.length > 1;
  const timeline = ordering ? (
    // While moving them around: just the plan's exercises, each dragged by
    // its handle, a superset by its outline's.
    <DragSortList onDrop={dropRun}>
      {(sort) => (
        <ol className="flex flex-col gap-1" aria-label="Exercise order">
          {runs.map(({ group, indices }, r) => (
            <li
              key={exercises[indices[0]].index}
              className="flex flex-col gap-1"
              {...sort.item(r)}
            >
              {group ? (
                <SupersetGroup
                  size={group.length}
                  grip={grip(sort, r, group.join(" and "))}
                >
                  <DragSortList onDrop={dropInRun(r)}>
                    {(inner) => (
                      <div className="flex flex-col gap-1 pt-1">
                        {indices.map((i, k) => (
                          <div key={exercises[i].index} {...inner.item(k)}>
                            {card(i, grip(inner, k, exercises[i].name))}
                          </div>
                        ))}
                      </div>
                    )}
                  </DragSortList>
                </SupersetGroup>
              ) : (
                card(indices[0], grip(sort, r, exercises[indices[0]].name))
              )}
            </li>
          ))}
        </ol>
      )}
    </DragSortList>
  ) : (
    // Held for a moment, an exercise (or a whole superset, by its outline)
    // lifts, and every card shrinks to its name so it needn't go far.
    <DragSortList onDrop={dropRun} onLift={holdable ? setLifted : undefined}>
      {(sort) => (
        <ol
          className={`flex flex-col gap-1 ${holdable ? "[-webkit-touch-callout:none] select-none [&_input]:select-text [&_textarea]:select-text" : ""}`}
          data-collapsed={lifted || undefined}
          aria-label={lifted ? "Exercise order" : undefined}
        >
          {runs.map(({ group, indices }, r) => [
            ...offPlanBefore(indices[0]),
            <li
              key={exercises[indices[0]].index}
              className="flex flex-col gap-1"
              {...sort.item(r)}
            >
              {indices[0] > 0 && link(indices[0], false)}
              {group ? (
                <SupersetGroup
                  size={group.length}
                  progress={roundOf(group)}
                  rest={roundRest(group)}
                  rounds={roundButtons(group)}
                >
                  <DragSortList
                    onDrop={dropInRun(r)}
                    onLift={holdable ? setLifted : undefined}
                  >
                    {(inner) => (
                      <div className="flex flex-col gap-1 pt-1">
                        {indices.map((i, k) => (
                          <div
                            key={exercises[i].index}
                            className="flex flex-col gap-1"
                            {...inner.item(k)}
                          >
                            {k > 0 && link(i, true)}
                            {card(i)}
                          </div>
                        ))}
                      </div>
                    )}
                  </DragSortList>
                </SupersetGroup>
              ) : (
                card(indices[0])
              )}
            </li>,
            ...(r === addRun
              ? [
                  <li key="add" className="pt-2 pb-1">
                    {addForm}
                  </li>,
                ]
              : []),
          ])}
          {offPlanBefore(exercises.length)}
        </ol>
      )}
    </DragSortList>
  );

  // Without a plan, any exercise done today can have another set: tap its
  // card. One from the list gets a set more and becomes the current one;
  // one done on the fly joins the list first.
  const [pickName, setPickName] = useState<string | null>(null);
  if (pickName && indexOf(pickName) !== -1) {
    setPicked(indexOf(pickName));
    setPickName(null);
  }
  const another = async (name: string) => {
    const i = indexOf(name);
    if (i !== -1) {
      const e = exercises[i];
      const group = groupOf(i);
      const all = group ? members(group) : [e];
      if (setsDone(e, sets) >= e.sets && e.planned_sets < MAX_ROUNDS)
        onPlanChange(
          setSetCount(
            workout.plan_changes,
            all.map((m) => m.index),
            e.planned_sets + 1,
          ),
        );
      setPicked(i);
      return true;
    }
    const last = setsOf(name).at(-1);
    const ok = await onAddExercise(
      {
        name,
        sets: done(name) + 1,
        reps: String(last?.reps ?? 10),
        rest_seconds: 60,
        notes: "",
        ...(last?.weight != null && { weight: last.weight }),
      },
      false,
    );
    if (ok) setPickName(name);
    return ok;
  };
  const anotherButton = (name: string) =>
    planned?.free &&
    !setBusy && (
      <button
        type="button"
        className="btn btn-ghost btn-sm rounded-full font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)] self-start -ml-3"
        onClick={() => another(name)}
      >
        Start a set
      </button>
    );

  // Under the card off the list once it names an exercise: clears it for
  // another one (its title opens the options to change this one).
  const newExerciseButton = timerNamed &&
    (timerPhase === "ready" || timerPhase === "resting") && (
      <button
        type="button"
        className="btn btn-ghost btn-sm rounded-full font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)] self-center"
        onClick={() => timerControl.current?.newExercise()}
      >
        + New exercise
      </button>
    );

  const addButton = (
    <button
      type="button"
      className="btn btn-ghost btn-sm rounded-full font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)] self-center"
      onClick={() => {
        setAdding(true);
        setAddToPlan(false);
        setAddAfter(null);
      }}
    >
      + Add exercise
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      {finishing && (
        <WorkoutClockDialog
          paused={paused}
          started={started}
          elapsed={elapsed}
          notes={notes}
          onNotesChange={setNotes}
          onPause={onPause}
          onResume={onResume}
          onElapsedChange={onElapsedChange}
          onClose={() => setFinishing(false)}
          onFinish={() => {
            clearDraft(draft);
            onFinish(notes);
          }}
        />
      )}

      {planned ? (
        <>
          <div className="flex items-start gap-2 px-1 pt-1">
            <div className="flex-1 min-w-0">
              {!planned.free && (
                <p className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75">
                  {planned.planTitle} · {planned.session.day}
                </p>
              )}
              <h2 className="font-bold">{planned.session.focus}</h2>
            </div>
            {/* Not mid-set: the timer stays with the set it's timing. */}
            {exercises.length > 1 && (ordering || !setBusy) && (
              <button
                type="button"
                className="btn btn-ghost btn-sm rounded-full font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]"
                onClick={() => setOrdering(!ordering)}
              >
                {ordering ? "Done" : "Reorder"}
              </button>
            )}
          </div>
          {timeline}
          {ordering ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm rounded-full font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)] self-center"
              onClick={() => setOrdering(false)}
            >
              Done moving
            </button>
          ) : adding ? (
            addRun === -1 && addForm
          ) : shownIndex === null &&
            exercises.length > 0 &&
            !planned.free ? null : (
            addButton
          )}
          {shownIndex === null && planned.free && (
            <>
              <section
                ref={currentCard}
                className={`${resting ? restCardClass : cardClass} scroll-mt-4`}
              >
                {timer(undefined, fixing && fixingEditor(fixingSets, true))}
              </section>
              {newExerciseButton}
            </>
          )}
          {shownIndex === null && !planned.free && (
            <>
              {exercises.length > 0 && !showEmpty && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm rounded-full font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)] self-center"
                  onClick={() => setExtraOpen(true)}
                >
                  + Add exercise
                </button>
              )}
              {showEmpty && (
                <>
                  <section
                    ref={currentCard}
                    className={`${resting ? restCardClass : cardClass} scroll-mt-4`}
                  >
                    {timer(undefined, fixing && fixingEditor(fixingSets, true))}
                  </section>
                  {newExerciseButton}
                </>
              )}
            </>
          )}
        </>
      ) : (
        <>
          <section ref={currentCard} className={`${cardClass} scroll-mt-4`}>
            {timer(undefined, fixing && fixingEditor(fixingSets, true))}
          </section>
          {/* Not mid-set: the timer stays with the set it's timing. */}
          {adding ? addForm : !setBusy && addButton}
          {/* The set just stopped shows here too, following its edits. */}
          {sets.length > 0 && (
            <section className={cardClass}>{setList(sets, true)}</section>
          )}
        </>
      )}

      {/* Not while moving things around or mid-set. */}
      {!ordering && week}
      {!ordering && !setBusy && recommended}

      <div className="flex justify-center pb-6">
        {confirmDiscard ? (
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span className="text-base-content/60 dark:text-base-content/80">
              Delete this workout?
            </span>
            <button
              type="button"
              className="btn btn-sm btn-error rounded-full font-bold"
              onClick={() => {
                clearDraft(draft);
                onDiscard();
              }}
            >
              Discard
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost rounded-full font-bold"
              onClick={() => setConfirmDiscard(false)}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-sm btn-ghost rounded-full font-semibold text-base-content/55 dark:text-base-content/75"
            onClick={() => setConfirmDiscard(true)}
          >
            Discard workout
          </button>
        )}
      </div>
      <FloatingBar
        currentCard={currentCard}
        elapsed={elapsed}
        paused={paused}
        onCurrent={() => scrollToTop(toCurrent)}
        onClock={() => setFinishing(true)}
        onAdd={
          ordering
            ? undefined
            : () => {
                setAdding(true);
                setAddToPlan(false);
                setAddAfter(null);
                // Once it's there, up to the form.
                requestAnimationFrame(() =>
                  addFormRef.current?.scrollIntoView({
                    block: "start",
                    behavior: "smooth",
                  }),
                );
              }
        }
      />
      {/* Room to scroll the current exercise to the top near the end. Sized
          to the small viewport so it holds still while the browser bar
          slides away mid-scroll. */}
      <div aria-hidden className="h-[75svh]" />
    </div>
  );
}
