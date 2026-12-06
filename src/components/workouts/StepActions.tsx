import { useEffect, useRef, useState } from "react";
import type { SessionExercise } from "../../functions/planProgress";
import type { WorkoutSet } from "../../hooks/useWorkouts";
import { formatClock, parseClock } from "../../functions/formatDuration";
import { setLabels } from "../../functions/workoutSets";
import useDragAdjust from "../../hooks/useDragAdjust";
import ExerciseInput from "./ExerciseInput";
import AddPlanExercise from "./AddPlanExercise";
import type { PlannedExercise } from "../../hooks/useWorkoutPlans";
import RateExercise from "./RateExercise";
import type { ExerciseRating } from "../../hooks/useExerciseRatings";
import { AddNoteForm, type ExerciseNotesProps } from "./ExerciseNote";
import { unitClass, unitFieldClass, unitInputClass } from "./SetForm";
import { boldFieldClass } from "../styles";

// An exercise as the checklist counts it: one ended early needs only the
// sets already done.
export type Step = SessionExercise & { planned_sets: number };

export const actionClass =
  "btn btn-ghost btn-xs rounded-full font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]";

const optionClass =
  "btn rounded-full font-bold bg-base-content/8 border-0 shadow-none w-full";

// The rest taken before one set, typed or turned on the scroll wheel, saved
// shortly after it stops changing. Empty means no rest.
function RestField({
  set,
  label,
  onRest,
}: {
  set: WorkoutSet;
  label: string;
  onRest: (set: WorkoutSet, seconds: number | null) => void;
}) {
  const [text, setText] = useState(
    set.rest_seconds ? formatClock(set.rest_seconds) : "",
  );
  const drag = useDragAdjust({
    value: text,
    onChange: setText,
    label: `${label} · rest before`,
    min: 0,
    parse: parseClock,
    format: (n) => (n > 0 ? formatClock(n) : ""),
  });
  const seconds = parseClock(text);
  const invalid = text.trim() !== "" && seconds === null;
  // The latest change not yet saved, so closing the dialog doesn't drop it.
  const unsaved = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (invalid || seconds === set.rest_seconds) return;
    const save = () => {
      unsaved.current = null;
      onRest(set, seconds);
    };
    unsaved.current = save;
    const id = setTimeout(save, 600);
    return () => clearTimeout(id);
  }, [invalid, seconds, set, onRest]);
  useEffect(() => () => unsaved.current?.(), []);

  return (
    <div className="flex items-center gap-3">
      <span className="w-22 shrink-0 text-left text-xs font-semibold tracking-wide text-base-content/50 dark:text-base-content/75">
        {label}
      </span>
      <label
        className={`${unitFieldClass} ${invalid ? "ring-2 ring-error" : ""}`}
        {...drag.bind}
      >
        <input
          className={unitInputClass}
          inputMode="numeric"
          placeholder="0:00"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={`Rest before ${label.toLowerCase()}, in seconds or minutes:seconds`}
        />
        <span className={unitClass} aria-hidden>
          rest
        </span>
      </label>
      {drag.picker}
    </div>
  );
}

