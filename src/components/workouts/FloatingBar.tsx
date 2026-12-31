import { type RefObject, useEffect, useRef, useState } from "react";

// Along the bottom: the way back to the current exercise in the middle, and
// the workout clock in the corner, which opens pause and finish, with a +
// over it to add an exercise. Those step aside while a button sits under
// them. It keeps its own state, so
// scrolling only re-renders the bar, never the page under it.
export default function FloatingBar({
  currentCard,
  elapsed,
  paused,
  onCurrent,
  onClock,
  onAdd,
}: {
  currentCard: RefObject<HTMLElement | null>;
  elapsed: string;
  paused: boolean;
  onCurrent: () => void;
  onClock: () => void;
  // Opens the form for one more exercise; no button without it.
  onAdd?: () => void;
}) {
  // Which way the current exercise is, while it isn't at the top.
  const [awayFrom, setAwayFrom] = useState<"above" | "below" | null>(null);
  const [clockCovers, setClockCovers] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const check = useRef(() => {});
  check.current = () => {
    // Main buttons near the bottom edge, where the floating buttons sit.
    const zone = innerHeight - 96;
    const nearBottom = (b: Element, above = 0) => {
      const r = b.getBoundingClientRect();
      return r.bottom > zone - above && r.top < innerHeight;
    };
    const underBar = [...document.querySelectorAll(".btn-primary")].some(
      (b) => !bar.current?.contains(b) && nearBottom(b),
    );
    const el = currentCard.current;
    // The current exercise's main button under the corner clock (or the +
    // over it).
    setClockCovers(
      !!el &&
        [...el.querySelectorAll(".btn-primary")].some(
          (b) =>
            nearBottom(b, onAdd ? 48 : 0) &&
            b.getBoundingClientRect().right > innerWidth - 140,
        ),
    );
    // Never over a Start button, wherever it is.
    if (!el || underBar) return setAwayFrom(null);
    const r = el.getBoundingClientRect();
    // The exercise's top away from the top of the screen, and the page able
    // to scroll it there.
    const off = r.top - parseFloat(getComputedStyle(el).scrollMarginTop || "0");
    const atBottom = innerHeight + scrollY >= document.body.scrollHeight - 1;
    setAwayFrom(
      off < -2 && scrollY > 0 ? "above" : off > 2 && !atBottom ? "below" : null,
    );
  };
  // Once a frame at most while scrolling, and after every render (the
  // clock ticks each second), since cards grow and shrink without a scroll.
  const frame = useRef(0);
  const schedule = useRef(() => {
    if (!frame.current)
      frame.current = requestAnimationFrame(() => {
        frame.current = 0;
        check.current();
      });
  });
  useEffect(() => schedule.current());
  useEffect(() => {
    const onChange = schedule.current;
    window.addEventListener("scroll", onChange, { passive: true });
    window.addEventListener("resize", onChange);
    return () => {
      window.removeEventListener("scroll", onChange);
      window.removeEventListener("resize", onChange);
      cancelAnimationFrame(frame.current);
      frame.current = 0;
    };
  }, []);

  return (
    <div
      ref={bar}
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 pb-[calc(var(--safe-bottom)+1rem)] pointer-events-none"
    >
      <span />
      {awayFrom ? (
        <button
          type="button"
          className="pointer-events-auto btn btn-primary rounded-full font-bold px-6 shadow-lg active:scale-[0.98] transition animate-fade-in"
          onClick={onCurrent}
        >
          {awayFrom === "above" ? "↑" : "↓"} Current exercise
        </button>
      ) : (
        <span />
      )}
      {/* The + to add an exercise sits over the clock; both step aside
          together. */}
      <div className="justify-self-end flex flex-col items-end gap-2">
        {onAdd && (
          <button
            type="button"
            className={`grid size-10 place-items-center rounded-full text-2xl font-bold leading-none shadow-lg ring-1 ring-base-content/10 bg-base-100 dark:bg-base-300 cursor-pointer transition-opacity active:scale-95 ${
              clockCovers ? "opacity-0" : "pointer-events-auto"
            }`}
            onClick={onAdd}
            aria-label="Add an exercise"
            aria-hidden={clockCovers || undefined}
            tabIndex={clockCovers ? -1 : undefined}
          >
            +
          </button>
        )}
        <button
          type="button"
          className={`h-10 rounded-full px-4 text-base font-bold tabular-nums shadow-lg ring-1 ring-base-content/10 bg-base-100 dark:bg-base-300 cursor-pointer transition-opacity active:scale-95 ${
            clockCovers ? "opacity-0" : "pointer-events-auto"
          } ${paused ? "text-base-content/50 dark:text-base-content/70" : ""}`}
          onClick={onClock}
          aria-label={`Workout time ${elapsed}${paused ? ", paused" : ""}. Open to pause or finish.`}
          aria-hidden={clockCovers || undefined}
          tabIndex={clockCovers ? -1 : undefined}
        >
          {paused && "Paused · "}
          {elapsed}
        </button>
      </div>
    </div>
  );
}
