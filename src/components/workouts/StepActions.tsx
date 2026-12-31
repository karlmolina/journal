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

// What the header says under the name, like "3 × 8 · 135 lb · 1:30 rest ·
// 1 done".
function summary(step: Step, done: number) {
  return [
    `${step.planned_sets} × ${step.reps}`,
    step.weight ? `${step.weight} lb` : null,
    step.rest_seconds ? `${formatClock(step.rest_seconds)} rest` : null,
    done > 0 ? `${done} done` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

const icons = {
  close: "M6 6l12 12M18 6L6 18",
  play: "M8 5.5v13l10-6.5z",
  edit: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3",
  sides: "M7 4L3 8l4 4M3 8h18M17 12l4 4-4 4M21 16H3",
  plus: "M12 5v14M5 12h14",
  stop: "M7 7h10v10H7z",
  minus: "M5 12h14",
  note: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
  heart: "M12 20s-7-4.5-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.5-7 10-7 10z",
  thumbDown:
    "M17 14V4M17 4h3v10h-3M17 14l-4 6a2 2 0 01-2-2v-4H5.5a2 2 0 01-2-2.3l1.2-7A2 2 0 016.7 4H17",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  chevron: "M9 6l6 6-6 6",
} as const;

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5 shrink-0"
      fill={name === "play" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={icons[name]} />
    </svg>
  );
}

// A titled card of options, one per row with lines between.
function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="px-2 text-xs font-bold uppercase tracking-wider text-base-content/50 dark:text-base-content/70">
        {title}
      </p>
      <div className="flex flex-col divide-y divide-base-content/8 overflow-hidden rounded-2xl bg-base-content/5 dark:bg-base-content/8">
        {children}
      </div>
    </div>
  );
}

