import useDraft from "../../hooks/useDraft";
import AddPlanExercise from "./AddPlanExercise";
import type { PlannedExercise, WorkoutPlan } from "../../hooks/useWorkoutPlans";
import { describeTarget } from "../../functions/planProgress";
import { cardClass } from "../styles";

const actionClass =
  "btn btn-ghost btn-sm rounded-full font-bold text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]";

// Your exercises for outside the gym, like bodyweight, mobility and band
// work at home: one list kept apart from the weekly plan, started as its own
// workout whenever you like.
export default function HomeExercises({
  plan,
  inProgress,
  suggestions,
  onAdd,
  onRemove,
  onStart,
}: {
  // Missing until the first exercise is added.
  plan: WorkoutPlan | undefined;
  // A workout is running, so starting another isn't possible.
  inProgress: boolean;
  suggestions: string[];
  onAdd: (exercise: PlannedExercise) => Promise<boolean>;
  onRemove: (index: number) => void;
  onStart: () => void;
}) {
  const [adding, setAdding] = useDraft("home-exercises", "adding", false);
  const exercises = plan?.plan.sessions[0]?.exercises ?? [];

  return (
    <section
      className={`${cardClass} flex flex-col gap-1`}
      aria-label="At home"
    >
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0">
          <h2 className="text-lg font-bold">At home</h2>
          <p className="text-sm font-medium text-base-content/55 dark:text-base-content/75">
            Easy bodyweight, mobility and band exercises for outside the gym.
            Start them any day; they don't move your plan along.
          </p>
        </div>
        {exercises.length > 0 && !inProgress && (
          <button
            type="button"
            className="btn btn-sm btn-primary rounded-full font-bold shrink-0"
            onClick={onStart}
          >
            Start
          </button>
        )}
      </div>
      {exercises.length > 0 && (
        <ol className="mt-1 flex flex-col divide-y divide-base-content/8">
          {exercises.map((e, i) => (
            <li key={i} className="flex items-start gap-3 py-2">
              <div className="flex-1 min-w-0">
                <p className="font-bold">{e.name}</p>
                <p className="text-sm font-semibold text-base-content/60 dark:text-base-content/80 tabular-nums">
                  {describeTarget(e)}
                  {e.rest_seconds > 0 && ` · rest ${e.rest_seconds}s`}
                </p>
                {e.notes && (
                  <p className="text-sm font-medium text-base-content/70 dark:text-base-content/80">
                    {e.notes}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs rounded-full font-semibold text-base-content/55 dark:text-base-content/75 mt-0.5"
                onClick={() => onRemove(i)}
                aria-label={`Remove ${e.name} from home exercises`}
              >
                Remove
              </button>
            </li>
          ))}
        </ol>
      )}
      {adding ? (
        <div className="mt-2">
          <AddPlanExercise
            submitLabel="Add to home"
            draft="home-add"
            suggestions={suggestions}
            onAdd={onAdd}
            onCancel={() => setAdding(false)}
          />
        </div>
      ) : (
        <button
          type="button"
          className={`${actionClass} self-start -mx-2 mt-1`}
          onClick={() => setAdding(true)}
        >
          + Add exercise
        </button>
      )}
    </section>
  );
}
