import type { WorkoutPlan } from "../../hooks/useWorkoutPlans";
import type { Workout } from "../../hooks/useWorkouts";
import useDraft from "../../hooks/useDraft";
import { nameKey } from "../../functions/exerciseName";
import {
  forToday,
  planWeek,
  weekDone,
  weekStart,
} from "../../functions/planWeek";
import type { PlannedExercise } from "../../hooks/useWorkoutPlans";
import { describeTarget } from "../../functions/planProgress";
import { cardClass } from "../styles";

const muted = "text-base-content/55 dark:text-base-content/75";

const shortDay = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

// The plan as one set of exercises for the week: tick the ones you want
// today, in the order you'll do them, and start a workout with them. Each
// one shows how many of its sets are done this week.
export default function PlanWeek({
  plan,
  workouts,
  inProgress,
  onStart,
}: {
  plan: WorkoutPlan;
  // Newest first; only this week's count.
  workouts: Workout[];
  // A workout is running, so starting another isn't possible.
  inProgress: boolean;
  // Starts a blank workout with these exercises, in this order.
  onStart: (exercises: PlannedExercise[]) => void;
}) {
  const week = planWeek(plan, workouts);
  const [picked, setPicked] = useDraft<string[]>(
    `plan-week:${plan.id}`,
    "picked",
    [],
  );
  const start = weekStart();
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const doneCount = week.filter(weekDone).length;
  const toggle = (key: string) =>
    setPicked((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  const chosen = picked
    .map((k) => week.find((w) => nameKey(w.exercise.name) === k))
    .filter((w) => w !== undefined);

  return (
    <div className="flex flex-col gap-3">
      <section className={cardClass}>
        <p className={`text-xs font-semibold tracking-wide ${muted}`}>
          This week · {shortDay(start)} – {shortDay(end)}
        </p>
        <h2 className="text-xl font-extrabold tracking-tight">
          {doneCount === week.length && week.length > 0
            ? "Every exercise done"
            : `${doneCount} of ${week.length} exercises done`}
        </h2>
        <div
          className="mt-2 h-1.5 rounded-full bg-base-content/10 overflow-hidden"
          aria-hidden="true"
        >
          <div
            className="h-full bg-primary transition-[width]"
            style={{
              width: `${week.length ? (doneCount / week.length) * 100 : 0}%`,
            }}
          />
        </div>
        <p className={`mt-2 text-sm font-medium ${muted}`}>
          Tick what you want today, in the order you'll do them. Make circuits
          in the workout with the link between two exercises.
        </p>
      </section>

      <ul className={`${cardClass} flex flex-col py-1`} aria-label="This week">
        {week.map((w) => {
          const key = nameKey(w.exercise.name);
          const order = picked.indexOf(key);
          const done = weekDone(w);
          return (
            <li
              key={key}
              className="border-b border-base-content/10 last:border-0"
            >
              <button
                type="button"
                className="w-full flex items-center gap-3 py-2.5 text-left cursor-pointer disabled:cursor-default"
                aria-pressed={order !== -1}
                disabled={inProgress}
                onClick={() => toggle(key)}
              >
                <span
                  className={`grid size-7 shrink-0 place-items-center rounded-md text-sm font-bold tabular-nums ${
                    order !== -1
                      ? "bg-primary text-primary-content"
                      : "border-2 border-base-content/20"
                  }`}
                  aria-hidden="true"
                >
                  {order !== -1 ? order + 1 : ""}
                </span>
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
              </button>
            </li>
          );
        })}
      </ul>

      {!inProgress && (
        <div className="sticky bottom-[calc(0.75rem+env(safe-area-inset-bottom))] flex justify-center">
          <button
            type="button"
            className="btn btn-primary rounded-full font-bold shadow-md"
            onClick={() => {
              onStart(chosen.map(forToday));
              setPicked([]);
            }}
          >
            {chosen.length
              ? `Start workout with ${chosen.length}`
              : "Start a blank workout"}
          </button>
        </div>
      )}
    </div>
  );
}