// One option: an icon, what it does and maybe a line on it, and a chevron
// when it opens more instead of doing it at once.
function Row({
  icon,
  label,
  hint,
  onClick,
  more = false,
  danger = false,
}: {
  icon: keyof typeof icons;
  label: string;
  hint?: string;
  onClick: () => void;
  more?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      className={`flex w-full items-center gap-3 px-4 py-3 text-left cursor-pointer transition-colors hover:bg-base-content/5 active:bg-base-content/10 ${
        danger ? "text-error" : ""
      }`}
      onClick={onClick}
      aria-label={label}
    >
      <span
        className={
          danger
            ? ""
            : "text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_55%)]"
        }
      >
        <Icon name={icon} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">{label}</span>
        {hint && (
          <span className="block text-xs font-medium text-base-content/55 dark:text-base-content/70">
            {hint}
          </span>
        )}
      </span>
      {more && (
        <span className="text-base-content/35 dark:text-base-content/55">
          <Icon name="chevron" />
        </span>
      )}
    </button>
  );
}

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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 dark:bg-black/70 animate-fade-in p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]"
          onClick={close}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label={`${step.name} options`}
            className="w-full max-w-md max-h-[88svh] rounded-3xl bg-base-100 dark:bg-base-200 flex flex-col shadow-xl ring-1 ring-base-content/10 animate-pop-in overflow-hidden"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && close()}
          >
            {/* Stays put while the options scroll under it. */}
            <header className="flex items-start gap-3 px-5 pt-5 pb-3">
              <div className="min-w-0 flex-1">
                <p className="text-xl font-extrabold tracking-tight leading-tight break-words">
                  {step.name}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-base-content/55 dark:text-base-content/75 tabular-nums">
                  {summary(step, sets.length)}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-circle bg-base-content/8 border-0 shadow-none -mr-1"
                onClick={close}
                aria-label="Close"
              >
                <Icon name="close" />
              </button>
            </header>
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-2 flex flex-col gap-4">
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
                <>
                  {onPick && (
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        className="btn btn-primary rounded-full font-bold w-full gap-2"
                        onClick={then(onPick)}
                      >
                        <Icon name="play" />
                        Do this now
                      </button>
                      {stopping && (
                        <p className="text-xs font-semibold text-base-content/60 dark:text-base-content/80 text-center">
                          Your {stopping} set stops without saving.
                        </p>
                      )}
                    </div>
                  )}
                  {count && (
                    <div className="flex items-center justify-between gap-3 rounded-2xl bg-base-content/5 dark:bg-base-content/8 pl-4 pr-2 py-2">
                      <span className="flex flex-col">
                        <span className="text-sm font-bold">
                          {count.label}{" "}
                          <span className="tabular-nums" aria-live="polite">
                            {count.value}
                          </span>
                        </span>
                        <span className="text-xs font-semibold text-base-content/55 dark:text-base-content/75">
                          Just today
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 rounded-full bg-base-100 dark:bg-base-300 p-1">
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
                            className="btn btn-sm btn-circle btn-ghost text-lg font-bold"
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

                  <Group title="Change it, just today">
                    {/* Swap right here: tap a suggestion, or type a name and Swap. */}
                    <form
                      className="flex flex-col gap-2 px-3 py-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        swap();
                      }}
                    >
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
                              (n) =>
                                n.toLowerCase() !== step.name.toLowerCase(),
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
                      {running && (
                        <p className="text-xs font-semibold text-base-content/55 dark:text-base-content/75 px-1">
                          The set going carries on as the new exercise.
                        </p>
                      )}
                    </form>
                    {step.swapped_from && (
                      <Row
                        icon="undo"
                        label={`Back to ${step.swapped_from}`}
                        onClick={then(() => onSwap(step.swapped_from!))}
                      />
                    )}
                    {onEdit && editDraft && (
                      <Row
                        icon="edit"
                        label="Edit exercise"
                        hint="Name, reps or hold, weight, rest"
                        onClick={() => setEditing(true)}
                        more
                      />
                    )}
                    {!running && (step.unilateral || step.sides_changed) && (
                      <Row
                        icon="sides"
                        label={
                          step.unilateral
                            ? "Both sides at once"
                            : "Back to one side at a time"
                        }
                        onClick={then(() => onSides(!step.unilateral))}
                      />
                    )}
                    {onAddAfter && (
                      <Row
                        icon="plus"
                        label="Add an exercise after this"
                        onClick={then(onAddAfter)}
                      />
                    )}
                    {running ? null : step.ended ? (
                      <Row
                        icon="play"
                        label="Pick back up"
                        onClick={then(() => onEnd(false))}
                      />
                    ) : (
                      !complete && (
                        <Row
                          icon="stop"
                          label="End early"
                          hint="Count only the sets done"
                          onClick={then(() => onEnd(true))}
                        />
                      )
                    )}
                    {onRemove && (
                      <Row
                        icon="minus"
                        label="Remove from today"
                        onClick={then(onRemove)}
                      />
                    )}
                  </Group>

                  {(rating || exerciseNotes) && (
                    <Group title="Notes and rating">
                      {rating && (
                        <RateExercise
                          compact
                          flat
                          key={step.name}
                          name={step.name}
                          rating={rating.value}
                          onRate={rating.onRate}
                        />
                      )}
                      {exerciseNotes &&
                        (noting ? (
                          <div className="flex flex-col gap-2 p-3">
                            <p className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75 px-1">
                              Note on {step.name}
                            </p>
                            <AddNoteForm
                              exercise={step.name}
                              regions={regions}
                              {...exerciseNotes}
                              onDone={(saved) =>
                                saved ? close() : setNoting(false)
                              }
                            />
                          </div>
                        ) : (
                          <Row
                            icon="note"
                            label="Add a note"
                            hint="Form cues, pain, anything to remember"
                            onClick={() => setNoting(true)}
                            more
                          />
                        ))}
                    </Group>
                  )}

                  {((onRemoveFromPlan && planDay) || onDislike) && (
                    <Group title="Your plan">
                      {onDislike && (
                        <Row
                          icon={step.disliked ? "heart" : "thumbDown"}
                          label={
                            step.disliked ? "Like it again" : "Don't like it"
                          }
                          hint={
                            step.disliked
                              ? "Keep it in the next plan"
                              : "Replace it in the next plan"
                          }
                          onClick={then(() => onDislike(!step.disliked))}
                        />
                      )}
                      {onRemoveFromPlan && planDay && (
                        <Row
                          icon="trash"
                          label={`Remove from every ${planDay}`}
                          onClick={then(onRemoveFromPlan)}
                          danger
                        />
                      )}
                    </Group>
                  )}

                  {sets.length > 0 && (
                    <Group title="Rest before each set">
                      <div className="flex flex-col gap-2 p-3">
                        {sets.map((s, i) => (
                          <RestField
                            key={s.id}
                            set={s}
                            label={labels[i]}
                            onRest={onRest}
                          />
                        ))}
                      </div>
                    </Group>
                  )}
                </>
              )}
            </div>
            <footer className="px-4 pt-2 pb-4 border-t border-base-content/8">
              <button
                type="button"
                className="btn btn-ghost rounded-full font-bold w-full bg-base-content/5"
                onClick={close}
                autoFocus
              >
                Done
              </button>
            </footer>
          </section>
        </div>
      )}
    </>
  );
}
