import { useMemo, useState } from "react";
import useDraft, { clearDraft } from "../../hooks/useDraft";
import AddPlanExercise from "./AddPlanExercise";
import SupersetTag from "./SupersetTag";
import type { Exercise } from "../../hooks/useExercises";
import type { Injury } from "../../hooks/useInjuries";
import type { PlannedExercise, WorkoutPlan } from "../../hooks/useWorkoutPlans";
import {
  dayLabel,
  describeTarget,
  moveExercise,
  supersetLetter,
} from "../../functions/planProgress";
import {
  backToBack,
  bestDay,
  dayLoad,
  estimateMinutes,
  GROUP_ORDER,
  groupName,
  injuryExercises,
  asPlanned,
  leaveSuperset,
  supersetWithNext,
  recoveryConflicts,
  suggestionsFor,
  trainedGroups,
  type Load,
  type Lookup,
} from "../../functions/planEditor";
import { nameKey } from "../../functions/exerciseName";
import { cardClass } from "../styles";

const accent =
  "text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]";
const quiet =
  "text-base-content/60 dark:text-base-content/80";
const smallButton =
  "btn btn-sm rounded-full font-bold bg-base-content/8 border-0 shadow-none";

const days = (list: number[]) =>
  list.map((d) => dayLabel(d)).join(" and ");

