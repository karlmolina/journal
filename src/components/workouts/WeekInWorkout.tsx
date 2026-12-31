import useDraft from "../../hooks/useDraft";
import { nameKey } from "../../functions/exerciseName";
import { describeTarget } from "../../functions/planProgress";
import { type WeekExercise, weekDone } from "../../functions/planWeek";

const muted = "text-base-content/55 dark:text-base-content/75";

// In the running workout: the plan's exercises for the week, like the Plan
// tab's Pick each day list, with how many sets of each are done this week
// (today's included). One with sets left can join today's workout.
export default function WeekInWorkout({
  title,
  week,
  today,
  onAdd,
}: {
  // The plan's name.
  title: string;
  week: WeekExercise[];
  // Names already in today's workout.
  today: string[];
  onAdd: (w: WeekExercise) => void;
}) {
  const [open, setOpen] = useDraft("workout-week", "open", true);
  if (week.length === 0) return null;
  const inToday = new Set(today.map(nameKey));
  const doneCount = week.filter(weekDone).length;
  // Still to do first, in plan order; done ones after.
  const rows = [...week.filter((w) => !weekDone(w)), ...week.filter(weekDone)];

  return (
    <section
      className="rounded-2xl bg-base-content/5 dark:bg-base-content/9 px-4 py-4 sm:px-5 flex flex-col"
      aria-label="This week"
    >
      <button
        type="button"
        className="flex items-center gap-3 text-left cursor-pointer"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="flex-1 min-w-0">
          <span
            className={`block text-xs font-semibold tracking-wide ${muted}`}
          >
            This week · {title}
          </span>
          <span className="block text-lg font-bold leading-snug">
            {doneCount === week.length
              ? "Every exercise done"
              : `${week.length - doneCount} of ${week.length} still to do`}
          </span>
        </span>
        <span
          className={`shrink-0 text-lg font-bold transition-transform ${muted} ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          ⌄
        </span>
      </button>
      {open && (
        <ul className="mt-2 flex flex-col animate-expand-in">
          {rows.map((w) => {
            const key = nameKey(w.exercise.name);
            const done = weekDone(w);
            const here = inToday.has(key);
            return (
              <li
                key={key}
                className="flex items-center gap-3 py-2 border-b border-base-content/10 last:border-0"
              >
                <span className="flex-1 min-w-0">
                  <span
                    className={`block font-bold ${done ? `line-through decoration-2 ${muted}` : ""}`}
                  >
                    {w.exercise.name}
                  </span>
                  <span
                    className={`block text-sm font-semibold tabular-nums ${muted}`}
                  >
                    {describeTarget(w.exercise)}
                  </span>
                </span>
                <span
                  className={`shrink-0 text-sm font-bold tabular-nums ${
                    done
                      ? "text-success"
                      : w.done > 0
                        ? "text-base-content/80"
                        : muted
                  }`}
                >
                  {done ? "✓ Done" : `${w.done}/${w.planned} sets`}
                </span>
                {!done &&
                  (here ? (
                    <span
                      className={`shrink-0 w-16 text-center text-xs font-bold ${muted}`}
                    >
                      Today
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="shrink-0 w-16 px-0 whitespace-nowrap btn btn-ghost btn-sm rounded-full font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]"
                      onClick={() => onAdd(w)}
                      aria-label={`Add ${w.exercise.name} to today`}
                    >
                      + Add
                    </button>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
