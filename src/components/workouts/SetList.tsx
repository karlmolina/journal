import { useState } from "react";
import { createPortal } from "react-dom";
import useDraft, { clearDraft } from "../../hooks/useDraft";
import { Link } from "react-router-dom";
import type { SetInput, WorkoutSet } from "../../hooks/useWorkouts";
import {
  describeSet,
  describeSetShort,
  groupSets,
  setLabels,
  summarizeSets,
} from "../../functions/workoutSets";
import { formatClock } from "../../functions/formatDuration";
import SetForm from "./SetForm";
import SupersetTag from "./SupersetTag";
import { bodyPartLabel, groupRegions } from "../../functions/bodyPartScores";
import { nameKey } from "../../functions/exerciseName";

// The rest timed before a set, shown after what was done.
function RestNote({
  seconds,
  dense,
}: {
  seconds: number | null;
  dense?: boolean;
}) {
  if (seconds == null) return null;
  if (dense)
    return (
      <span className="shrink-0 text-xs font-semibold text-base-content/55 dark:text-base-content/75">
        rest {formatClock(seconds)}
      </span>
    );
  return (
    <span className="ml-2 text-xs font-semibold text-base-content/50 dark:text-base-content/75">
      after {formatClock(seconds)} rest
    </span>
  );
}

interface SetListProps {
  sets: WorkoutSet[];
  // Exercise names for the edit form.
  suggestions?: string[];
  onUpdate?: (set: WorkoutSet, changes: SetInput) => void;
  // Deletes one set, or all of an exercise's sets in this workout.
  onRemove?: (sets: WorkoutSet[]) => void;
  // Turns a set into two, halving its time.
  onSplit?: (set: WorkoutSet) => void;
  // Whether an exercise is done one side at a time, for the edit form.
  isUnilateral?: (exercise: string) => boolean;
  // Whether an exercise is a hold (timed in the plan), so its edit form has
  // no reps. Without it, a timed set with no reps counts as one.
  isHold?: (exercise: string) => boolean;
  // Tighter rows for past workouts: a summary beside each exercise and one
  // short line per set ("1 L  10 × 45 lb  0:42  rest 1:30").
  dense?: boolean;
  // Superset letters by lowercased exercise name, for the dense header.
  supersetTags?: Map<string, string>;
  // The body parts an exercise works, main one first, shown under its name
  // in the dense header so it lines up with the workout's body-part summary.
  bodyPartsOf?: (exerciseName: string) => string[];
  // The latest exercise on top and its latest set first, for a workout in
  // progress. Set numbers still count up from the first set.
  newestFirst?: boolean;
  // The sets of one exercise in a card that already names it.
  hideNames?: boolean;
  // The edit form also fixes the rest before the set, in finished workouts
  // (a running one does that from the exercise's Options).
  editRest?: boolean;
}

// The edit form for a finished set, over the page. Portaled to the body so a
// card's animation transform can't trap the fixed overlay inside the card.
function SetEditModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 dark:bg-black/70 animate-fade-in p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={`Edit ${title}`}
        className="w-full max-w-md max-h-[88svh] overflow-y-auto overscroll-contain rounded-3xl bg-base-100 dark:bg-base-200 p-4 flex flex-col gap-3 shadow-xl ring-1 ring-base-content/10 animate-pop-in"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <header className="flex items-start gap-3">
          <p className="min-w-0 flex-1 text-lg font-extrabold tracking-tight leading-tight break-words first-letter:uppercase">
            {title}
          </p>
          <button
            type="button"
            className="btn btn-sm btn-circle bg-base-content/8 border-0 shadow-none -mr-1"
            onClick={onClose}
            aria-label="Close"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </header>
        {children}
      </section>
    </div>,
    document.body,
  );
}

// What a set did, in the dense row: the load, then its time when it has one.
function DenseSet({ set }: { set: WorkoutSet }) {
  const load = describeSetShort(set);
  const timed =
    (set.reps !== null || set.weight !== null) && set.duration_seconds !== null;
  return (
    <span className="flex-1 min-w-0 truncate">
      {load}
      {timed && (
        <span className="text-base-content/55 dark:text-base-content/75">
          {" "}
          · {formatClock(set.duration_seconds!)}
        </span>
      )}
    </span>
  );
}

