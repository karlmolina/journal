// The sections in the bottom tab bar, in order, for swiping between them.
export const SECTION_PATHS = ["/journal", "/workouts", "/todos", "/meals"];

export function sectionIndex(pathname: string): number {
  return SECTION_PATHS.findIndex(
    (to) => pathname === to || pathname.startsWith(`${to}/`),
  );
}

// The section a swipe goes to: a swipe to the left (finger moving left) shows
// the next one, like turning a page. Null at either end or off the sections.
export function adjacentSection(pathname: string, dx: number): string | null {
  const i = sectionIndex(pathname);
  if (i < 0) return null;
  const next = i + (dx < 0 ? 1 : -1);
  return SECTION_PATHS[next] ?? null;
}

export interface PageTab {
  to: string;
  label: string;
  // Only the exact path counts (the section's first tab).
  end?: boolean;
}

// The tabs along the top of the sections that have them.
export const WORKOUT_TABS: PageTab[] = [
  { to: "/workouts", label: "Workout", end: true },
  { to: "/workouts/library", label: "Library" },
  { to: "/workouts/injuries", label: "Injuries" },
  { to: "/workouts/progress", label: "Progress" },
  { to: "/workouts/plan", label: "Plan" },
];

export const MEAL_TABS: PageTab[] = [
  { to: "/meals", label: "Plan", end: true },
  { to: "/meals/groceries", label: "Groceries" },
  { to: "/meals/home", label: "At home" },
  { to: "/meals/library", label: "Library" },
  { to: "/meals/share", label: "Share" },
];

const PAGE_TABS = [WORKOUT_TABS, MEAL_TABS];

// The tab a swipe on the page goes to, within the page's own tabs: a swipe
// to the left shows the next one. Null at either end or on a page without
// tabs.
export function adjacentTab(pathname: string, dx: number): string | null {
  for (const tabs of PAGE_TABS) {
    const i = tabs.findIndex(({ to, end }) =>
      end ? pathname === to : pathname === to || pathname.startsWith(`${to}/`),
    );
    if (i < 0) continue;
    return tabs[i + (dx < 0 ? 1 : -1)]?.to ?? null;
  }
  return null;
}

export interface SwipeTrack {
  dx: number;
  dy: number;
  // How long the whole touch took, ms.
  elapsed: number;
  // How long before the finger first moved sideways, ms.
  startedAfter: number;
}

// Whether a finished touch counts as a page swipe: mostly sideways, far
// enough, quick, and moving from the start (a hold and then a drag is
// someone dragging a card, not swiping).
export function isPageSwipe(
  { dx, dy, elapsed, startedAfter }: SwipeTrack,
  width: number,
): boolean {
  const far = Math.max(60, Math.min(120, width * 0.22));
  return (
    Math.abs(dx) >= far &&
    Math.abs(dx) > 2 * Math.abs(dy) &&
    elapsed <= 800 &&
    startedAfter <= 300
  );
}

// Touches on these do their own thing with sideways movement, or are typing.
const OWN_GESTURES =
  "input, textarea, select, [contenteditable], [role=dialog], dialog, .modal, [style*='touch-action'], [data-no-swipe], [data-collapsed]";

// Whether a touch starting on `target` may swipe the page: not on a field,
// dialog, drag handle or anything that scrolls sideways.
export function swipeAllowedFrom(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return true;
  if (target.closest(OWN_GESTURES)) return false;
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1) {
      const { overflowX } = getComputedStyle(el);
      if (overflowX === "auto" || overflowX === "scroll") return false;
    }
  }
  return true;
}
