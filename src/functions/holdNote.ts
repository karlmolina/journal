// Holding a finger on anything in the app opens a note for Claude about it.
// Presses that start a hold of their own (dragging a card, picking a word)
// claim their event here so the note waits its turn.
const claimed = new WeakSet<Event>();

export function claimHold(e: Event) {
  claimed.add(e);
}

export function isHoldClaimed(e: Event) {
  return claimed.has(e);
}

// Held on these, a press is for them: typing, a drag handle, a number wheel.
export const NOT_NOTE_HELD =
  "input, textarea, select, [contenteditable], [style*='touch-action'], [data-no-hold-note]";

const PAGE_NAMES: [RegExp, string][] = [
  [/^\/journal/, "Journal"],
  [/^\/workouts\/library/, "Workouts › Library"],
  [/^\/workouts\/injuries/, "Workouts › Injuries"],
  [/^\/workouts\/progress/, "Workouts › Progress"],
  [/^\/workouts\/plan/, "Workouts › Plan"],
  [/^\/workouts/, "Workouts › Workout"],
  [/^\/meals\/groceries/, "Meals › Groceries"],
  [/^\/meals\/home/, "Meals › At home"],
  [/^\/meals\/library/, "Meals › Library"],
  [/^\/meals\/share/, "Meals › Share"],
  [/^\/meals/, "Meals › Plan"],
  [/^\/todos/, "Todos"],
  [/^\/sleep/, "Sleep"],
  [/^\/goals/, "Goals"],
  [/^\/settings/, "Settings"],
  [/^\/invites/, "Invites"],
];

export function pageName(pathname: string): string {
  return PAGE_NAMES.find(([re]) => re.test(pathname))?.[1] ?? pathname;
}

// The things worth naming, nearest first.
const NAMED = [
  ["button, [role=button]", "button"],
  ["a[href]", "link"],
  ["[role=tab]", "tab"],
  ["label", "option"],
  ["h1, h2, h3, h4", "heading"],
  ["li", "item"],
  ["[role=dialog]", "dialog"],
  ["section, article, form", "card"],
] as const;

const MAX_NAME = 60;

function nameOf(el: Element): string {
  const text =
    el.getAttribute("aria-label") ||
    el.getAttribute("title") ||
    (el as HTMLElement).innerText ||
    el.textContent ||
    "";
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > MAX_NAME ? `${flat.slice(0, MAX_NAME - 1)}…` : flat;
}

// What a held element is, in words, for the note: the page it's on and the
// nearest named thing around it, like
// `Workouts › Plan · "Start Day 2" button`.
export function describeHeld(target: Element, pathname: string): string {
  const page = pageName(pathname);
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el === document.body) break;
    const kind = NAMED.find(([sel]) => el!.matches(sel))?.[1];
    if (!kind) continue;
    const name = nameOf(el);
    if (name) return `${page} · "${name}" ${kind}`;
  }
  const name = nameOf(target);
  return name ? `${page} · "${name}"` : page;
}

// A note about a held element: what it was, then what to change.
export function noteBody(about: string | null, text: string): string {
  return about ? `[${about}] ${text}` : text;
}
