import { useEffect, useRef, useState } from "react";
import type { SetInput, Workout, WorkoutSet } from "../../hooks/useWorkouts";
import { elapsedSeconds } from "../../hooks/useWorkouts";
import {
  formatClock,
  formatDuration,
  parseClock,
} from "../../functions/formatDuration";
import useDragAdjust from "../../hooks/useDragAdjust";
import { unitFieldClass, unitInputClass } from "./SetForm";
import SetList from "./SetList";
import useDraft from "../../hooks/useDraft";
import { fieldClass } from "../styles";
import {
  bodyPartLabel,
  bodyPartScores,
  scoreLevel,
} from "../../functions/bodyPartScores";
import {
  WEIGHT_UNIT,
  groupSets,
  restVsActive,
  setCount as countSets,
  totalVolume,
} from "../../functions/workoutSets";
import type { Supersets } from "../../functions/supersets";
import { nameKey } from "../../functions/exerciseName";

function formatDay(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  });
  const time = d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
  return `${day} · ${time}`;
}

// "A", "B", … for each superset, keyed by lowercased exercise name.
function supersetLetters(groups: Supersets) {
  const tags = new Map<string, string>();
  groups.forEach((g, i) =>
    g.forEach((name) => tags.set(nameKey(name), String.fromCharCode(65 + i))),
  );
  return tags;
}

// How much of the workout was doing sets and how much was rest, as one bar
// split in two with the times under it.
function RestActiveBar({ active, rest }: { active: number; rest: number }) {
  const total = active + rest;
  const pct = (n: number) => Math.round((n / total) * 100);
  return (
    <div
      className="mt-2"
      aria-label={`Active ${formatDuration(active)}, rest ${formatDuration(rest)}`}
    >
      <div
        className="flex h-1.5 rounded-full overflow-hidden bg-base-content/12 dark:bg-base-content/20"
        aria-hidden="true"
      >
        <div
          className="bg-primary dark:bg-[color-mix(in_oklab,var(--color-primary),white_35%)]"
          style={{ width: `${(active / total) * 100}%` }}
        />
      </div>
      <p
        className="mt-1 flex justify-between gap-3 text-xs font-semibold tabular-nums"
        aria-hidden="true"
      >
        <span className="text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]">
          Active {formatDuration(active)} · {pct(active)}%
        </span>
        <span className="text-base-content/55 dark:text-base-content/75">
          Rest {formatDuration(rest)} · {100 - pct(active)}%
        </span>
      </p>
    </div>
  );
}

// Five bars filled by how hard a body part was hit, then the score itself
// (sets, where a set of a secondary body part counts half).
function ScoreMeter({ score }: { score: number }) {
  const level = scoreLevel(score);
  const shown = Number.isInteger(score) ? score : score.toFixed(1);
  return (
    <span
      className="shrink-0 flex items-center gap-1.5"
      aria-label={`${shown} sets, ${level} of 5`}
    >
      <span className="flex gap-0.5" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className={`h-2.5 w-1.5 rounded-full ${i <= level ? "bg-primary dark:bg-[color-mix(in_oklab,var(--color-primary),white_35%)]" : "bg-base-content/12 dark:bg-base-content/20"}`}
          />
        ))}
      </span>
      <span
        className="w-6 text-right text-xs font-semibold tabular-nums text-base-content/55 dark:text-base-content/75"
        aria-hidden="true"
      >
        {shown}
      </span>
    </span>
  );
}

interface WorkoutHistoryCardProps {
  workout: Workout;
  // The plan day this workout followed, like "Day 2 · Upper body".
  planDay?: string;
  // The supersets this workout used, from the workout or its plan.
  supersets?: Supersets;
  // The body parts an exercise works, main one first.
  bodyPartsOf?: (exerciseName: string) => string[];
  suggestions?: string[];
  isUnilateral?: (exercise: string) => boolean;
  onUpdateSet?: (set: WorkoutSet, changes: SetInput) => void;
  onSplitSet?: (set: WorkoutSet) => void;
  onRemoveSets?: (sets: WorkoutSet[]) => void;
  // Picks the workout back up, for one ended before it was done.
  onContinue?: () => void;
  // Sets how long the workout took, in seconds.
  onElapsedChange?: (seconds: number) => void;
  // Saves new notes for the workout; resolves false when it didn't save.
  onNotesChange?: (notes: string) => Promise<boolean>;
  // Opens the form for a logged activity like yoga.
  onEdit?: () => void;
  onDelete: () => void;
}

