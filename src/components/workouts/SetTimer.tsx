import type React from "react";
import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { SetInput, Side } from "../../hooks/useWorkouts";
import type { Exercise } from "../../hooks/useExercises";
import { onGrid } from "../../hooks/useClock";
import { formatClock } from "../../functions/formatDuration";
import { FIRST_SIDE, SECOND_SIDE } from "../../functions/planProgress";
import SetForm, { ClockRow, RepsWeightFields, SideChips } from "./SetForm";
import ExerciseInput from "./ExerciseInput";
import ExerciseHowTo from "./ExerciseHowTo";
import ExerciseNote, { type ExerciseNotesProps } from "./ExerciseNote";
import ExerciseHeader, { PlanLines } from "./ExerciseHeader";
import RestStartButton, { primaryClass } from "./RestStartButton";
import ProgressionNudge, { type ProgressionChoice } from "./ProgressionNudge";
import {
  bothSides,
  bothSidesGoal,
  readSaved,
  writeSaved,
  type Phase,
  type Rest,
} from "../../functions/setTimerState";
import { boldFieldClass } from "../styles";
import { sameName } from "../../functions/exerciseName";

const text = (n: number | null | undefined) => (n == null ? "" : String(n));

// Seconds to get set before the right side, or the next exercise in a
// superset, starts timing.
const COUNTDOWN = 3;

const restTitleClass =
  "text-center text-lg font-bold text-base-content/60 dark:text-base-content/80";

// A buzz when the planned rest is up (no sound); the screen shows it too.
function restTargetAlert() {
  navigator.vibrate?.([200, 100, 200]);
}

interface SetTimerProps {
  workoutId: string;
  storageKey: string;
  // The workout's clock: the current time, and when the workout started.
  // Set and rest times count from the workout clock's ticks so all the
  // clocks change seconds together.
  now: number;
  clockOrigin: number;
  // When the workout's last set was saved (epoch ms), so the gap before the
  // next set counts as rest even when no rest timer was running.
  lastSetEnd?: number;
  // The exercise to do next, from the plan or the library.
  exercise: string;
  // A line about the target, like "Set 2 of 3 · 8-10 reps", and just the
  // set, "Set 2 of 3", for once it's going and the fields show the rest.
  target?: string;
  setLabel?: string;
  // The plan's tip for the exercise, and what it's working toward.
  notes?: string;
  goal?: string;
  suggestions: string[];
  prefillFor: (exercise: string) => Partial<SetInput>;
  // A nudge up from last time for an exercise's first set, if there is one.
  progression?: (exercise: string) => ProgressionChoice | undefined;
  // What you did the last time you did an exercise, in one line.
  lastTime?: (exercise: string) => string | null;
  // Rest after a set, and the exercise to do next when it's in a superset.
  // `planDone` when it was the plan's last set: nothing is left to rest for.
  // `earlier` are sets saved along with it (the first side of a set timed
  // for both sides).
  afterSet: (
    set: SetInput,
    earlier?: SetInput[],
  ) => {
    rest: number;
    next?: string;
    planDone?: boolean;
  };
  // The side to do next for one-side-at-a-time exercises, otherwise null.
  sideFor: (exercise: string) => Side | null;
  // The library entry for an exercise, to show how it's done.
  lookup?: (exercise: string) => Exercise | undefined;
  // Your own notes on exercises.
  exerciseNotes?: ExerciseNotesProps;
  // One set, or both sides of a one-side-at-a-time set, right first.
  onSave: (sets: SetInput[]) => void;
  // Finish tapped by mistake: the set just saved is taken back out, and its
  // clock carries on.
  onUnfinish?: () => void;
  // Whether the set just stopped can still be fixed: until the next starts.
  onLoggedChange?: (logged: boolean) => void;
  // Goes between the exercise's title and its clock or start button: its
  // sets so far.
  aboveClock?: React.ReactNode;
  // Whether a rest is on.
  onSlotChange?: (content: SlotContent) => void;
  // What the timer is doing: ready, running, logging or resting.
  onPhaseChange?: (phase: TimerPhase) => void;
  // In a plan's exercise card the rest goes under the title and sets, just
  // over the start button; otherwise it heads the timer.
  restInCard?: boolean;
  // Just under the set just finished, for the button that goes on to the
  // rest or the next set; without one it shows in place.
  doneSlot?: HTMLElement | null;
  // In a plan, the card's Options drawer swaps in another exercise instead.
  hideChange?: boolean;
  // Level with the exercise's title, at the right.
  headerTitle?: React.ReactNode;
  // Without a plan card around it: tapping the exercise's title opens its
  // options, like a plan's exercise card.
  onOptions?: (exercise: string) => void;
  // Whether it names an exercise (not the field to type one), so the page
  // can offer a new exercise in its place.
  onNamedChange?: (named: boolean) => void;
  // For the page around it: stop the set going without saving it, or carry
  // it on as another exercise.
  controlRef?: React.Ref<TimerControl>;
}