// The title of each exercise's card is its Options button. It opens a
// dialog to do the exercise now instead of the current one, do a set fewer
// or more, edit it (name, sets, reps, rest, weight, notes) or swap it for
// another for this workout (the swap field sits right in the dialog), add a
// note on it, end
// it before all its sets are done, switch it between one side at a time
// and both sides at once, add another exercise right after it, remove it
// from this workout (before any of its sets), rate it 1 to 5 stars, or fix
// the rest taken before each of its sets.
export default function StepActions({
  step,
  titleClassName,
  sets,
  complete,
  suggestions,
  onPick,
  stopping,
  running = false,
  onSwap,
  onEnd,
  onRemove,
  planDay,
  onRemoveFromPlan,
  onDislike,
  onSides,
  onRest,
  onAddAfter,
  count,
  onEdit,
  editDraft,
  exerciseNotes,
  regions = [],
  rating,
  startOpen = false,
  onOpened,
}: {
  step: Step;
  titleClassName: string;
  // Its sets logged so far.
  sets: WorkoutSet[];
  complete: boolean;
  suggestions: string[];
  onPick?: () => void;
  // The exercise whose set is going, which Do this now stops unsaved.
  stopping?: string;
  // Its own set is going: swapping carries the set on as the new exercise,
  // and ending it or its sides wait until the set is done.
  running?: boolean;
  onSwap: (name: string) => void;
  onEnd: (ended: boolean) => void;
  // Takes it out of this workout (before any of its sets).
  onRemove?: () => void;
  // Its plan day, like "Day 2", when it's one of the plan's exercises.
  planDay?: string;
  // Takes it out of the plan day for good (today keeps it if it has sets).
  onRemoveFromPlan?: () => void;
  // Marks it as not liked, for the next plan to replace, or not.
  onDislike?: (disliked: boolean) => void;
  // Does it one side at a time (true) or both sides at once, this workout.
  onSides: (unilateral: boolean) => void;
  onRest: (set: WorkoutSet, seconds: number | null) => void;
  // Opens the form for one more exercise, right after this one.
  onAddAfter?: () => void;
  // Its sets (a superset's rounds) today, with buttons for one fewer or
  // more; a missing one is disabled.
  count?: {
    label: "Sets" | "Rounds";
    value: number;
    fewer?: () => void;
    more?: () => void;
  };
  // Saves it changed, just this workout; true once saved.
  onEdit?: (exercise: PlannedExercise) => Promise<boolean>;
  // Where the edit form keeps unsaved input.
  editDraft?: string;
  // To add a note on it, and its body regions to suggest an injury.
  exerciseNotes?: ExerciseNotesProps;
  regions?: string[];
  // Your star rating of it, and saving a new one.
  rating?: {
    value?: ExerciseRating;
    onRate: (stars: number, reason: string) => Promise<boolean>;
  };
  // Opens as it mounts, e.g. for an exercise just moved into the list from
  // the card without a plan; onOpened says it did.
  startOpen?: boolean;
  onOpened?: () => void;
}) {
  const [open, setOpen] = useState(startOpen);
  useEffect(() => {
    if (startOpen) onOpened?.();
    // Once, as it mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [name, setName] = useState("");
  // The note form is open in the dialog. Its text is a draft, kept if the
  // dialog closes before Save.
  const [noting, setNoting] = useState(false);
  // The edit form is open in the dialog, in place of everything else.
  const [editing, setEditing] = useState(false);

  const close = () => {
    setOpen(false);
    setName("");
    setNoting(false);
    setEditing(false);
  };
  // Each choice closes the dialog once it's made.
  const then = (run: () => void) => () => {
    run();
    close();
  };
  const swap = (to = name) => {
    if (!to.trim()) return;
    onSwap(to);
    close();
  };
  const labels = setLabels(sets, false);

  return (
    <>
      <button
        type="button"
        className={`${titleClassName} text-left cursor-pointer`}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`${step.name} options`}
        // What's left of the card while exercises are being moved.
        data-name
      >
        {step.name}
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 dark:bg-black/70 animate-fade-in p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
          onClick={close}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`${step.name} options`}
            className="w-full max-w-md max-h-[85svh] overflow-y-auto rounded-2xl bg-base-100 dark:bg-base-200 p-4 flex flex-col gap-3 shadow-xl ring-1 ring-base-content/10 animate-pop-in"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && close()}
          >
            <p className="text-center text-xl font-extrabold tracking-tight">
              {step.name}
            </p>
            {count && !editing && (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-base-content/5 px-3 py-2">
                <span className="text-sm font-bold">
                  {count.label}{" "}
                  <span className="tabular-nums" aria-live="polite">
                    {count.value}
                  </span>
                  <span className="font-semibold text-base-content/55 dark:text-base-content/75">
                    {" "}
                    · just today
                  </span>
                </span>
                <span className="flex shrink-0 gap-2">
                  {(
                    [
                      [
                        "−",
                        `One ${count.label === "Sets" ? "set" : "round"} fewer`,
                        count.fewer,
                      ],
                      [
                        "+",
                        `One more ${count.label === "Sets" ? "set" : "round"}`,
                        count.more,
                      ],
                    ] as const
                  ).map(([sign, label, onClick]) => (
                    <button
                      key={sign}
                      type="button"
                      className="btn btn-sm btn-circle bg-base-content/8 border-0 shadow-none text-lg font-bold"
                      onClick={onClick}
                      disabled={!onClick}
                      aria-label={label}
                    >
                      {sign}
                    </button>
                  ))}
                </span>
              </div>
            )}
            {rating && !editing && (
              <RateExercise
                compact
                key={step.name}
                name={step.name}
                rating={rating.value}
                onRate={rating.onRate}
              />
            )}
            {editing && onEdit && editDraft ? (
              <AddPlanExercise
                submitLabel="Save"
                draft={editDraft}
                initial={{ ...step, sets: step.planned_sets }}
                above={
                  <p className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75 px-1">
                    Edit {step.name}, just this workout
                    {running && ". The set going carries on with it"}
                  </p>
                }
                suggestions={suggestions}
                onAdd={async (exercise) => {
                  const ok = await onEdit(exercise);
                  if (ok) close();
                  return ok;
                }}
                onCancel={() => setEditing(false)}
              />
            ) : (
              <div className="flex flex-col gap-2">
                {onPick && stopping && (
                  <p className="text-sm font-semibold text-base-content/60 dark:text-base-content/80 px-1 text-center">
                    Your {stopping} set stops without saving.
                  </p>
                )}
                {onPick && (
                  <button
                    type="button"
                    className={optionClass}
                    onClick={then(onPick)}
                  >
                    Do this now
                  </button>
                )}
                {onEdit && editDraft && (
                  <button
                    type="button"
                    className={optionClass}
                    onClick={() => setEditing(true)}
                  >
                    Edit exercise
                  </button>
                )}
                {/* Swap right here: tap a suggestion, or type a name and Swap. */}
                <form
                  className="flex flex-col gap-2 rounded-2xl bg-base-content/5 p-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    swap();
                  }}
                >
                  <p className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75 px-1">
                    Swap for another exercise, just this workout
                    {running && ". The set going carries on as it"}
                  </p>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <ExerciseInput
                        className={boldFieldClass}
                        value={name}
                        onChange={setName}
                        placeholder="Swap for…"
                        // Tapping a suggestion swaps to it straight away.
                        onPick={swap}
                        suggestions={suggestions.filter(
                          (n) => n.toLowerCase() !== step.name.toLowerCase(),
                        )}
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary rounded-full font-bold"
                      disabled={!name.trim()}
                    >
                      Swap
                    </button>
                  </div>
                </form>
                {exerciseNotes &&
                  (noting ? (
                    <div className="flex flex-col gap-2 rounded-2xl bg-base-content/5 p-3">
                      <p className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75 px-1">
                        Note on {step.name}
                      </p>
                      <AddNoteForm
                        exercise={step.name}
                        regions={regions}
                        {...exerciseNotes}
                        onDone={(saved) => (saved ? close() : setNoting(false))}
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={optionClass}
                      onClick={() => setNoting(true)}
                    >
                      Add a note
                    </button>
                  ))}
                {onAddAfter && (
                  <button
                    type="button"
                    className={optionClass}
                    onClick={then(onAddAfter)}
                  >
                    Add an exercise after this
                  </button>
                )}
                {step.swapped_from && (
                  <button
                    type="button"
                    className={optionClass}
                    onClick={then(() => onSwap(step.swapped_from!))}
                  >
                    Back to {step.swapped_from}
                  </button>
                )}
                {!running && (step.unilateral || step.sides_changed) && (
                  <button
                    type="button"
                    className={optionClass}
                    onClick={then(() => onSides(!step.unilateral))}
                  >
                    {step.unilateral
                      ? "Both sides at once"
                      : "Back to one side at a time"}
                  </button>
                )}
                {onRemove && (
                  <button
                    type="button"
                    className={optionClass}
                    onClick={then(onRemove)}
                  >
                    Remove from today
                  </button>
                )}
                {onRemoveFromPlan && planDay && (
                  <button
                    type="button"
                    className={optionClass}
                    onClick={then(onRemoveFromPlan)}
                  >
                    Remove from every {planDay}
                  </button>
                )}
                {onDislike && (
                  <button
                    type="button"
                    className={optionClass}
                    onClick={then(() => onDislike(!step.disliked))}
                  >
                    {step.disliked
                      ? "Like it again"
                      : "Don't like it: replace it in the next plan"}
                  </button>
                )}
                {running ? null : step.ended ? (
                  <button
                    type="button"
                    className={optionClass}
                    onClick={then(() => onEnd(false))}
                  >
                    Pick back up
                  </button>
                ) : (
                  !complete && (
                    <button
                      type="button"
                      className={optionClass}
                      onClick={then(() => onEnd(true))}
                    >
                      End early
                    </button>
                  )
                )}
              </div>
            )}
            {sets.length > 0 && !editing && (
              <div className="flex flex-col gap-2 border-t border-base-content/10 pt-3">
                <p className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75">
                  Rest before each set
                </p>
                {sets.map((s, i) => (
                  <RestField
                    key={s.id}
                    set={s}
                    label={labels[i]}
                    onRest={onRest}
                  />
                ))}
              </div>
            )}
            <button
              type="button"
              className="btn btn-ghost rounded-full font-bold"
              onClick={close}
              autoFocus
            >
              Done
            </button>
          </section>
        </div>
      )}
    </>
  );
}