// Which muscle groups each day trains, as a grid of days, with two days in a
// row on the same group marked: that muscle gets no day to recover.
function RecoveryGrid({
  loads,
}: {
  loads: Map<string, Load>[];
}) {
  const conflicts = recoveryConflicts(loads);
  const clash = (group: string, day: number) =>
    conflicts.some((c) => c.group === group && c.days.includes(day));
  const groups = GROUP_ORDER.filter((g) => loads.some((l) => l.has(g)));
  return (
    <section className={cardClass} aria-label="Muscle recovery">
      <h3 className="text-lg font-bold">Muscle recovery</h3>
      <p className={`text-sm font-medium ${quiet}`}>
        Each muscle should get a day off before it's trained again. Days run
        in order, and Day 1 follows the last.
      </p>
      {groups.length === 0 ? (
        <p className={`mt-2 text-sm font-semibold ${quiet}`}>
          Add exercises to see which muscles each day trains.
        </p>
      ) : (
        <table className="mt-3 w-full table-fixed text-sm">
          <thead>
            <tr>
              <th className="w-24" />
              {loads.map((_, d) => (
                <th
                  key={d}
                  className={`pb-1 text-xs font-bold ${quiet}`}
                  scope="col"
                >
                  <span className="sr-only">Day </span>
                  {d + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <tr key={g}>
                <th
                  scope="row"
                  className="py-1 pr-2 text-left font-semibold truncate"
                >
                  {groupName(g)}
                </th>
                {loads.map((l, d) => {
                  const load = l.get(g);
                  const bad = load === "main" && clash(g, d);
                  return (
                    <td key={d} className="py-1 text-center">
                      <span
                        className={`inline-block rounded-full align-middle ${
                          load === "main"
                            ? `size-4 ${bad ? "bg-error ring-2 ring-error/30" : "bg-primary"}`
                            : load === "some"
                              ? "size-2.5 bg-primary/35 dark:bg-primary/55"
                              : "size-1.5 bg-base-content/15"
                        }`}
                        title={
                          load === "main"
                            ? `${dayLabel(d)} trains ${groupName(g).toLowerCase()}${bad ? " with no day off" : ""}`
                            : load === "some"
                              ? `${dayLabel(d)} works ${groupName(g).toLowerCase()} a little`
                              : `${dayLabel(d)} rests ${groupName(g).toLowerCase()}`
                        }
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className={`mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold ${quiet}`}>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-full bg-primary" /> Trained
        </span>
        <span className="flex items-center gap-1">
          <span className="size-2 rounded-full bg-primary/35 dark:bg-primary/55" />{" "}
          A little
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-full bg-error" /> No day off
        </span>
      </div>
      {groups.length > 0 &&
        (conflicts.length === 0 ? (
          <p className="mt-3 rounded-xl bg-success/12 px-3 py-2 text-sm font-semibold">
            Every muscle gets at least a day off between sessions.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-1 rounded-xl bg-error/10 px-3 py-2 text-sm font-semibold">
            {conflicts.map((c) => (
              <li key={`${c.group}${c.days.join()}`}>
                {groupName(c.group)} on {days(c.days)}, back to back. Move or
                swap one of them.
              </li>
            ))}
          </ul>
        ))}
    </section>
  );
}

export default function PlanEditor({
  plan,
  library,
  injuries,
  lookup,
  suggestions,
  onAdd,
  onReplace,
  onRemove,
  onMove,
  onMoveToDay,
  onReshape,
  onDone,
}: {
  plan: WorkoutPlan;
  library: Exercise[];
  injuries: Injury[];
  lookup: Lookup;
  // Exercise names for the name field, most recent first.
  suggestions: string[];
  onAdd: (session: number, exercise: PlannedExercise) => Promise<boolean>;
  onReplace: (
    session: number,
    index: number,
    exercise: PlannedExercise,
  ) => Promise<boolean>;
  onRemove: (session: number, index: number) => void;
  onMove: (session: number, index: number, direction: -1 | 1) => void;
  onMoveToDay: (session: number, index: number, to: number) => void;
  // A day's exercises regrouped into supersets; `from[i]` is where the
  // exercise now at i was, when any moved.
  onReshape: (
    session: number,
    exercises: PlannedExercise[],
    from?: number[],
  ) => void;
  onDone: () => void;
}) {
  const { sessions } = plan.plan;
  const scope = `plan-edit:${plan.id}`;
  // The day whose add form is open, and the suggestion it started from.
  const [adding, setAdding] = useDraft<number | null>(scope, "adding", null);
  const [pick, setPick] = useDraft<PlannedExercise | null>(scope, "pick", null);
  // The exercise being edited, as "day:index".
  const [editing, setEditing] = useDraft<string | null>(scope, "editing", null);
  // The exercise whose actions show.
  const [open, setOpen] = useState<string | null>(null);
  // The exercise whose day buttons show, to move it to another day.
  const [moving, setMoving] = useState<string | null>(null);

  const loads = useMemo(
    () => sessions.map((s) => dayLoad(s, lookup)),
    [sessions, lookup],
  );
  const healing = useMemo(
    () => injuryExercises(injuries, library),
    [injuries, library],
  );
  const dayOf = useMemo(() => {
    const map = new Map<string, number>();
    sessions.forEach((s, d) =>
      s.exercises.forEach((e) => {
        if (!map.has(nameKey(e.name))) map.set(nameKey(e.name), d);
      }),
    );
    return map;
  }, [sessions]);

  const addScope = `${scope}:add`;
  const startAdding = (day: number, exercise: PlannedExercise | null) => {
    clearDraft(addScope);
    setPick(exercise);
    setAdding(day);
    setEditing(null);
    setOpen(null);
  };
  const stopAdding = () => {
    setAdding(null);
    setPick(null);
  };

  // A warning for an exercise on `day` whose main muscle is trained the day
  // before or after too. `skip` leaves out an exercise's own day.
  const recoveryHint = (name: string, day: number) => {
    const main = trainedGroups(name, lookup)[0];
    if (!main) return null;
    const near = backToBack(day, main, loads);
    return near.length > 0
      ? `${groupName(main)} is trained on ${days(near)} too, with no day off`
      : null;
  };
  const repeatHint = (name: string, day: number) => {
    const other = dayOf.get(nameKey(name));
    return other !== undefined && other !== day
      ? `Already on ${dayLabel(other)}`
      : null;
  };

  return (
    <div className="flex flex-col gap-3">
      <section className={cardClass}>
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <p className={`text-xs font-semibold tracking-wide ${quiet}`}>
              Editing
            </p>
            <h2 className="text-xl font-extrabold tracking-tight">
              {plan.plan.title}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm rounded-full font-bold"
            onClick={onDone}
          >
            Done
          </button>
        </div>
        <p className={`mt-1 text-sm font-medium ${quiet}`}>
          Tap an exercise to change, move or remove it. Changes save right
          away.
        </p>
      </section>

      <RecoveryGrid loads={loads} />

      {healing.length > 0 && (
        <section className={cardClass} aria-label="For your injuries">
          <h3 className="text-lg font-bold">For your injuries</h3>
          <div className="mt-1 flex flex-col gap-3">
            {healing.map(({ injury, label, pain, exercises }) => (
              <div key={injury.id}>
                <p className="font-bold">
                  {label}
                  {injury.name && (
                    <span className={`font-semibold ${quiet}`}>
                      {" "}
                      · {injury.name}
                    </span>
                  )}
                  {pain !== null && (
                    <span className={`font-semibold ${quiet}`}>
                      {" "}
                      · pain {pain}/10
                    </span>
                  )}
                </p>
                {exercises.length === 0 ? (
                  <p className={`text-sm font-medium ${quiet}`}>
                    No rehab exercises in the library for this yet.
                  </p>
                ) : (
                  <ul className="mt-1 flex flex-col">
                    {exercises.slice(0, 4).map((e) => {
                      const day = dayOf.get(nameKey(e.name));
                      const best = bestDay(e.name, sessions, lookup);
                      return (
                        <li
                          key={e.id}
                          className="flex items-center gap-2 py-1"
                        >
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold leading-snug">
                              {e.name}
                            </p>
                            {e.dosage && (
                              <p className={`text-xs font-semibold ${quiet}`}>
                                {e.dosage}
                              </p>
                            )}
                          </div>
                          {day !== undefined ? (
                            <span className={`text-sm font-bold ${quiet}`}>
                              On {dayLabel(day)}
                            </span>
                          ) : (
                            <button
                              type="button"
                              className={`${smallButton} ${accent}`}
                              onClick={() => startAdding(best, asPlanned(e))}
                              aria-label={`Add ${e.name} to ${dayLabel(best)}`}
                            >
                              + {dayLabel(best)}
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {sessions.map((s, i) => {
        const minutes = estimateMinutes(s.exercises, lookup);
        const long = minutes > plan.minutes_per_session + 5;
        return (
          <section key={i} className={cardClass} aria-label={dayLabel(i)}>
            <p className={`text-xs font-semibold tracking-wide ${quiet}`}>
              {dayLabel(i)} ·{" "}
              <span className={long ? "text-warning font-bold" : ""}>
                about {minutes} min
              </span>
              {long && ` (aim for ${plan.minutes_per_session})`}
            </p>
            <h3 className="text-lg font-bold leading-snug">{s.focus}</h3>
            <ol className="mt-1 flex flex-col divide-y divide-base-content/8">
              {s.exercises.map((e, j) => {
                const key = `${i}:${j}`;
                const groups = trainedGroups(e.name, lookup);
                const warn = recoveryHint(e.name, i);
                const repeat = repeatHint(e.name, i);
                const letter = supersetLetter(e);
                if (editing === key)
                  return (
                    <li key={key} className="py-2">
                      <AddPlanExercise
                        submitLabel="Save"
                        draft={`${scope}:edit:${key}`}
                        initial={e}
                        suggestions={suggestions}
                        nameHint={(name) => (
                          <Hint
                            text={
                              name && nameKey(name) !== nameKey(e.name)
                                ? repeatHint(name, i) ?? recoveryHint(name, i)
                                : null
                            }
                          />
                        )}
                        onAdd={(changed) => onReplace(i, j, changed)}
                        onCancel={() => setEditing(null)}
                      />
                    </li>
                  );
                return (
                  <li key={key} className="py-2">
                    <button
                      type="button"
                      className="flex w-full items-start gap-2 text-left cursor-pointer"
                      onClick={() => setOpen(open === key ? null : key)}
                      aria-expanded={open === key}
                    >
                      {letter && <SupersetTag letter={letter} />}
                      <div className="flex-1 min-w-0">
                        <p className="font-bold">{e.name}</p>
                        <p
                          className={`text-sm font-semibold tabular-nums ${quiet}`}
                        >
                          {describeTarget(e)}
                          {groups.length > 0 && (
                            <>
                              {" · "}
                              <span className="text-base-content dark:text-base-content">
                                {groupName(groups[0])}
                              </span>
                              {groups.slice(1).map((g) => `, ${groupName(g)}`)}
                            </>
                          )}
                        </p>
                        <Hint text={warn} />
                        <Hint text={repeat} />
                      </div>
                      <span className={`self-center text-lg ${quiet}`} aria-hidden>
                        {open === key ? "▴" : "▾"}
                      </span>
                    </button>
                    {open === key && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 animate-expand-in">
                        {([-1, 1] as const).map((direction) => (
                          <button
                            key={direction}
                            type="button"
                            className={`${smallButton} btn-circle text-base`}
                            onClick={() => {
                              onMove(i, j, direction);
                              const moved = moveExercise(
                                s.exercises,
                                j,
                                direction,
                              );
                              if (moved)
                                setOpen(`${i}:${moved.from.indexOf(j)}`);
                            }}
                            disabled={
                              moveExercise(s.exercises, j, direction) === null
                            }
                            aria-label={`Move ${e.name} ${direction < 0 ? "up" : "down"}`}
                          >
                            {direction < 0 ? "↑" : "↓"}
                          </button>
                        ))}
                        <button
                          type="button"
                          className={smallButton}
                          onClick={() => {
                            clearDraft(`${scope}:edit:${key}`);
                            setEditing(key);
                            setAdding(null);
                            setOpen(null);
                          }}
                        >
                          Edit
                        </button>
                        {j + 1 < s.exercises.length &&
                          (!letter ||
                            supersetLetter(s.exercises[j + 1]) !== letter) && (
                            <button
                              type="button"
                              className={smallButton}
                              onClick={() => {
                                setOpen(null);
                                onReshape(i, supersetWithNext(s.exercises, j));
                              }}
                            >
                              Superset with next
                            </button>
                          )}
                        {letter && (
                          <button
                            type="button"
                            className={smallButton}
                            onClick={() => {
                              setOpen(null);
                              const left = leaveSuperset(s.exercises, j);
                              onReshape(i, left.exercises, left.from);
                            }}
                          >
                            Leave superset
                          </button>
                        )}
                        {sessions.length > 1 && (
                          <button
                            type="button"
                            className={`${smallButton} ${moving === key ? "bg-base-content/15" : ""}`}
                            onClick={() =>
                              setMoving(moving === key ? null : key)
                            }
                            aria-expanded={moving === key}
                          >
                            Move to day
                          </button>
                        )}
                        <button
                          type="button"
                          className={`${smallButton} text-error ml-auto`}
                          onClick={() => {
                            setOpen(null);
                            onRemove(i, j);
                          }}
                        >
                          Remove
                        </button>
                        {moving === key && (
                          <div
                            className="mt-1 grid w-full grid-cols-3 gap-1.5"
                            role="group"
                            aria-label={`Move ${e.name} to another day`}
                          >
                            {sessions.map((_, d) => {
                              if (d === i) return null;
                              const main = groups[0];
                              const clash =
                                !!main &&
                                backToBack(d, main, loads).some((n) => n !== i);
                              return (
                                <button
                                  key={d}
                                  type="button"
                                  className="rounded-xl bg-base-content/8 px-2 py-1.5 text-center transition active:scale-95"
                                  onClick={() => {
                                    setOpen(null);
                                    setMoving(null);
                                    onMoveToDay(i, j, d);
                                  }}
                                >
                                  <span className="block text-sm font-bold">
                                    {dayLabel(d)}
                                  </span>
                                  {main && (
                                    <span
                                      className={`block text-xs font-semibold ${
                                        clash
                                          ? "text-warning-content dark:text-warning"
                                          : quiet
                                      }`}
                                    >
                                      {clash ? "No day off" : "Rested"}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            {adding === i ? (
              <div className="mt-2">
                <AddPlanExercise
                  key={pick?.name ?? ""}
                  submitLabel={`Add to ${dayLabel(i)}`}
                  draft={addScope}
                  initial={pick ?? undefined}
                  suggestions={suggestions}
                  above={
                    <Suggestions
                      list={suggestionsFor(
                        i,
                        sessions,
                        library,
                        injuries,
                        lookup,
                      )}
                      picked={pick?.name}
                      onPick={(e) => startAdding(i, e)}
                    />
                  }
                  nameHint={(name) => (
                    <Hint
                      text={name ? repeatHint(name, i) ?? recoveryHint(name, i) : null}
                    />
                  )}
                  onAdd={async (exercise) => {
                    const ok = await onAdd(i, exercise);
                    if (ok) setPick(null);
                    return ok;
                  }}
                  onCancel={stopAdding}
                />
              </div>
            ) : (
              <button
                type="button"
                className={`btn btn-ghost btn-sm rounded-full font-bold -mx-2 mt-1 ${accent}`}
                onClick={() => startAdding(i, null)}
              >
                + Add exercise
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

function Hint({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p className="mt-0.5 flex items-start gap-1 text-sm font-semibold text-warning-content dark:text-warning">
      <span aria-hidden>⚠</span>
      <span>{text}</span>
    </p>
  );
}

// Exercises that fit this day, as buttons that fill in the form.
function Suggestions({
  list,
  picked,
  onPick,
}: {
  list: ReturnType<typeof suggestionsFor>;
  picked?: string;
  onPick: (exercise: PlannedExercise) => void;
}) {
  if (list.length === 0) return null;
  return (
    <div>
      <p className={`text-xs font-bold tracking-wide ${quiet}`}>
        Suggested for this day
      </p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {list.map((s) => (
          <button
            key={s.name}
            type="button"
            aria-pressed={picked === s.name}
            className={`rounded-xl px-3 py-1.5 text-left transition active:scale-95 ${
              picked === s.name
                ? "bg-primary text-primary-content"
                : "bg-base-content/8"
            }`}
            onClick={() => onPick(s.exercise)}
          >
            <span className="block text-sm font-bold leading-tight">
              {s.name}
            </span>
            <span
              className={`block text-xs font-semibold ${
                picked === s.name
                  ? "opacity-80"
                  : s.for_injury
                    ? accent
                    : quiet
              }`}
            >
              {s.reason}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
