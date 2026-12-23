import { useState } from "react";
import TopBar from "../components/TopBar";
import ErrorBanner from "../components/ErrorBanner";
import { cardClass, fieldClass } from "../components/styles";
import { useAuth } from "../context/AuthContext";
import signOut from "../functions/signOut";
import useDraft from "../hooks/useDraft";
import useTodos, { type Todo } from "../hooks/useTodos";

const muted = "text-base-content/55 dark:text-base-content/75";

function Check({
  done,
  onClick,
  label,
}: {
  done: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done}
      aria-label={label}
      onClick={onClick}
      className={`grid size-6 shrink-0 place-items-center rounded-md transition active:scale-90 cursor-pointer ${
        done
          ? "bg-primary text-primary-content"
          : "border-2 border-base-content/25 hover:border-primary"
      }`}
    >
      {done && (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 6 9 17l-5-5" />
        </svg>
      )}
    </button>
  );
}

// One to-do: tick it off, or tap its words to change or delete it.
function TodoRow({
  todo,
  onToggle,
  onSave,
  onDelete,
}: {
  todo: Todo;
  onToggle: () => void;
  onSave: (title: string) => Promise<boolean>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useDraft(`todo:${todo.id}`, "title", todo.title);
  const done = !!todo.done_at;
  const save = async () => {
    const t = text.trim();
    if (!t) return onDelete();
    if (t !== todo.title && !(await onSave(t))) return;
    setText(t);
    setEditing(false);
  };

  return (
    <li className="flex items-center gap-3 py-2 border-b border-base-content/10 last:border-0 animate-entry-in">
      <Check
        done={done}
        onClick={onToggle}
        label={done ? `Not done: ${todo.title}` : `Done: ${todo.title}`}
      />
      {editing ? (
        <form
          className="flex flex-1 min-w-0 items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input
            className={`${fieldClass} py-1.5`}
            aria-label="To-do"
            value={text}
            autoFocus
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setText(todo.title);
                setEditing(false);
              }
            }}
          />
          <button
            type="submit"
            className="btn btn-sm btn-primary rounded-full font-bold"
          >
            Save
          </button>
          <button
            type="button"
            className={`btn btn-sm btn-ghost rounded-full font-semibold ${muted}`}
            onClick={onDelete}
          >
            Delete
          </button>
        </form>
      ) : (
        <button
          type="button"
          className={`flex-1 min-w-0 text-left font-medium break-words cursor-pointer ${
            done ? `line-through decoration-2 ${muted}` : ""
          }`}
          onClick={() => setEditing(true)}
        >
          {todo.title}
        </button>
      )}
    </li>
  );
}

// The Todos tab: a plain to-do list. Done ones fold away under the list.
export default function Todos() {
  const { user } = useAuth();
  const {
    todos,
    loading,
    error,
    dismissError,
    addTodo,
    updateTodo,
    toggleTodo,
    removeTodos,
  } = useTodos(user?.id);
  const [text, setText] = useDraft("todos", "new", "");
  const [showDone, setShowDone] = useDraft("todos", "show-done", false);
  const open = todos.filter((t) => !t.done_at);
  // Most recently done first.
  const done = todos
    .filter((t) => t.done_at)
    .sort((a, b) => b.done_at!.localeCompare(a.done_at!));
  const row = (t: Todo) => (
    <TodoRow
      key={t.id}
      todo={t}
      onToggle={() => toggleTodo(t)}
      onSave={(title) => updateTodo(t, { title })}
      onDelete={() => removeTodos([t])}
    />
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

      <form
        className="flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const t = text.trim();
          if (!t) return;
          setText("");
          if (!(await addTodo(t))) setText(t);
        }}
      >
        <input
          className={fieldClass}
          aria-label="New to-do"
          placeholder="Add a to-do"
          value={text}
          maxLength={500}
          enterKeyHint="done"
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary rounded-full font-bold"
          disabled={!text.trim()}
        >
          Add
        </button>
      </form>

      {open.length > 0 ? (
        <ul className={`${cardClass} py-1`} aria-label="To do">
          {open.map(row)}
        </ul>
      ) : loading && todos.length === 0 ? (
        <div className="flex justify-center py-8 text-base-content/40 dark:text-base-content/70">
          <span className="loading loading-spinner loading-md"></span>
        </div>
      ) : (
        <p className={`pt-8 pb-2 text-center font-medium ${muted}`}>
          {done.length
            ? "All done."
            : "Nothing to do yet. Add something above."}
        </p>
      )}

      {done.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-2 ml-1">
            <button
              type="button"
              className={`flex-1 text-left text-sm font-bold tracking-wide cursor-pointer ${muted}`}
              aria-expanded={showDone}
              onClick={() => setShowDone(!showDone)}
            >
              Done · {done.length} {showDone ? "▴" : "▾"}
            </button>
            {showDone && (
              <button
                type="button"
                className={`btn btn-xs btn-ghost rounded-full font-semibold ${muted}`}
                onClick={() => removeTodos(done)}
              >
                Clear done
              </button>
            )}
          </div>
          {showDone && (
            <ul className={`${cardClass} py-1`} aria-label="Done">
              {done.map(row)}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
