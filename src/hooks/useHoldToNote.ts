import { useEffect, useRef } from "react";
import { NOT_NOTE_HELD, isHoldClaimed } from "../functions/holdNote";

// Longer than the app's other holds (a card lifts at 400 ms, a word at
// 450 ms), so those still win where they apply.
export const NOTE_HOLD_MS = 600;
const SLOP_PX = 10;

// Calls `onHold(target)` when a finger (or the mouse button) is held still
// on something for a moment. Moving, scrolling or letting go first cancels.
// The click that ends the hold, and the phone's long-press menu, are
// swallowed so the held button doesn't also fire.
export default function useHoldToNote(
  enabled: boolean,
  onHold: (target: Element) => void,
) {
  const latest = useRef(onHold);
  latest.current = onHold;

  useEffect(() => {
    if (!enabled) return;
    let hold: { timer: number; x: number; y: number; id: number } | null = null;
    // Until when the click that ends a hold is swallowed.
    let swallowUntil = 0;
    const recentlyFired = () => performance.now() < swallowUntil;

    const cancel = () => {
      if (hold) window.clearTimeout(hold.timer);
      hold = null;
    };
    const onDown = (e: PointerEvent) => {
      cancel();
      if (!e.isPrimary || (e.pointerType === "mouse" && e.button !== 0)) return;
      if (isHoldClaimed(e)) return;
      const target = e.target;
      if (!(target instanceof Element) || target.closest(NOT_NOTE_HELD)) return;
      const { clientX: x, clientY: y, pointerId: id } = e;
      hold = {
        x,
        y,
        id,
        timer: window.setTimeout(() => {
          hold = null;
          if (!target.isConnected) return;
          swallowUntil = performance.now() + 10_000;
          window.getSelection()?.removeAllRanges();
          navigator.vibrate?.(15);
          latest.current(target);
        }, NOTE_HOLD_MS),
      };
    };
    const onMove = (e: PointerEvent) => {
      if (hold && e.pointerId === hold.id) {
        if (Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > SLOP_PX)
          cancel();
      }
    };
    const onUp = (e: PointerEvent) => {
      if (hold && e.pointerId === hold.id) cancel();
      // The click that ends a hold comes soon after the finger lifts (a
      // phone can wait a few hundred ms); taps after that are real.
      else if (recentlyFired()) swallowUntil = performance.now() + 600;
    };
    const swallow = (e: Event) => {
      if (!recentlyFired()) return;
      swallowUntil = 0;
      e.preventDefault();
      e.stopPropagation();
    };
    const onMenu = (e: Event) => {
      if (hold || recentlyFired()) e.preventDefault();
    };

    document.addEventListener("pointerdown", onDown);
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
    window.addEventListener("scroll", cancel, { capture: true, passive: true });
    window.addEventListener("click", swallow, { capture: true });
    document.addEventListener("contextmenu", onMenu);
    return () => {
      cancel();
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      window.removeEventListener("scroll", cancel, { capture: true });
      window.removeEventListener("click", swallow, { capture: true });
      document.removeEventListener("contextmenu", onMenu);
    };
  }, [enabled]);
}
