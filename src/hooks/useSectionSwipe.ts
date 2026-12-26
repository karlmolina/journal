import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  adjacentTab,
  isPageSwipe,
  swipeAllowedFrom,
} from "../functions/sectionSwipe";

// Touches this close to a screen edge belong to the phone (back gesture).
const EDGE = 20;

// Something on screen is in front of the page: a dialog or drawer.
const covered = () =>
  !!document.querySelector(
    "[role=dialog], dialog[open], .modal-open, .modal-toggle:checked",
  );

// Swiping left or right anywhere on a page goes to the next or previous of
// the page's own tabs (Workouts and Meals); the bottom bar has its own swipe. Touches on fields, dialogs, drag
// handles and sideways scrollers are left alone.
export default function useSectionSwipe(enabled: boolean) {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    if (!enabled) return;
    let start: { x: number; y: number; t: number } | null = null;
    let last = { x: 0, y: 0 };
    let movedAt: number | null = null;

    const onStart = (e: TouchEvent) => {
      start = null;
      if (e.touches.length !== 1) return;
      const { clientX: x, clientY: y } = e.touches[0];
      if (x < EDGE || x > window.innerWidth - EDGE) return;
      if (!swipeAllowedFrom(e.target) || covered()) return;
      start = { x, y, t: performance.now() };
      last = { x, y };
      movedAt = null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      if (e.touches.length !== 1) {
        start = null;
        return;
      }
      const { clientX: x, clientY: y } = e.touches[0];
      last = { x, y };
      if (movedAt === null && Math.abs(x - start.x) > 10)
        movedAt = performance.now();
    };
    const onEnd = () => {
      const s = start;
      start = null;
      if (!s || covered()) return;
      if (window.getSelection()?.toString()) return;
      const now = performance.now();
      const track = {
        dx: last.x - s.x,
        dy: last.y - s.y,
        elapsed: now - s.t,
        startedAfter: (movedAt ?? now) - s.t,
      };
      if (!isPageSwipe(track, window.innerWidth)) return;
      const to = adjacentTab(pathname, track.dx);
      if (to) navigate(to);
    };
    const onCancel = () => {
      start = null;
    };

    document.addEventListener("touchstart", onStart, { passive: true });
    document.addEventListener("touchmove", onMove, { passive: true });
    document.addEventListener("touchend", onEnd);
    document.addEventListener("touchcancel", onCancel);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", onCancel);
    };
  }, [enabled, pathname, navigate]);
}
