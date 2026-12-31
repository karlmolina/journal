// When the app was last open, to stop a workout left running after you
// closed it (see useAutoStop). Noted every half minute while the app shows
// and as it goes to the background; coming back after AWAY_MS or more keeps
// the time you left until a running workout takes it.

// Away this long with a workout running, it stops at the moment you left.
export const AWAY_MS = 15 * 60 * 1000;
const NOTE_EVERY_MS = 30 * 1000;
const KEY = "journal_last_seen";
export const CAME_BACK = "journal:came-back";

let leftAt: number | null = null;

const read = () => {
  try {
    const n = Number(localStorage.getItem(KEY));
    return n > 0 ? n : null;
  } catch {
    return null;
  }
};
const note = (at = Date.now()) => {
  try {
    localStorage.setItem(KEY, String(at));
  } catch {
    // Then a workout left running just keeps going.
  }
};

// Back after a while away: keeps when you left, then notes now.
export function arrive(now = Date.now()) {
  const last = read();
  if (last !== null && now - last >= AWAY_MS) {
    leftAt = last;
    window.dispatchEvent(new Event(CAME_BACK));
  }
  note(now);
}

// When you left, if you've been away long enough since; once read, it's
// gone, so the workout only stops once.
export function takeLeftAt(): number | null {
  const at = leftAt;
  leftAt = null;
  return at;
}

// When a running workout should stop: when you left, if that was after it
// started and it isn't paused. Null to leave it going.
export function stopAt(
  workout: { started_at: string; paused_at: string | null },
  left: number | null,
): number | null {
  if (left === null || workout.paused_at) return null;
  return left > Date.parse(workout.started_at) ? left : null;
}

let started = false;
export function watchLastSeen() {
  if (started || typeof window === "undefined") return;
  started = true;
  arrive();
  window.setInterval(() => {
    if (document.visibilityState === "visible") note();
  }, NOTE_EVERY_MS);
  document.addEventListener("visibilitychange", () =>
    document.visibilityState === "visible" ? arrive() : note(),
  );
  window.addEventListener("pagehide", () => note());
}

// For tests.
export function resetLastSeen() {
  leftAt = null;
  started = false;
}