// Notes on a finished workout: shown, with a button to write or change them.
function WorkoutNotes({
  workoutId,
  notes,
  onSave,
}: {
  workoutId: string;
  notes: string | null;
  onSave?: (notes: string) => Promise<boolean>;
}) {
  const [text, setText] = useDraft(
    `workout-notes:${workoutId}`,
    "text",
    notes ?? "",
  );
  const [editing, setEditing] = useState(text !== (notes ?? ""));
  const [busy, setBusy] = useState(false);
  const shown =
    "whitespace-pre-wrap text-sm font-medium text-base-content/90 dark:text-[color-mix(in_oklab,var(--color-base-content),white_45%)]";

  if (!onSave) return notes ? <p className={shown}>{notes}</p> : null;

  if (!editing)
    return notes ? (
      <div className="flex items-start gap-2">
        <p className={`flex-1 min-w-0 ${shown}`}>{notes}</p>
        <button
          type="button"
          className="btn btn-xs btn-ghost rounded-full font-bold -mt-0.5"
          onClick={() => setEditing(true)}
        >
          Edit notes
        </button>
      </div>
    ) : (
      <button
        type="button"
        className="btn btn-sm btn-ghost rounded-full font-bold self-start -ml-2"
        onClick={() => setEditing(true)}
      >
        + Add notes
      </button>
    );

  const cancel = () => {
    setText(notes ?? "");
    setEditing(false);
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await onSave(text);
        setBusy(false);
        if (ok) {
          setText(text.trim());
          setEditing(false);
        }
      }}
    >
      <textarea
        className={`${fieldClass} text-sm min-h-20 resize-y`}
        aria-label="Workout notes"
        placeholder="How did it go?"
        value={text}
        autoFocus
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-sm btn-ghost rounded-full font-bold"
          onClick={cancel}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-sm btn-primary rounded-full font-bold"
          disabled={busy || text.trim() === (notes ?? "")}
        >
          Save notes
        </button>
      </div>
    </form>
  );
}

// How long the workout took, typed or dragged on a wheel a minute at a
// time, saved shortly after it stops changing.
function WorkoutTimeField({
  seconds,
  onChange,
}: {
  seconds: number;
  onChange: (seconds: number) => void;
}) {
  const [text, setText] = useState(formatClock(seconds));
  const drag = useDragAdjust({
    value: text,
    onChange: setText,
    label: "Workout time",
    min: 0,
    parse: (t) => {
      const s = parseClock(t);
      return s === null ? null : Math.floor(s / 60);
    },
    format: (m) => formatClock(m * 60),
  });
  const parsed = parseClock(text);
  const invalid = parsed === null;
  // The card's handler is made fresh on each render; the latest one saves.
  const save = useRef(onChange);
  useEffect(() => {
    save.current = onChange;
  });
  useEffect(() => {
    if (parsed === null || parsed === seconds) return;
    const id = setTimeout(() => save.current(parsed), 800);
    return () => clearTimeout(id);
  }, [parsed, seconds]);

  return (
    <div className="flex items-center gap-3">
      <span className="shrink-0 text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75">
        Workout time
      </span>
      <label
        className={`${unitFieldClass} max-w-40 ${invalid ? "ring-2 ring-error" : ""}`}
        {...drag.bind}
      >
        <input
          className={unitInputClass}
          inputMode="numeric"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Workout time, as minutes:seconds or hours:minutes:seconds"
        />
      </label>
      {drag.picker}
    </div>
  );
}

