import { useState } from "react";
import { fieldClass } from "../styles";
import useDraft, { clearDraft } from "../../hooks/useDraft";
import type { SleepHypothesis } from "../../hooks/useSleepHypotheses";

const mutedClass =
  "text-sm font-medium text-base-content/60 dark:text-base-content/80";

// One hypothesis: tap it to change the wording, × to delete it.
function Row({
  number,
  hypothesis,
  onSave,
  onRemove,
}: {
  number: number;
  hypothesis: SleepHypothesis;
  onSave: (body: string) => void;
  onRemove: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(hypothesis.body);
  const save = () => {
    setEditing(false);
    const body = text.trim();
    if (body && body !== hypothesis.body) onSave(body);
    else setText(hypothesis.body);
  };
  return (
    <li className="flex items-start gap-2">
      <span className="mt-2 w-5 shrink-0 text-right text-sm font-bold tabular-nums text-base-content/50 dark:text-base-content/70">
        {number}.
      </span>
      {editing ? (
        <form
          className="flex flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input
            className={fieldClass}
            value={text}
            autoFocus
            onChange={(e) => setText(e.target.value)}
            onBlur={save}
            aria-label={`Hypothesis ${number}`}
          />
        </form>
      ) : (
        <button
          type="button"
          className="flex-1 rounded-lg px-1 py-1.5 text-left font-semibold leading-snug hover:bg-base-content/5"
          onClick={() => setEditing(true)}
        >
          {hypothesis.body}
        </button>
      )}
      <button
        type="button"
        className="btn btn-ghost btn-sm btn-circle text-base-content/50 dark:text-base-content/70"
        onClick={onRemove}
        aria-label={`Delete hypothesis ${number}`}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        >
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </li>
  );
}

// Your guesses at why sleep is bad. Copying the sleep data sends them along,
// for the chatbot to test against the nights.
export default function Hypotheses({
  hypotheses,
  onAdd,
  onUpdate,
  onRemove,
}: {
  hypotheses: SleepHypothesis[];
  onAdd: (body: string) => Promise<boolean>;
  onUpdate: (h: SleepHypothesis, body: string) => void;
  onRemove: (h: SleepHypothesis) => void;
}) {
  const [text, setText] = useDraft("sleep-hypothesis", "text", "");
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText("");
    clearDraft("sleep-hypothesis");
    if (!(await onAdd(body))) setText(body);
  };
  return (
    <section
      className="rounded-2xl bg-base-content/5 dark:bg-base-content/9 px-4 py-4 flex flex-col gap-2"
      aria-label="Why my sleep might be bad"
    >
      <div>
        <h2 className="font-bold">Why my sleep might be bad</h2>
        <p className={mutedClass}>
          Your hypotheses. Copying your sleep data sends them along so the AI
          tests each one against your nights and workouts.
        </p>
      </div>
      {hypotheses.length > 0 && (
        <ol className="flex flex-col gap-0.5">
          {hypotheses.map((h, i) => (
            <Row
              key={h.id}
              number={i + 1}
              hypothesis={h}
              onSave={(body) => onUpdate(h, body)}
              onRemove={() => onRemove(h)}
            />
          ))}
        </ol>
      )}
      <form onSubmit={add} className="flex gap-2">
        <input
          className={fieldClass}
          placeholder="Like: working out late keeps me up"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Add a hypothesis"
        />
        <button
          type="submit"
          className="btn btn-primary rounded-full font-bold shrink-0"
          disabled={!text.trim()}
        >
          Add
        </button>
      </form>
    </section>
  );
}