export interface TimerControl {
  stop: () => void;
  rename: (exercise: string) => void;
  // Clears the exercise for a new one, typed into the field; a rest going
  // keeps going.
  newExercise: () => void;
}

export type { ProgressionChoice };
export type TimerPhase = Phase["phase"];
export type SlotContent = "none" | "rest";

export default function SetTimer({
  workoutId,
  storageKey,
  now,
  clockOrigin,
  lastSetEnd,
  exercise,
  target,
  setLabel,
  notes,
  goal,
  suggestions,
  prefillFor,
  progression,
  lastTime,
  afterSet,
  sideFor,
  lookup,
  exerciseNotes,
  onSave,
  onUnfinish,
  onLoggedChange,
  aboveClock,
  onSlotChange,
  onPhaseChange,
  restInCard = false,
  doneSlot,
  hideChange = false,
  headerTitle,
  onOptions,
  onNamedChange,
  controlRef,
}: SetTimerProps) {
  const [state, setStateNow] = useState<Phase>(() =>
    readSaved(storageKey, workoutId),
  );
  // Saved straight away, not after the next render: in a plan the timer
  // moves to the next exercise's card as a set is saved, and the timer that
  // picks up there reads where this one left off.
  const setState = (next: Phase) => {
    writeSaved(storageKey, workoutId, next);
    setStateNow(next);
  };
  // The set's box opens out when it starts from a rest or the start button,
  // not when it takes the place of the set just finished (which has the
  // same box). Decided as the phase changes, so a tick can't cut it short.
  const [prevPhase, setPrevPhase] = useState(state.phase);
  const [opening, setOpening] = useState(false);
  // Starting from a rest, the box is already there: only what's new in it
  // opens out, and the rest's title closes.
  const [fromRest, setFromRest] = useState(false);
  if (state.phase !== prevPhase) {
    setPrevPhase(state.phase);
    setOpening(state.phase === "running" && prevPhase !== "done");
    setFromRest(state.phase === "running" && prevPhase === "resting");
  }
  const [name, setName] = useState(exercise);
  // Follow the plan when it moves on to the next exercise.
  const [prevExercise, setPrevExercise] = useState(exercise);
  if (exercise !== prevExercise) {
    setPrevExercise(exercise);
    if (exercise) setName(exercise);
  }

  useEffect(
    () => writeSaved(storageKey, workoutId, state),
    [storageKey, workoutId, state],
  );

  const rest =
    state.phase === "running" || state.phase === "done"
      ? undefined
      : state.rest;
  // Whole seconds from `from` to `to`, on the workout clock's ticks.
  const since = (from: number, to = now) =>
    Math.max(0, Math.floor((to - onGrid(from, clockOrigin)) / 1000));
  const rested = rest ? since(rest.since) : 0;

  // Buzz once when the planned rest is up; the clock keeps counting.
  const restDue = !!rest && !rest.alerted && rested >= rest.target;
  useEffect(() => {
    if (!restDue) return;
    restTargetAlert();
    setStateNow((s) =>
      s.phase !== "running" && s.phase !== "done" && s.rest
        ? { ...s, rest: { ...s.rest, alerted: true } }
        : s,
    );
  }, [restDue]);

  const side = sideFor(name);

  // How long the rest has run, to save with the set that ends it. Without a
  // rest timer (the second side, straight on in a superset, a rest that was
  // skipped) it's the time since the last set was saved: every gap between
  // sets is rest.
  const restUntil = (at: number) =>
    rest
      ? since(rest.since, at)
      : lastSetEnd != null
        ? since(lastSetEnd, at)
        : null;

  // Seconds left before a set straight after another starts timing.
  const countdown =
    state.phase === "running" && state.countdown
      ? Math.min(
          COUNTDOWN,
          Math.max(
            0,
            Math.ceil((onGrid(state.startedAt, clockOrigin) - now) / 1000),
          ),
        )
      : 0;
  // A short buzz as the countdown runs out and the set starts.
  const counted = useRef(countdown > 0);
  useEffect(() => {
    if (counted.current && countdown === 0) navigator.vibrate?.(150);
    counted.current = countdown > 0;
  }, [countdown]);
  const startNow = () => {
    if (state.phase !== "running") return;
    const at = Date.now();
    setState({
      ...state,
      startedAt: at,
      countdown: false,
      // The countdown's rest was counted to when it would have run out.
      ...(state.countdown && { restSeconds: restUntil(at) }),
    });
  };

  const busy = state.phase === "running" || state.phase === "logging";
  const slot: SlotContent = state.phase === "resting" ? "rest" : "none";
  // Told before paint, so the cards around the timer change in the same frame.
  useLayoutEffect(() => onSlotChange?.(slot), [slot, onSlotChange]);
  const logged =
    state.phase === "done" ||
    ((state.phase === "ready" || state.phase === "resting") && !!state.logged);
  useLayoutEffect(() => onLoggedChange?.(logged), [logged, onLoggedChange]);
  const named =
    !!name.trim() && !(state.phase === "ready" && state.editing && !hideChange);
  useLayoutEffect(() => onNamedChange?.(named), [named, onNamedChange]);
  useLayoutEffect(
    () => onPhaseChange?.(state.phase),
    [state.phase, onPhaseChange],
  );

  // The plan's reps and weight for a set, to start its fields with.
  const planned = (n: string) => {
    const { reps, weight } = prefillFor(n);
    return { reps: text(reps), weight: text(weight) };
  };

  const startSet = () => {
    const n = name.trim();
    if (!n || busy) return;
    const at = Date.now();
    setState({
      phase: "running",
      exercise: n,
      startedAt: at,
      side: sideFor(n),
      restSeconds: restUntil(at),
      rest,
      ...planned(n),
    });
  };

  // What comes after a saved set: the second side after the first, otherwise
  // the rest, or the next exercise straight on in a superset.
  const afterSaving = (
    set: SetInput,
    restFrom: number,
    logged: boolean,
    current?: Rest,
    earlier: SetInput[] = [],
  ): Phase => {
    if (set.side === FIRST_SIDE)
      return { phase: "ready", switchTo: SECOND_SIDE, logged };
    const { rest: target, next, planDone } = afterSet(set, earlier);
    if (planDone) return { phase: "ready", logged, planDone };
    if (next) setName(next);
    if (target > 0)
      return {
        phase: "resting",
        rest:
          current?.target === target ? current : { since: restFrom, target },
        logged,
      };
    return {
      phase: "ready",
      supersetNext:
        next && next.toLowerCase() !== set.exercise_name.toLowerCase()
          ? next
          : undefined,
      logged,
    };
  };

  // Stopping saves the set with the timer's time and the usual numbers,
  // which can be fixed in place until the next set starts.
  const stopSet = () => {
    if (state.phase !== "running") return;
    const at = Date.now();
    const { reps, weight } = { ...planned(state.exercise), ...state };
    const set: SetInput = {
      exercise_name: state.exercise,
      reps: /^\s*[1-9]\d*\s*$/.test(reps) ? Number(reps) : null,
      weight: /^\s*-?\d+(\.\d+)?\s*$/.test(weight) ? Number(weight) : null,
      duration_seconds: since(state.startedAt, state.pausedAt ?? at) || null,
      side: state.side ?? null,
    };
    const saved = withRest(
      bothSides(set, state.side === FIRST_SIDE),
      state.restSeconds,
    );
    onSave(saved);
    setState({
      phase: "done",
      exercise: state.exercise,
      side: state.side,
      then: afterSaving(saved.at(-1)!, at, true, undefined, saved.slice(0, -1)),
      undo: { ...state, reps, weight },
    });
  };

  // Pause the set's clock (interrupted mid-set), and carry on from where it
  // stood: the start moves on by however long it was paused.
  const pauseSet = () => {
    if (state.phase !== "running" || state.pausedAt != null) return;
    setState({ ...state, pausedAt: Date.now() });
  };
  const resumeSet = () => {
    if (state.phase !== "running" || state.pausedAt == null) return;
    const { pausedAt, ...going } = state;
    setState({
      ...going,
      startedAt: state.startedAt + (Date.now() - pausedAt),
    });
  };
  // The set's clock back to 0:00, still going (or still paused).
  const resetSet = () => {
    if (state.phase !== "running") return;
    const at = Date.now();
    setState({
      ...state,
      startedAt: at,
      ...(state.pausedAt != null && { pausedAt: at }),
    });
  };

  // Started by mistake, or the wrong one: the set goes without being saved,
  // and the rest from before it (if any) carries on.
  const cancelSet = () => {
    if (state.phase !== "running" && state.phase !== "logging") return;
    setState(
      state.rest ? { phase: "resting", rest: state.rest } : { phase: "ready" },
    );
  };

  // The set going is really another exercise: it keeps timing as that one.
  const renameSet = (exercise: string) => {
    const n = exercise.trim();
    if (!n) return;
    setName(n);
    if (state.phase !== "running" || sameName(state.exercise, n)) return;
    setState({
      ...state,
      exercise: n,
      side: sideFor(n),
      ...planned(n),
    });
  };

  useImperativeHandle(controlRef, () => ({
    stop: cancelSet,
    rename: renameSet,
    newExercise: () => {
      if (state.phase === "resting")
        setState({ phase: "ready", rest: state.rest, editing: true });
      else if (state.phase === "ready") setState({ ...state, editing: true });
      else return;
      setName("");
    },
  }));

  // Back to the set as it was, still timing from when it started.
  const unfinish = () => {
    if (state.phase !== "done" || state.undo?.phase !== "running") return;
    onUnfinish?.();
    setName(state.undo.exercise);
    setState(state.undo);
  };

  // From the set just finished on to the rest (which began when the set
  // stopped), or straight into the next set after a short countdown.
  const carryOn = () => {
    if (state.phase !== "done") return;
    const n = name.trim();
    if (
      state.then.phase === "resting" ||
      (state.then.phase === "ready" && state.then.planDone) ||
      !n
    )
      return setState(state.then);
    const at = Date.now() + COUNTDOWN * 1000;
    setState({
      phase: "running",
      exercise: n,
      startedAt: at,
      countdown: true,
      side: sideFor(n),
      restSeconds: restUntil(at),
      ...planned(n),
    });
  };

  const save = (input: SetInput) => {
    if (state.phase !== "logging") return;
    // Both sides when it's the first side's turn.
    const saved = withRest(
      bothSides(input, state.side === FIRST_SIDE && input.side == null),
      state.restSeconds,
    );
    onSave(saved);
    setState(
      afterSaving(
        saved.at(-1)!,
        state.stoppedAt ?? Date.now(),
        false,
        state.rest,
        saved.slice(0, -1),
      ),
    );
  };

  const restClock = rest && (
    <p className="text-sm font-semibold text-base-content/60 dark:text-base-content/80 tabular-nums">
      Resting {formatClock(rested)}
      {rest.target > 0 && ` · target ${formatClock(rest.target)}`}
    </p>
  );

  const startLabel = "Start";

  // Once a set is going its reps and weight are in the fields below, so the
  // title only says which set it is.
  const going = state.phase === "running" || state.phase === "done";
  const nudge = (exerciseName: string) => {
    const choice = exerciseName ? progression?.(exerciseName) : undefined;
    return choice && <ProgressionNudge {...choice} />;
  };
  const header = (exerciseName: string) => (
    <ExerciseHeader
      // Keyed, with the sets below: the same ones carry over as the timer
      // goes from resting to running, instead of being rebuilt.
      key="header"
      name={exerciseName}
      target={going ? (setLabel ?? target) : target}
      notes={notes}
      goal={goal}
      last={exerciseName ? lastTime?.(exerciseName) : null}
      lookup={lookup}
      exerciseNotes={exerciseNotes}
      // A plan's exercises add notes from their Options drawer.
      canAddNote={!hideChange && !onOptions}
      title={
        headerTitle ??
        (onOptions && exerciseName && (
          <button
            type="button"
            className="text-4xl font-extrabold leading-tight tracking-tight text-left cursor-pointer"
            onClick={() => onOptions(exerciseName)}
            aria-haspopup="dialog"
            aria-label={`${exerciseName} options`}
          >
            {exerciseName}
          </button>
        ))
      }
      // Before the set starts, so the weight can go on first.
      below={going ? undefined : nudge(exerciseName)}
    />
  );

  if (state.phase === "running") {
    const fields = { ...planned(state.exercise), ...state };
    const paused = state.pausedAt != null;
    return (
      <div className="flex flex-col">
        {header(state.exercise)}
        {aboveClock && (
          <div key="above" className="mt-2">
            {aboveClock}
          </div>
        )}
        {/* Laid out like the set once it's done, so nothing moves on Finish.
            Opens out as the set starts. */}
        <div className={opening && !fromRest ? "animate-section-open" : ""}>
          <div className="min-h-0 overflow-hidden">
            <div className="mt-2 mb-2 flex flex-col rounded-2xl bg-base-content/5 p-3">
              {fromRest && (
                <div className="animate-section-close">
                  <div className="min-h-0 overflow-hidden">
                    <p className={restTitleClass}>Resting</p>
                  </div>
                </div>
              )}
              <ClockRow
                // The goal waits for the set to start timing.
                goalSeconds={
                  countdown > 0
                    ? null
                    : bothSidesGoal(
                        prefillFor(state.exercise).duration_seconds,
                        state.side === FIRST_SIDE,
                      )
                }
                clock={
                  // The box the time sits in once the set is done, not editable
                  // while it runs. Wide for the countdown, shrinking to the
                  // clock's size as the set starts.
                  <div
                    className={`my-1 rounded-2xl bg-base-content/6 px-4 py-1 transition-[width] duration-300 ease-out motion-reduce:transition-none ${
                      countdown > 0 ? "w-72 max-w-full" : "w-44"
                    }`}
                    role="timer"
                  >
                    {countdown > 0 ? (
                      <p className="whitespace-nowrap text-4xl font-extrabold tracking-tight tabular-nums text-center text-base-content/45 dark:text-base-content/70">
                        Starting in {countdown}
                      </p>
                    ) : (
                      <input
                        className={`pointer-events-none w-full bg-transparent text-center text-4xl font-extrabold tracking-tight tabular-nums outline-none ${
                          paused
                            ? "text-base-content/45 dark:text-base-content/65"
                            : ""
                        }`}
                        value={formatClock(
                          since(state.startedAt, state.pausedAt ?? now),
                        )}
                        readOnly
                        tabIndex={-1}
                        aria-label="Time"
                      />
                    )}
                  </div>
                }
              />
              {countdown === 0 && (
                <div className="flex justify-center gap-2 pt-1">
                  <button
                    type="button"
                    className={clockButtonClass}
                    onClick={paused ? resumeSet : pauseSet}
                    aria-pressed={paused}
                  >
                    {paused ? <PlayIcon /> : <PauseIcon />}
                    {paused ? "Resume" : "Pause"}
                  </button>
                  <button
                    type="button"
                    className={clockButtonClass}
                    onClick={resetSet}
                  >
                    <ResetIcon />
                    Reset
                  </button>
                </div>
              )}
              <div className={fromRest ? "animate-section-open" : ""}>
                <div className="min-h-0 overflow-hidden">
                  <div className="flex flex-col gap-2 pt-2">
                    {state.side === FIRST_SIDE ? (
                      <BothSidesNote />
                    ) : (
                      state.side && <SideChips side={state.side} />
                    )}
                    <RepsWeightFields
                      big
                      noReps={
                        prefillFor(state.exercise).duration_seconds != null
                      }
                      reps={fields.reps}
                      weight={fields.weight}
                      onReps={(reps) => setState({ ...state, ...fields, reps })}
                      onWeight={(weight) =>
                        setState({ ...state, ...fields, weight })
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        {countdown > 0 ? (
          <button type="button" className={primaryClass} onClick={startNow}>
            Start now
          </button>
        ) : (
          <button type="button" className={primaryClass} onClick={stopSet}>
            Finish
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-sm rounded-full font-semibold text-base-content/55 dark:text-base-content/75 mt-1 self-center"
          onClick={cancelSet}
        >
          Stop without saving
        </button>
      </div>
    );
  }

  if (state.phase === "logging")
    return (
      <div className="flex flex-col gap-2">
        {state.exercise && header(state.exercise)}
        {aboveClock}
        <SetForm
          suggestions={suggestions}
          hideExercise={!!state.exercise}
          bigTime
          aboveFields={restClock}
          hold={prefillFor(state.exercise).duration_seconds != null}
          initial={{
            ...prefillFor(state.exercise),
            exercise_name: state.exercise,
            duration_seconds: state.seconds,
            // Both sides, on one set's numbers.
            side: state.side === FIRST_SIDE ? null : (state.side ?? null),
          }}
          draft={`timer-set:${workoutId}:${storageKey}`}
          submitLabel="Save set"
          onCancel={() => setState({ phase: "ready", rest: state.rest })}
          onAdd={save}
        />
      </div>
    );

  if (state.phase === "done") {
    // Named for what's next.
    const label =
      state.then.phase === "ready" && state.then.planDone
        ? "Done"
        : state.then.phase === "resting"
          ? "Rest"
          : name.trim().toLowerCase() !== state.exercise.toLowerCase()
            ? "Next exercise"
            : "Next set";
    const button = (
      <div className="flex flex-col items-center">
        <button type="button" className={primaryClass} onClick={carryOn}>
          {label}
        </button>
        {state.undo && onUnfinish && (
          <button
            type="button"
            className="btn btn-ghost btn-sm rounded-full font-semibold text-base-content/55 dark:text-base-content/75 mt-1 gap-1"
            onClick={unfinish}
          >
            <svg
              viewBox="0 0 20 20"
              fill="currentColor"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path
                fillRule="evenodd"
                d="M17 10a.75.75 0 0 1-.75.75H5.61l4.17 3.97a.75.75 0 1 1-1.04 1.08l-5.5-5.25a.75.75 0 0 1 0-1.1l5.5-5.25a.75.75 0 1 1 1.04 1.08L5.6 9.25h10.65A.75.75 0 0 1 17 10Z"
                clipRule="evenodd"
              />
            </svg>
            Back to the set
          </button>
        )}
      </div>
    );
    // No start button here: the one button is under the set just finished.
    // Moving on to another exercise, this card stays the one just done
    // until you go on.
    const same = name.trim().toLowerCase() === state.exercise.toLowerCase();
    return (
      <div className="flex flex-col">
        {same ? name.trim() && header(name.trim()) : header(state.exercise)}
        {aboveClock && (
          <div key="above" className="mt-2">
            {aboveClock}
          </div>
        )}
        {doneSlot ? (
          createPortal(button, doneSlot)
        ) : (
          <div className="mt-2">{button}</div>
        )}
      </div>
    );
  }

  // Resting with no exercise named (the one just done is on the list, with
  // its own Start a set): a field for the next one, the rest still going.
  if (state.phase === "resting" && !restInCard && !name.trim())
    setState({ phase: "ready", rest: state.rest, editing: true });
  if (state.phase === "resting") {
    const goal = state.rest.target;
    // The rest's clock, in the set clock's place; the start button under it
    // fills as it goes.
    const restBlock = (
      <div className="mt-2 mb-2 flex w-full flex-col items-center rounded-2xl bg-base-content/5 p-3 text-center">
        <p className={restTitleClass}>Resting</p>
        <div className="w-full text-left">
          <ClockRow
            goalSeconds={goal}
            clock={
              <div
                className="my-1 w-44 rounded-2xl bg-base-content/6 px-4 py-1"
                role="timer"
              >
                <p className="text-4xl font-extrabold tracking-tight tabular-nums text-center">
                  {formatClock(rested)}
                </p>
              </div>
            }
          />
        </div>
      </div>
    );
    const start = (
      <>
        <RestStartButton
          label={startLabel}
          progress={goal > 0 ? rested / goal : 1}
          onClick={startSet}
          disabled={!name.trim()}
        />
      </>
    );
    // In the next exercise's card: what it is and its sets, then the rest
    // and the button that starts it.
    if (restInCard)
      return (
        <div className="flex flex-col">
          {header(name.trim())}
          {aboveClock && <div key="above">{aboveClock}</div>}
          <div className="w-full flex flex-col items-center">
            {restBlock}
            {start}
          </div>
        </div>
      );
    // What the rest is before, so the card says which exercise is next.
    return (
      <div className="flex flex-col items-center text-center">
        {name.trim() && (
          <div className="w-full text-left">{header(name.trim())}</div>
        )}
        {restBlock}
        {aboveClock && (
          <div key="above" className="w-full text-left mt-3">
            {aboveClock}
          </div>
        )}
        <div className="w-full mt-2 flex flex-col items-center">{start}</div>
      </div>
    );
  }

  // The exercise is a title until you choose to change it. With none yet,
  // it's a field, and stays one while you type.
  if (!state.editing && !name.trim()) setState({ ...state, editing: true });
  // A plan's card names its exercise (its Options drawer swaps it), so a
  // field left open from before it was in the plan doesn't stay open.
  const editing = (state.editing && !hideChange) || !name.trim();
  return (
    <div className="flex flex-col gap-2">
      {state.rest && (
        <p className="rounded-xl bg-primary/12 px-3 py-2 text-sm font-bold tabular-nums">
          Resting {formatClock(rested)} · target{" "}
          {formatClock(state.rest.target)}
        </p>
      )}
      {editing ? (
        <>
          <ExerciseInput
            className={boldFieldClass}
            value={name}
            onChange={setName}
            suggestions={suggestions}
          />
          <PlanLines target={target} notes={notes} goal={goal} />
          <ExerciseHowTo exercise={lookup?.(name)} />
          {exerciseNotes && name.trim() && (
            <ExerciseNote
              key={`note:${name.trim().toLowerCase()}`}
              exercise={name}
              regions={lookup?.(name)?.body_regions ?? []}
              {...exerciseNotes}
            />
          )}
        </>
      ) : (
        header(name.trim())
      )}
      {aboveClock && <div key="above">{aboveClock}</div>}
      <button
        type="button"
        className={primaryClass}
        onClick={startSet}
        disabled={!name.trim()}
      >
        {startLabel}
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm rounded-full font-semibold text-base-content/55 dark:text-base-content/75 self-center"
        onClick={() =>
          setState({
            phase: "logging",
            exercise: name.trim(),
            seconds: null,
            side,
            restSeconds: restUntil(Date.now()),
          })
        }
      >
        Log a set without the timer
      </button>
    </div>
  );
}

const clockButtonClass =
  "btn btn-sm rounded-full border-0 shadow-none bg-base-content/8 font-bold gap-1.5 px-4";

const PauseIcon = () => (
  <svg
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-4 w-4"
    aria-hidden="true"
  >
    <path d="M5.75 3a.75.75 0 0 0-.75.75v12.5c0 .41.34.75.75.75h1.5a.75.75 0 0 0 .75-.75V3.75A.75.75 0 0 0 7.25 3h-1.5ZM12.75 3a.75.75 0 0 0-.75.75v12.5c0 .41.34.75.75.75h1.5a.75.75 0 0 0 .75-.75V3.75a.75.75 0 0 0-.75-.75h-1.5Z" />
  </svg>
);

const PlayIcon = () => (
  <svg
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-4 w-4"
    aria-hidden="true"
  >
    <path d="M6.3 2.84A1.5 1.5 0 0 0 4 4.11v11.78a1.5 1.5 0 0 0 2.3 1.27l9.34-5.89a1.5 1.5 0 0 0 0-2.54L6.3 2.84Z" />
  </svg>
);

const ResetIcon = () => (
  <svg
    viewBox="0 0 20 20"
    fill="currentColor"
    className="h-4 w-4"
    aria-hidden="true"
  >
    <path
      fillRule="evenodd"
      d="M15.31 11.42a5.5 5.5 0 0 1-9.2 2.47l-.3-.3h2.43a.75.75 0 0 0 0-1.5H4.47a.75.75 0 0 0-.75.75v3.77a.75.75 0 0 0 1.5 0v-2.12l.31.31a7 7 0 0 0 11.71-3.14.75.75 0 1 0-1.45-.39Zm1.12-6.84a.75.75 0 0 0-.75.75v2.12l-.31-.31A7 7 0 0 0 3.66 10.28a.75.75 0 0 0 1.45.39 5.5 5.5 0 0 1 9.2-2.47l.3.3h-2.43a.75.75 0 0 0 0 1.5h3.77a.75.75 0 0 0 .75-.75V5.33a.75.75 0 0 0-.75-.75Z"
      clipRule="evenodd"
    />
  </svg>
);

// The rest before a set goes with its first side; the second follows on.
const withRest = (sets: SetInput[], rest: number | null | undefined) =>
  sets.map((s, i) => ({ ...s, rest_seconds: i === 0 ? (rest ?? null) : 0 }));

const BothSidesNote = () => (
  <p className="text-sm font-semibold text-base-content/60 dark:text-base-content/80">
    Right, then left: one clock for both sides
  </p>
);