export default function WorkoutHistoryCard({
  workout,
  planDay,
  supersets = [],
  bodyPartsOf = () => [],
  suggestions,
  isUnilateral,
  onUpdateSet,
  onSplitSet,
  onRemoveSets,
  onContinue,
  onElapsedChange,
  onNotesChange,
  onEdit,
  onDelete,
}: WorkoutHistoryCardProps) {
  // A workout without sets, like yoga: what it was stands in for the sets.
  const activity = workout.activity;
  const [open, setOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const groups = groupSets(workout.workout_sets);
  const setCount = groups.reduce((n, g) => n + countSets(g.sets), 0);
  const volume = totalVolume(workout.workout_sets);
  const tags = supersetLetters(supersets);
  const parts = bodyPartScores(workout.workout_sets, bodyPartsOf);
  const split = activity
    ? null
    : restVsActive(elapsedSeconds(workout), workout.workout_sets);
  const muted = "text-base-content/55 dark:text-base-content/75";

  return (
    <div className="rounded-2xl bg-base-content/5 dark:bg-base-content/9 animate-entry-in">
      <button
        type="button"
        className="w-full text-left px-4 py-3 sm:px-5 cursor-pointer"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <div className="flex items-center gap-2">
          <p className="flex-1 min-w-0 truncate text-sm">
            <time dateTime={workout.started_at} className="font-bold">
              {formatDay(workout.started_at)}
            </time>
            <span className={`font-semibold tabular-nums ${muted}`}>
              {" "}
              · {formatDuration(elapsedSeconds(workout))}
              {!activity && ` · ${setCount} ${setCount === 1 ? "set" : "sets"}`}
            </span>
          </p>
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
            className={`shrink-0 text-base-content/40 dark:text-base-content/70 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </div>
        {activity && (
          <p className="mt-0.5 truncate text-sm font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]">
            {activity}
          </p>
        )}
        {planDay && (
          <p className="mt-0.5 truncate text-sm font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]">
            {planDay}
          </p>
        )}
        {split && <RestActiveBar {...split} />}
        {!open && parts.length > 0 && (
          <ul
            className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm"
            aria-label="Body parts worked"
          >
            {parts.map(({ part, score, seconds }) => (
              <li key={part} className="flex items-center gap-2 min-w-0">
                <span className="flex-1 min-w-0 truncate font-semibold text-base-content/85 dark:text-[color-mix(in_oklab,var(--color-base-content),white_30%)]">
                  {bodyPartLabel(part)}
                </span>
                {seconds !== undefined ? (
                  <span
                    className={`shrink-0 text-xs font-semibold tabular-nums ${muted}`}
                  >
                    {seconds > 0
                      ? formatDuration(seconds)
                      : `${score} ${score === 1 ? "set" : "sets"}`}
                  </span>
                ) : (
                  <ScoreMeter score={score} />
                )}
              </li>
            ))}
          </ul>
        )}
        {!open && workout.notes && (
          <p className={`mt-1.5 text-sm font-medium truncate ${muted}`}>
            {workout.notes}
          </p>
        )}
      </button>

      {onContinue && (
        <div className="px-4 pb-3 sm:px-5 -mt-1">
          <button
            type="button"
            className="btn btn-sm btn-outline btn-primary rounded-full font-bold"
            onClick={onContinue}
          >
            Continue workout
          </button>
        </div>
      )}

      {open && (
        <div className="px-4 pb-3 sm:px-5 flex flex-col gap-3 animate-expand-in">
          <WorkoutNotes
            workoutId={workout.id}
            notes={workout.notes}
            onSave={onNotesChange}
          />
          {onElapsedChange && !activity && (
            <WorkoutTimeField
              key={workout.ended_at}
              seconds={elapsedSeconds(workout)}
              onChange={onElapsedChange}
            />
          )}
          {activity ? null : setCount > 0 ? (
            <SetList
              sets={workout.workout_sets}
              suggestions={suggestions}
              onUpdate={onUpdateSet}
              onSplit={onSplitSet}
              onRemove={onRemoveSets}
              isUnilateral={isUnilateral}
              dense
              editRest
              supersetTags={tags}
              bodyPartsOf={bodyPartsOf}
            />
          ) : (
            <p className="text-sm font-medium text-base-content/55 dark:text-base-content/75">
              No sets logged.
            </p>
          )}
          <div className="flex items-center justify-end gap-2 -mb-1">
            {volume > 0 && (
              <p
                className={`mr-auto text-xs font-semibold tabular-nums ${muted}`}
              >
                {Math.round(volume).toLocaleString("en-US")} {WEIGHT_UNIT} total
                volume
              </p>
            )}
            {activity && onEdit && !confirmDelete && (
              <button
                type="button"
                className="btn btn-sm btn-ghost rounded-full font-bold mr-auto"
                onClick={onEdit}
              >
                Edit
              </button>
            )}
            {confirmDelete ? (
              <>
                <button
                  type="button"
                  className="btn btn-sm btn-ghost rounded-full font-bold"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-error rounded-full font-bold"
                  onClick={onDelete}
                >
                  Delete workout
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-sm btn-ghost rounded-full font-semibold text-base-content/55 dark:text-base-content/75"
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
