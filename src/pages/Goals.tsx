import TopBar from "../components/TopBar";
import ErrorBanner from "../components/ErrorBanner";
import { cardClass, fieldClass } from "../components/styles";
import { useAuth } from "../context/AuthContext";
import signOut from "../functions/signOut";
import useDraft, { clearDraft } from "../hooks/useDraft";
import useGoals, { type Goal, type GoalInput } from "../hooks/useGoals";

const NEW_SCOPE = "goal:new";

function Icon({
  children,
  size = 16,
}: {
  children: React.ReactNode;
  size?: number;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

// Adds or edits a goal: what it is, and one field per reason for it.
function GoalForm({
  scope,
  goal,
  onSave,
  onCancel,
  onDelete,
}: {
  scope: string;
  goal?: Goal;
  onSave: (input: GoalInput) => Promise<boolean>;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [title, setTitle] = useDraft(scope, "title", goal?.title ?? "");
  const [reasons, setReasons] = useDraft<string[]>(
    scope,
    "reasons",
    goal?.reasons.length ? goal.reasons : [""],
  );

  const save = async () => {
    const input = {
      title: title.trim(),
      reasons: reasons.map((r) => r.trim()).filter(Boolean),
    };
    if (!input.title) return;
    if (await onSave(input)) clearDraft(scope);
  };

  return (
    <form
      className={`${cardClass} flex flex-col gap-3 animate-fade-in`}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-bold text-base-content/70 dark:text-base-content/80">
          Goal
        </span>
        <input
          autoFocus={!goal}
          className={`${fieldClass} font-semibold`}
          placeholder="Run a half marathon"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-bold text-base-content/70 dark:text-base-content/80">
          Why I want it
        </span>
        {reasons.map((reason, i) => (
          <div key={i} className="flex items-center gap-1">
            <input
              className={fieldClass}
              placeholder={
                i === 0 ? "To feel strong and healthy" : "Another reason"
              }
              aria-label={`Reason ${i + 1}`}
              value={reason}
              onChange={(e) =>
                setReasons((prev) =>
                  prev.map((r, j) => (j === i ? e.target.value : r)),
                )
              }
              onKeyDown={(e) => {
                // Enter on the last reason starts another one.
                if (
                  e.key === "Enter" &&
                  i === reasons.length - 1 &&
                  reason.trim()
                ) {
                  e.preventDefault();
                  setReasons((prev) => [...prev, ""]);
                }
              }}
            />
            {reasons.length > 1 && (
              <button
                type="button"
                aria-label={`Remove reason ${i + 1}`}
                className="btn btn-sm btn-ghost btn-circle text-base-content/55 dark:text-base-content/70"
                onClick={() =>
                  setReasons((prev) => prev.filter((_, j) => j !== i))
                }
              >
                <Icon>
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </Icon>
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          className="btn btn-sm btn-ghost rounded-full font-bold self-start -ml-1"
          onClick={() => setReasons((prev) => [...prev, ""])}
        >
          + Add a reason
        </button>
      </div>

      <div className="flex items-center gap-2">
        {onDelete && (
          <button
            type="button"
            className="btn btn-ghost rounded-full font-bold text-error"
            onClick={onDelete}
          >
            Delete
          </button>
        )}
        <span className="flex-1" />
        <button
          type="button"
          className="btn btn-ghost rounded-full font-bold"
          onClick={() => {
            clearDraft(scope);
            onCancel();
          }}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-primary rounded-full font-bold px-6"
          disabled={!title.trim()}
        >
          {goal ? "Save" : "Add goal"}
        </button>
      </div>
    </form>
  );
}

function GoalCard({ goal, onEdit }: { goal: Goal; onEdit: () => void }) {
  return (
    <li className={`${cardClass} flex gap-2 items-start animate-fade-in`}>
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <h2 className="text-lg font-extrabold leading-snug break-words">
          {goal.title}
        </h2>
        {goal.reasons.length > 0 ? (
          <div className="flex flex-col gap-1">
            <span className="text-xs font-bold uppercase tracking-wide text-base-content/55 dark:text-base-content/70">
              Why
            </span>
            <ul className="flex flex-col gap-1">
              {goal.reasons.map((reason, i) => (
                <li
                  key={i}
                  className="flex gap-2 font-medium text-base-content/85 break-words"
                >
                  <span className="text-primary font-bold">•</span>
                  <span className="min-w-0">{reason}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <button
            type="button"
            className="self-start text-sm font-semibold text-base-content/55 dark:text-base-content/70 hover:text-base-content"
            onClick={onEdit}
          >
            + Add why you want this
          </button>
        )}
      </div>
      <button
        type="button"
        aria-label={`Edit ${goal.title}`}
        className="btn btn-sm btn-ghost btn-circle -mr-2 -mt-1 text-base-content/55 dark:text-base-content/70"
        onClick={onEdit}
      >
        <Icon>
          <path d="M12 20h9" />
          <path d="M16.4 3.6a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z" />
        </Icon>
      </button>
    </li>
  );
}

// The goals tab: what you're working toward, and why.
export default function Goals() {
  const { user } = useAuth();
  const {
    goals,
    loading,
    error,
    dismissError,
    addGoal,
    updateGoal,
    removeGoal,
  } = useGoals(user?.id);
  // Which form is open ("new" or a goal's id), kept like a draft so a
  // refresh comes back to it.
  const [editing, setEditing] = useDraft<string | null>(
    "goals",
    "editing",
    null,
  );

  return (
    <div className="max-w-xl mx-auto px-2 sm:px-6 min-h-dvh flex flex-col gap-3 pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <TopBar
        userPhoto={
          user?.user_metadata?.avatar_url ?? user?.user_metadata?.picture
        }
        onSignOut={() => signOut(user?.id)}
      />
      {error && <ErrorBanner message={error} onDismiss={dismissError} />}

      {goals.length > 0 && (
        <ul className="flex flex-col gap-2">
          {goals.map((goal) =>
            editing === goal.id ? (
              <GoalForm
                key={goal.id}
                scope={`goal:${goal.id}`}
                goal={goal}
                onSave={async (input) => {
                  const ok = await updateGoal(goal, input);
                  if (ok) setEditing(null);
                  return ok;
                }}
                onCancel={() => setEditing(null)}
                onDelete={() => {
                  clearDraft(`goal:${goal.id}`);
                  setEditing(null);
                  removeGoal(goal);
                }}
              />
            ) : (
              <GoalCard
                key={goal.id}
                goal={goal}
                onEdit={() => setEditing(goal.id)}
              />
            ),
          )}
        </ul>
      )}

      {editing === "new" ? (
        <GoalForm
          scope={NEW_SCOPE}
          onSave={async (input) => {
            const ok = await addGoal(input);
            if (ok) setEditing(null);
            return ok;
          }}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <>
          {goals.length === 0 &&
            (loading ? (
              <div className="flex justify-center py-8 text-base-content/40 dark:text-base-content/70">
                <span className="loading loading-spinner loading-md"></span>
              </div>
            ) : (
              <p className="pt-10 pb-2 text-center font-medium text-base-content/55 dark:text-base-content/70">
                Write down what you're working toward,
                <br />
                and why it matters to you.
              </p>
            ))}
          <button
            type="button"
            className={`btn rounded-full font-bold ${
              goals.length === 0
                ? "btn-primary self-center px-6"
                : "btn-ghost self-start"
            }`}
            onClick={() => setEditing("new")}
          >
            + New goal
          </button>
        </>
      )}
    </div>
  );
}
