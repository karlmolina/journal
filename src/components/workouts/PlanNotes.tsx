import useDraft from "../../hooks/useDraft";
import type { PlanNote } from "../../hooks/useWorkoutPlans";
import { cardClass, fieldClass } from "../styles";

// Your own notes on a plan, written any time, like what you like about it and
// what you don't. Changing the plan in a chatbot sends them along. With
// `day`, the comments on that plan day, shown inside its card.
export default function PlanNotes({
  planId,
  notes,
  day,
  open: openProp,
  setOpen: setOpenProp,
  onAdd,
  onRemove,
}: {
  planId: string;
  // All the plan's notes; only the whole plan's (or the day's) show.
  notes: PlanNote[];
  day?: number;
  // A day's comment form is opened from the day card's own buttons.
  open?: boolean;
  setOpen?: (open: boolean) => void;
  onAdd: (text: string) => Promise<boolean>;
  // The note's index in `notes`.
  onRemove: (index: number) => void;
}) {
  const draft = `plan-notes:${planId}${day != null ? `:day${day}` : ""}`;
  const [text, setText] = useDraft(draft, "text", "");
  const [openDraft, setOpenDraft] = useDraft(draft, "open", false);
  const open = openProp ?? openDraft;
  const setOpen = setOpenProp ?? setOpenDraft;
  const shown = notes
    .map((note, index) => ({ note, index }))
    .filter(({ note }) => (note.day ?? null) === (day ?? null));
  const save = async () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (await onAdd(trimmed)) {
      setText("");
      setOpen(false);
    }
  };

  const isDay = day != null;
  const list = shown.length > 0 && (
    <ul
      className={`flex flex-col divide-y divide-base-content/8 ${isDay ? "rounded-xl bg-base-content/5 px-3" : ""}`}
    >
      {shown.map(({ note, index: i }) => (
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
  );
  const form = open && (
    <div className="flex flex-col gap-2">
      <textarea
        className={`${fieldClass} resize-none`}
        rows={3}
        autoFocus
        placeholder={
          isDay
            ? "Like: Too long. Knee felt off on the lunges."
            : "Like: Day 2 feels too long. I like the isometric holds."
        }
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label={isDay ? "Comment on this day" : "Note on this plan"}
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
          {isDay ? "Save comment" : "Save note"}
        </button>
      </div>
    </div>
  );
  const add = !open && (
    <button
      type="button"
      className="btn btn-ghost btn-sm rounded-full font-bold self-start -mx-2 text-primary dark:text-[color-mix(in_oklab,var(--color-primary),white_65%)]"
      onClick={() => setOpen(true)}
    >
      + Add a note
    </button>
  );

  if (isDay)
    return list || form ? (
      <div className="mt-2 flex flex-col gap-2">
        {list}
        {form}
      </div>
    ) : null;

  return (
    <section className={`${cardClass} flex flex-col gap-2`}>
      <div>
        <h2 className="font-bold">Your notes on this plan</h2>
        <p className="text-sm font-medium text-base-content/55 dark:text-base-content/75">
          What you like and what you don't. They go into the prompt when you
          change the plan. Comment on one day from its card.
        </p>
      </div>
      {list}
      {form}
      {add}
    </section>
  );
}
