import type { SetInput, Side } from "../hooks/useWorkouts";
import { FIRST_SIDE, SECOND_SIDE } from "./planProgress";

// What the timer is doing. Times are epoch milliseconds so the clocks stay
// right across reloads and while the phone is locked.
// `side` is set for exercises done one side at a time. `supersetNext` is
// the exercise that follows straight on in a superset.
// Rest counts up from when a set is stopped (`Rest.since`) until the next
// one starts, and that time is saved with the next set. `target` is the
// planned rest; the phone buzzes when it's reached. With no rest timer going,
// the gap since the last set was saved is the rest instead.
export interface Rest {
  since: number;
  target: number;
  alerted?: boolean;
}

export type Phase =
  | {
      phase: "ready";
      // Still resting, after choosing to change the next exercise.
      rest?: Rest;
      // Picking another exercise, so the name is a field, not the title.
      editing?: boolean;
      switchTo?: Side;
      supersetNext?: string;
      // The set just stopped, to fix its numbers until the next one starts.
      logged?: boolean;
      // That set was the plan's last: no rest and no next set follow.
      planDone?: boolean;
    }
  | {
      phase: "running";
      exercise: string;
      startedAt: number;
      // Set when the start was pushed back for a countdown (straight on
      // from the set before), so a plain Start never shows one.
      countdown?: boolean;
      // Paused at this time: the clock stands still until resumed, when
      // `startedAt` moves on by however long it was paused.
      pausedAt?: number;
      side?: Side | null;
      // The rest before this set, and the rest itself to carry on with if
      // the set is thrown away.
      restSeconds?: number | null;
      rest?: Rest;
      // The reps and weight it's saved with, the plan's until changed.
      reps?: string;
      weight?: string;
    }
  | {
      phase: "logging";
      exercise: string;
      seconds: number | null;
      side?: Side | null;
      restSeconds?: number | null;
      // When the set was stopped, and the rest that started then (rest runs
      // while the set is filled in).
      stoppedAt?: number;
      rest?: Rest;
    }
  | { phase: "resting"; rest: Rest; logged?: boolean }
  // A set just finished: fix its numbers, then go on to `then`, the rest or
  // the next set. `undo` is the set as it was running, to go back to when
  // Finish was tapped by mistake.
  | {
      phase: "done";
      exercise: string;
      side?: Side | null;
      then: Phase;
      undo?: Phase;
    };

interface Saved {
  workoutId: string;
  state: Phase;
}

export function readSaved(key: string, workoutId: string): Phase {
  try {
    const saved: Saved = JSON.parse(localStorage.getItem(key) ?? "null");
    // Older saves counted rest down and have no `rest`.
    if (
      saved?.workoutId === workoutId &&
      (saved.state.phase !== "resting" || saved.state.rest)
    )
      return saved.state;
  } catch {
    // Start fresh.
  }
  return { phase: "ready" };
}

export function writeSaved(key: string, workoutId: string, state: Phase) {
  try {
    localStorage.setItem(
      key,
      JSON.stringify({ workoutId, state } satisfies Saved),
    );
  } catch {
    // The timer still works; it just won't survive a reload.
  }
}

// One-side-at-a-time exercises run both sides on one clock, one side after
// the other with no stop between, and save as a right set and a left set
// with the time split between them. (A lone first side left from before
// is finished on its own.)
export function bothSides(set: SetInput, both: boolean): SetInput[] {
  if (!both) return [set];
  const time = set.duration_seconds;
  const right = time != null ? Math.ceil(time / 2) : null;
  return [
    { ...set, side: FIRST_SIDE, duration_seconds: right || null },
    {
      ...set,
      side: SECOND_SIDE,
      duration_seconds: time != null ? time - right! || null : null,
    },
  ];
}

// A hold's time is per side, so both on one clock take twice as long.
export const bothSidesGoal = (
  seconds: number | null | undefined,
  both: boolean,
) => (seconds != null && both ? seconds * 2 : seconds);