export default function SetList({
  sets,
  suggestions = [],
  onUpdate,
  onRemove,
  onSplit,
  isUnilateral,
  isHold,
  dense = false,
  supersetTags,
  bodyPartsOf,
  newestFirst = false,
  hideNames = false,
  editRest = false,
}: SetListProps) {
  // An open edit stays open through a refresh, with its unsaved changes.
  const [editingId, setEditingId] = useDraft<string | null>(
    "set-edit",
    "id",
    null,
  );
  // Sets that turn up after the list is on screen ease in, like a set just
  // finished joining the ones before it; those already there don't.
  const [seen, setSeen] = useState(() => new Set(sets.map((s) => s.id)));
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const added = sets.filter((s) => !seen.has(s.id)).map((s) => s.id);
  if (added.length > 0) {
    setSeen(new Set([...seen, ...added]));
    setFresh(new Set([...fresh, ...added]));
  }
  const groups = groupSets(sets).map(({ name, sets }) => ({
    name,
    sets,
    labels: setLabels(sets, dense),
  }));
  if (newestFirst) {
    const order = new Map(sets.map((s, i) => [s.id, i]));
    const latest = (g: { sets: WorkoutSet[] }) => order.get(g.sets.at(-1)!.id)!;
    groups.sort((a, b) => latest(b) - latest(a));
    for (const g of groups) {
      g.sets = [...g.sets].reverse();
      g.labels = [...g.labels].reverse();
    }
  }

  return (
    <div className={`flex flex-col empty:hidden ${dense ? "gap-3" : "gap-4"}`}>
      {groups.map(({ name, sets, labels }) => {
        const tag = supersetTags?.get(nameKey(name));
        // The library entry, so you can see or change what it works.
        const exerciseId = sets.find((s) => s.exercise_id)?.exercise_id;
        // Unknown exercises count as "Other" in the summary, so say so here.
        const found = dense && bodyPartsOf ? bodyPartsOf(name) : [];
        const parts =
          found.length > 0 ? found : dense && bodyPartsOf ? ["other"] : [];
        // Muscle groups, each with the specific body parts behind it unless
        // they just repeat the group's name.
        const groups = groupRegions(parts).map(({ group, regions }) => {
          const label = bodyPartLabel(group);
          const stem = (l: string) => l.toLowerCase().replace(/s$/, "");
          const detail = regions
            .map(bodyPartLabel)
            .filter((l) => stem(l) !== stem(label));
          return { label, detail };
        });
        const editingIndex = sets.findIndex((s) => s.id === editingId);
        const editingSet = editingIndex >= 0 ? sets[editingIndex] : null;
        const editingLabel = editingSet
          ? labels[editingIndex].replace(/^Set/, "set")
          : "";
        return (
          <div key={name}>
            {dense ? (
              <div className="flex items-baseline gap-2">
                {tag && <SupersetTag letter={tag} />}
                <p className="flex-1 min-w-0 truncate text-sm font-bold">
                  {exerciseId ? (
                    <Link
                      to={`/workouts/library/${exerciseId}`}
                      className="underline decoration-base-content/25 underline-offset-2 hover:decoration-current"
                    >
                      {name}
                    </Link>
                  ) : (
                    name
                  )}
                </p>
                <span className="shrink-0 text-xs font-semibold tabular-nums text-base-content/55 dark:text-base-content/75">
                  {summarizeSets(sets)}
                </span>
              </div>
            ) : (
              !hideNames && <p className="font-bold">{name}</p>
            )}
            {groups.length > 0 && (
              <ul
                className="mt-1 flex flex-wrap gap-1"
                aria-label={`Works ${groups
                  .map((g) =>
                    g.detail.length > 0
                      ? `${g.label} (${g.detail.join(", ")})`
                      : g.label,
                  )
                  .join(", ")}`}
              >
                {groups.map((g, i) => (
                  <li
                    key={g.label}
                    aria-hidden="true"
                    className={`rounded-md px-1.5 text-[11px] leading-[18px] ${i === 0 ? "bg-primary/12 text-primary dark:bg-primary/25 dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]" : "bg-base-content/8 text-base-content/65 dark:bg-base-content/12 dark:text-base-content/80"}`}
                  >
                    <span className="font-bold">{g.label}</span>
                    {g.detail.length > 0 && (
                      <span className="font-medium opacity-80">
                        {" "}
                        · {g.detail.join(", ").toLowerCase()}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <ol className={`flex flex-col ${dense ? "mt-0.5" : "mt-1"}`}>
              {sets.map((set, i) => (
                <li
                  key={set.id}
                  onAnimationEnd={() => {
                    if (!fresh.has(set.id)) return;
                    const rest = new Set(fresh);
                    rest.delete(set.id);
                    setFresh(rest);
                  }}
                  className={`${fresh.has(set.id) ? "animate-expand-in " : ""}flex items-center font-medium text-base-content/80 dark:text-[color-mix(in_oklab,var(--color-base-content),white_30%)] ${dense ? "gap-2 min-h-6 text-sm" : "gap-3 min-h-8"}`}
                >
                  <span
                    className={`shrink-0 text-xs font-semibold tracking-wide text-base-content/50 dark:text-base-content/75 ${dense ? "w-8 tabular-nums" : "w-22"}`}
                    aria-label={dense ? labels[i] : undefined}
                  >
                    {dense ? labels[i].replace("Set ", "") : labels[i]}
                  </span>
                  {dense ? (
                    <button
                      type="button"
                      className="flex-1 min-w-0 flex items-center gap-3 text-left tabular-nums cursor-pointer hover:text-base-content dark:hover:text-base-content disabled:cursor-default"
                      disabled={!onUpdate}
                      onClick={() => setEditingId(set.id)}
                      aria-label={
                        onUpdate &&
                        `Edit ${labels[i].toLowerCase()} of ${name}: ${describeSet(set)}`
                      }
                    >
                      <DenseSet set={set} />
                      <RestNote seconds={set.rest_seconds} dense />
                    </button>
                  ) : onUpdate ? (
                    <button
                      type="button"
                      className="flex-1 text-left tabular-nums cursor-pointer hover:text-base-content dark:hover:text-base-content"
                      onClick={() => setEditingId(set.id)}
                      aria-label={`Edit ${labels[i].toLowerCase()} of ${name}: ${describeSet(set)}`}
                    >
                      {describeSet(set)}
                      <RestNote seconds={set.rest_seconds} />
                    </button>
                  ) : (
                    <span className="flex-1 tabular-nums">
                      {describeSet(set)}
                      <RestNote seconds={set.rest_seconds} />
                    </span>
                  )}
                </li>
              ))}
            </ol>
            {editingSet && onUpdate && (
              <SetEditModal
                title={`${editingLabel} of ${name}`}
                onClose={() => {
                  clearDraft(`set:${editingSet.id}`);
                  setEditingId(null);
                }}
              >
                <SetForm
                  suggestions={suggestions}
                  initial={editingSet}
                  draft={`set:${editingSet.id}`}
                  rest={editRest}
                  isUnilateral={isUnilateral}
                  hold={
                    isHold
                      ? isHold(editingSet.exercise_name)
                      : editingSet.duration_seconds != null &&
                        editingSet.reps == null
                  }
                  onSplit={
                    onSplit &&
                    (() => {
                      onSplit(editingSet);
                      setEditingId(null);
                    })
                  }
                  onDelete={
                    onRemove &&
                    (() => {
                      onRemove([editingSet]);
                      setEditingId(null);
                    })
                  }
                  onDeleteExercise={
                    onRemove && sets.length > 1
                      ? {
                          label: `Delete ${name} (all ${sets.length} sets)`,
                          run: () => {
                            onRemove(sets);
                            setEditingId(null);
                          },
                        }
                      : undefined
                  }
                  submitLabel="Save"
                  onCancel={() => setEditingId(null)}
                  onAdd={(changes) => {
                    onUpdate(editingSet, changes);
                    setEditingId(null);
                  }}
                />
              </SetEditModal>
            )}
          </div>
        );
      })}
    </div>
  );
}
