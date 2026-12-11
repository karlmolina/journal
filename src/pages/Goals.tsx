import { useLayoutEffect, useRef } from "react";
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

// A text box that grows to fit what's typed, so long lines wrap instead
// of scrolling sideways.
function GrowingText({
  value,
  onChange,
  onEnter,
  ...rest
}: {
  value: string;
  onChange: (value: string) => void;
  // Enter adds another item instead of a new line.
  onEnter: () => void;
  placeholder: string;
  "aria-label": string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`${fieldClass} resize-none overflow-hidden leading-snug`}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onEnter();
        }
      }}
      {...rest}
    />
  );
}

// One editable list on the goal form: the reasons, or the steps.
function ListEditor({
  label,
  noun,
  firstPlaceholder,
  nextPlaceholder,
  items,
  setItems,
}: {
  label: string;
  // "reason" or "step", for the buttons and field names.
  noun: string;
  firstPlaceholder: string;
  nextPlaceholder: string;
  items: string[];
  setItems: (update: (prev: string[]) => string[]) => void;
}) {
  const Noun = noun[0].toUpperCase() + noun.slice(1);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-bold text-base-content/70 dark:text-base-content/80">
        {label}
      </span>
      {items.map((item, i) => (
        <div key={i} className="flex items-start gap-1">
          <GrowingText
            placeholder={i === 0 ? firstPlaceholder : nextPlaceholder}
            aria-label={`${Noun} ${i + 1}`}
            value={item}
            onChange={(value) =>
              setItems((prev) => prev.map((r, j) => (j === i ? value : r)))
            }
            onEnter={() => {
              // Enter on the last item starts another one.
              if (i === items.length - 1 && item.trim())
                setItems((prev) => [...prev, ""]);
            }}
          />
          {items.length > 1 && (
            <button
              type="button"
              aria-label={`Remove ${noun} ${i + 1}`}
              className="btn btn-sm btn-ghost btn-circle mt-1.5 text-base-content/55 dark:text-base-content/70"
              onClick={() => setItems((prev) => prev.filter((_, j) => j !== i))}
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
        onClick={() => setItems((prev) => [...prev, ""])}
      >
        + Add a {noun}
      </button>
    </div>
  );
}

// Adds or edits a goal: what it is, why you want it, and how to get there.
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
  const [steps, setSteps] = useDraft<string[]>(
    scope,
    "steps",
    goal?.steps.length ? goal.steps : [""],
  );

  const save = async () => {
    const clean = (list: string[]) => list.map((r) => r.trim()).filter(Boolean);
    const input = {
      title: title.trim(),
      reasons: clean(reasons),
      steps: clean(steps),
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

      <ListEditor
        label="Why I want it"
        noun="reason"
        firstPlaceholder="To feel strong and healthy"
        nextPlaceholder="Another reason"
        items={reasons}
        setItems={setReasons}
      />

      <ListEditor
        label="How I'll get there"
        noun="step"
        firstPlaceholder="Run 3 times a week"
        nextPlaceholder="Another step"
        items={steps}
        setItems={setSteps}
      />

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

// The "Why" or "How" list on a goal card; nothing when it's empty.
function GoalList({
  label,
  items,
  marker,
}: {
  label: string;
  items: string[];
  marker: "•" | "numbers";
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-bold uppercase tracking-wide text-base-content/55 dark:text-base-content/70">
        {label}
      </span>
      <ul className="flex flex-col gap-1">
        {items.map((item, i) => (
          <li
            key={i}
            className="flex gap-2 font-medium text-base-content/85 [overflow-wrap:anywhere]"
          >
            <span className="text-primary font-bold shrink-0 tabular-nums">
              {marker === "numbers" ? `${i + 1}.` : marker}
            </span>
            <span className="min-w-0 flex-1 whitespace-pre-wrap">{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function GoalCard({ goal, onEdit }: { goal: Goal; onEdit: () => void }) {
  return (
    <li className={`${cardClass} flex gap-2 items-start animate-fade-in`}>
      <div className="flex-1 min-w-0 flex flex-col gap-2">
        <h2 className="text-lg font-extrabold leading-snug break-words">
          {goal.title}
        </h2>
        <GoalList label="Why" items={goal.reasons} marker="•" />
        <GoalList label="How" items={goal.steps} marker="numbers" />
        {goal.reasons.length === 0 && goal.steps.length === 0 && (
          <button
            type="button"
            className="self-start text-sm font-semibold text-base-content/55 dark:text-base-content/70 hover:text-base-content"
            onClick={onEdit}
          >
            + Add why you want this and how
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
