import { useState } from "react";
import useDraft from "../../hooks/useDraft";
import type { Recommendation } from "../../functions/recommend";

// At the bottom of today's workout: more exercises picked for today (see
// recommendExercises). Tap the ones you want, then add them to the end of
// the workout in that order.
export default function Recommended({
  recommend,
  onAdd,
}: {
  recommend: (count: number) => Recommendation[];
  onAdd: (picked: Recommendation[]) => void;
}) {
  const [count, setCount] = useState(6);
  const [picked, setPicked] = useDraft<string[]>("recommended", "picked", []);
  const shown = recommend(count);
  if (shown.length === 0) return null;
  const byName = new Map(shown.map((r) => [r.exercise.name, r]));
  const chosen = picked.flatMap((n) => byName.get(n) ?? []);
  const toggle = (name: string) =>
    setPicked((was) =>
      was.includes(name) ? was.filter((n) => n !== name) : [...was, name],
    );

  return (
    <section
      className="rounded-2xl bg-base-content/5 dark:bg-base-content/9 px-4 py-5 sm:px-5 flex flex-col gap-1"
      aria-label="Recommended exercises"
    >
      <p className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75">
        Want more?
      </p>
      <h2 className="text-lg font-bold leading-snug">Recommended today</h2>
      <p className="text-sm font-medium text-base-content/60 dark:text-base-content/80">
        What your last plan day left unfinished, then muscles that have rested
        and aren't on your next plan day, exercises you haven't done lately, and
        the ones you rate well.
      </p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {shown.map((r) => {
          const on = picked.includes(r.exercise.name);
          const order = on ? picked.indexOf(r.exercise.name) + 1 : null;
          return (
            <li key={r.exercise.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(r.exercise.name)}
                className={`w-full flex items-start gap-3 rounded-xl px-3 py-2.5 text-left cursor-pointer transition active:scale-[0.99] ${
                  on
                    ? "bg-primary/12 dark:bg-primary/25"
                    : "bg-base-content/5 dark:bg-base-content/8"
                }`}
              >
                <span
                  className={`mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    on
                      ? "bg-primary text-primary-content"
                      : "border-2 border-base-content/25"
                  }`}
                  aria-hidden
                >
                  {order}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="font-bold leading-snug">
                    {r.exercise.name}
                  </span>
                  <span className="text-sm font-medium text-base-content/60 dark:text-base-content/80">
                    {r.reasons.join(" · ")}
                  </span>
                  {r.rating?.reason && (
                    <span className="text-sm italic text-base-content/55 dark:text-base-content/75">
                      “{r.rating.reason}”
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length >= count && (
        <button
          type="button"
          className="btn btn-ghost btn-sm rounded-full font-bold self-center mt-1"
          onClick={() => setCount(count + 6)}
        >
          Show more
        </button>
      )}
      <button
        type="button"
        className="btn btn-primary rounded-full font-bold mt-2"
        disabled={chosen.length === 0}
        onClick={() => {
          onAdd(chosen);
          setPicked([]);
        }}
      >
        {chosen.length === 0
          ? "Tap exercises to pick them"
          : `Add ${chosen.length} to today`}
      </button>
    </section>
  );
}
