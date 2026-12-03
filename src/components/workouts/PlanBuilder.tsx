import { useMemo, useState } from "react";
import useDraft, { clearDraft } from "../../hooks/useDraft";
import ExerciseInput from "./ExerciseInput";
import { RecoveryGrid } from "./PlanEditor";
import type { Exercise } from "../../hooks/useExercises";
import type { Injury } from "../../hooks/useInjuries";
import type {
  PlannedExercise,
  PlannedSession,
} from "../../hooks/useWorkoutPlans";
import { dayLabel } from "../../functions/planProgress";
import {
  dayLoad,
  groupCounts,
  groupName,
  injuryCoverage,
  injuryExercises,
  sessionsFrom,
  spreadAcrossDays,
  trainedGroups,
  type Lookup,
} from "../../functions/planEditor";
import { nameKey } from "../../functions/exerciseName";
import { boldFieldClass, cardClass } from "../styles";

const accent =
  "text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]";
const quiet = "text-base-content/60 dark:text-base-content/80";
const smallButton =
  "btn btn-sm rounded-full font-bold bg-base-content/8 border-0 shadow-none";

export const MAX_DAYS = 7;

// Build a plan by picking exercises, no sets or reps: see how they spread
// over your injuries and muscles, then spread them over the days so no
// muscle is trained two days in a row.
export default function PlanBuilder({
  scope,
  heading,
  initialNames,
  initialDays,
  current,
  library,
  injuries,
  lookup,
  suggestions,
  onSave,
  onCancel,
}: {
  // Where unsaved picks are kept.
  scope: string;
  heading: string;
  initialNames: string[];
  initialDays: number;
  // The plan's exercises now, whose sets, reps and weights carry over.
  current: PlannedExercise[];
  library: Exercise[];
  injuries: Injury[];
  lookup: Lookup;
  suggestions: string[];
  onSave: (sessions: PlannedSession[]) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [names, setNames] = useDraft<string[]>(scope, "names", initialNames);
  const [dayCount, setDayCount] = useDraft(scope, "days", initialDays);
  // The spread, until the picks or the number of days change.
  const [spread, setSpread] = useDraft<string[][] | null>(
    scope,
    "spread",
    null,
  );
  const [typed, setTyped] = useDraft(scope, "typed", "");
  const [saving, setSaving] = useState(false);

  const has = (name: string) => names.some((n) => nameKey(n) === nameKey(name));
  const add = (raw: string) => {
    const name = lookup(raw)?.name ?? raw.trim();
    setTyped("");
    if (!name || has(name)) return;
    setNames([...names, name]);
    setSpread(null);
  };
  const remove = (name: string) => {
    setNames(names.filter((n) => n !== name));
    setSpread(null);
  };
  const changeDays = (n: number) => {
    setDayCount(Math.min(MAX_DAYS, Math.max(1, n)));
    setSpread(null);
  };

  const coverage = useMemo(
    () => injuryCoverage(names, injuries, lookup),
    [names, injuries, lookup],
  );
  // A couple of library moves for each injury nothing picked works yet.
  const ideas = useMemo(() => {
    const map = new Map<string, Exercise[]>();
    for (const { injury, exercises } of injuryExercises(injuries, library))
      map.set(injury.id, exercises.filter((e) => !has(e.name)).slice(0, 2));
    return map;
    // `has` reads `names`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [injuries, library, names]);
  const muscles = useMemo(() => groupCounts(names, lookup), [names, lookup]);
  const most = Math.max(
    1,
    ...coverage.map((c) => c.exercises.length),
    ...muscles.map((m) => m.count),
  );

  const sessions = useMemo(
    () => spread && sessionsFrom(spread, current, lookup),
    [spread, current, lookup],
  );
  const loads = useMemo(
    () => sessions?.map((s) => dayLoad(s, lookup)) ?? [],
    [sessions, lookup],
  );

  const save = async () => {
    if (!sessions) return;
    setSaving(true);
    const ok = await onSave(sessions);
    setSaving(false);
    if (ok) clearDraft(scope);
  };
  const cancel = () => {
    clearDraft(scope);
    onCancel();
  };

  return (
    <div className="flex flex-col gap-3">
      <section className={cardClass}>
        <div className="flex items-start gap-2">
          <div className="flex-1 min-w-0">
            <p className={`text-xs font-semibold tracking-wide ${quiet}`}>
              Pick exercises
            </p>
            <h2 className="text-xl font-extrabold tracking-tight">{heading}</h2>
          </div>
          <button type="button" className={smallButton} onClick={cancel}>
            Cancel
          </button>
        </div>
        <p className={`mt-1 text-sm font-medium ${quiet}`}>
          Pick every exercise you like, no sets or reps. Then spread them over
          the days. Exercises already in your plan keep their sets, reps and
          weight; new ones start from the library.
        </p>
      </section>

      <section className={cardClass} aria-label="Exercises picked">
        <h3 className="text-lg font-bold">
          Exercises{" "}
          <span className={`tabular-nums ${quiet}`}>{names.length}</span>
        </h3>
        <form
          className="mt-2 flex items-start gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add(typed);
          }}
        >
          <div className="min-w-0 flex-1">
            <ExerciseInput
              className={boldFieldClass}
              value={typed}
              onChange={setTyped}
              placeholder="Add an exercise"
              onPick={add}
              suggestions={suggestions.filter((n) => !has(n))}
            />
          </div>
          <button
            type="submit"
            className="btn btn-primary rounded-full font-bold"
            disabled={!typed.trim()}
          >
            Add
          </button>
        </form>
        {names.length > 0 && (
          <ul className="mt-2 flex flex-col divide-y divide-base-content/8">
            {names.map((name) => {
              const groups = trainedGroups(name, lookup);
              return (
                <li key={name} className="flex items-center gap-2 py-1.5">
                  <div className="flex-1 min-w-0">
                    <p className="font-bold leading-snug">{name}</p>
                    {groups.length > 0 && (
                      <p className={`text-xs font-semibold ${quiet}`}>
                        {groups.map(groupName).join(", ")}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm btn-circle text-base"
                    onClick={() => remove(name)}
                    aria-label={`Remove ${name}`}
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={cardClass} aria-label="How they spread">
        <h3 className="text-lg font-bold">How they spread</h3>
        {coverage.length > 0 && (
          <>
            <p className={`mt-1 text-xs font-bold tracking-wide ${quiet}`}>
              Your injuries · exercises that work each
            </p>
            <ul className="mt-1 flex flex-col gap-1.5">
              {coverage.map(({ injury, label, exercises }) => (
                <li key={injury.id}>
                  <Bar
                    label={label}
                    count={exercises.length}
                    most={most}
                    title={exercises.join(", ")}
                  />
                  {exercises.length === 0 &&
                    (ideas.get(injury.id)?.length ?? 0) > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1.5 pl-1">
                        {ideas.get(injury.id)!.map((e) => (
                          <button
                            key={e.id}
                            type="button"
                            className={`rounded-full bg-base-content/8 px-2.5 py-1 text-xs font-bold ${accent}`}
                            onClick={() => add(e.name)}
                          >
                            + {e.name}
                          </button>
                        ))}
                      </div>
                    )}
                </li>
              ))}
            </ul>
          </>
        )}
        <p className={`mt-3 text-xs font-bold tracking-wide ${quiet}`}>
          Muscles · exercises with it as the main one
        </p>
        {muscles.length === 0 ? (
          <p className={`text-sm font-semibold ${quiet}`}>
            Add exercises to see the muscles they train.
          </p>
        ) : (
          <ul className="mt-1 flex flex-col gap-1.5">
            {muscles.map(({ group, count }) => (
              <li key={group}>
                <Bar label={groupName(group)} count={count} most={most} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={cardClass} aria-label="Spread over days">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-lg font-bold">Days</h3>
          <span className="flex items-center gap-2">
            <button
              type="button"
              className={`${smallButton} btn-circle text-lg`}
              onClick={() => changeDays(dayCount - 1)}
              disabled={dayCount <= 1}
              aria-label="One day fewer"
            >
              −
            </button>
            <span
              className="w-6 text-center text-lg font-extrabold tabular-nums"
              aria-live="polite"
            >
              {dayCount}
            </span>
            <button
              type="button"
              className={`${smallButton} btn-circle text-lg`}
              onClick={() => changeDays(dayCount + 1)}
              disabled={dayCount >= MAX_DAYS}
              aria-label="One more day"
            >
              +
            </button>
          </span>
        </div>
        <button
          type="button"
          className="btn btn-primary mt-3 w-full rounded-full font-bold"
          onClick={() => setSpread(spreadAcrossDays(names, dayCount, lookup))}
          disabled={names.length === 0}
        >
          Spread across {dayCount} {dayCount === 1 ? "day" : "days"}
        </button>
        <p className={`mt-2 text-sm font-medium ${quiet}`}>
          Evens out the days and keeps each muscle off two days in a row (Day 1
          follows the last).
        </p>
      </section>

      {sessions && (
        <>
          <RecoveryGrid loads={loads} />
          {sessions.map((s, d) => (
            <section
              key={d}
              className={`${cardClass} animate-expand-in`}
              aria-label={`Spread ${dayLabel(d)}`}
            >
              <p className={`text-xs font-semibold tracking-wide ${quiet}`}>
                {dayLabel(d)} · {s.exercises.length}{" "}
                {s.exercises.length === 1 ? "exercise" : "exercises"} · about{" "}
                {s.duration_minutes} min
              </p>
              <h3 className="text-lg font-bold leading-snug">{s.focus}</h3>
              <ul className="mt-1 flex flex-col">
                {s.exercises.map((e) => (
                  <li key={e.name} className="py-0.5 font-semibold">
                    {e.name}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <button
            type="button"
            className="btn btn-primary rounded-full font-bold"
            onClick={save}
            disabled={saving}
          >
            {saving ? "Saving…" : "Save as my plan"}
          </button>
          <p className={`-mt-1 text-center text-xs font-semibold ${quiet}`}>
            Saved as a new version. The one before stays under Earlier plans.
          </p>
        </>
      )}
    </div>
  );
}

// A row with a bar as long as its count, out of the most any row has.
function Bar({
  label,
  sub,
  count,
  most,
  title,
}: {
  label: string;
  sub?: string;
  count: number;
  most: number;
  title?: string;
}) {
  return (
    <div className="flex items-center gap-2" title={title}>
      <span className="w-36 shrink-0 truncate text-sm font-semibold">
        {label}
        {sub && <span className={`font-medium ${quiet}`}> · {sub}</span>}
      </span>
      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-base-content/8">
        <span
          className={`block h-full rounded-full ${count === 0 ? "" : "bg-primary"}`}
          style={{ width: `${(count / most) * 100}%` }}
        />
      </span>
      <span
        className={`w-14 shrink-0 text-right text-sm font-bold tabular-nums ${
          count === 0 ? "text-warning-content dark:text-warning" : ""
        }`}
      >
        {count === 0 ? "None" : count}
      </span>
    </div>
  );
}
