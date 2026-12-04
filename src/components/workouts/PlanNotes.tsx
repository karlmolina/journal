import useDraft from "../../hooks/useDraft";
import type { PlanNote } from "../../hooks/useWorkoutPlans";
import { cardClass, fieldClass } from "../styles";

// Your own notes on a plan, written any time, like what you like about it and
// what you don't. Changing the plan in a chatbot sends them along.
export default function PlanNotes({
  planId,
  notes,
  onAdd,
  onRemove,
}: {
  planId: string;
  notes: PlanNote[];
  onAdd: (text: string) => Promise<boolean>;
  onRemove: (index: number) => void;
}) {
  const [text, setText] = useDraft(`plan-notes:${planId}`, "text", "");
  const [open, setOpen] = useDraft(`plan-notes:${planId}`, "open", false);
  const save = async () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (await onAdd(trimmed)) {
      setText("");
      setOpen(false);
    }
  };

  return (
    <section className={`${cardClass} flex flex-col gap-2`}>
      <div>
        <h2 className="font-bold">Your notes on this plan</h2>
        <p className="text-sm font-medium text-base-content/55 dark:text-base-content/75">
          What you like and what you don't. They go into the prompt when you
          change the plan.
        </p>
      </div>
      {notes.length > 0 && (
        <ul className="flex flex-col divide-y divide-base-content/8">
          {notes.map((note, i) => (
            <li key={`${note.at}:${i}`} className="flex items-start gap-2 py-2">
              <div className="flex-1 min-w-0">
                <p className="font-medium whitespace-pre-wrap break-words">
                  {note.text}
                </p>
                <p className="text-xs font-semibold text-base-content/50 dark:text-base-content/70">
                  {new Date(note.at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs rounded-full font-semibold text-base-content/55 dark:text-base-content/75"
                onClick={() => onRemove(i)}
                aria-label={`Delete note: ${note.text}`}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      {open ? (
        <div className="flex flex-col gap-2">
          <textarea
            className={`${fieldClass} resize-none`}
            rows={3}
            autoFocus
            placeholder="Like: Day 2 feels too long. I like the isometric holds."
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-label="Note on this plan"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="btn btn-ghost btn-sm rounded-full font-bold"
              onClick={() => {
                setText("");
                setOpen(false);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm rounded-full font-bold"
              disabled={!text.trim()}
              onClick={save}
            >
              Save note
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-ghost btn-sm rounded-full font-bold self-start -mx-2 text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]"
          onClick={() => setOpen(true)}
        >
          + Add a note
        </button>
      )}
    </section>
  );
}
