import { useEffect, useRef } from "react";
import type { Workout } from "./useWorkouts";
import { CAME_BACK, stopAt, takeLeftAt } from "../functions/lastSeen";

// Stops a workout left running while the app was closed for a while, at the
// moment you left (see lastSeen).
export default function useAutoStop(
  workout: Workout | null | undefined,
  onStop: (at: number) => void,
) {
  const stop = useRef(onStop);
  stop.current = onStop;
  const current = useRef(workout);
  current.current = workout;
  const id = workout?.id;

  useEffect(() => {
    if (!id) return;
    const check = () => {
      const w = current.current;
      if (!w) return;
      const at = stopAt(w, takeLeftAt());
      if (at !== null) stop.current(at);
    };
    check();
    window.addEventListener(CAME_BACK, check);
    return () => window.removeEventListener(CAME_BACK, check);
  }, [id]);
}
