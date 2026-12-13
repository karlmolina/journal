import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { readUserCache, writeUserCache } from "../functions/userCache";
import { notDeleted, queueDelete } from "../functions/undoDelete";
import { reportError } from "../functions/reportError";
import type { WorkoutTime } from "../functions/sleepExport";

// A guess at why sleep is bad, tested against the nights by a chatbot.
export interface SleepHypothesis {
  id: string;
  body: string;
  created_at: string;
}

const CACHE_KEY = "sleep_hypotheses";
const TABLE = "sleep_hypotheses";

const sortOldest = (list: SleepHypothesis[]) =>
  [...list].sort((a, b) => a.created_at.localeCompare(b.created_at));

export default function useSleepHypotheses(userId?: string) {
  const [hypotheses, setHypotheses] = useState<SleepHypothesis[]>(() =>
    userId ? readUserCache<SleepHypothesis[]>(CACHE_KEY, userId, []) : [],
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (userId) writeUserCache(CACHE_KEY, userId, hypotheses);
  }, [userId, hypotheses]);

  const fail = useCallback((message: string, err: unknown) => {
    reportError(err, message);
    setError(message);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("id, body, created_at")
      .order("created_at")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) return fail("Couldn't load your sleep hypotheses.", error);
        setHypotheses((data as SleepHypothesis[]).filter(notDeleted(TABLE)));
      });
    return () => {
      cancelled = true;
    };
  }, [userId, fail]);

  const addHypothesis = useCallback(
    async (body: string) => {
      const h: SleepHypothesis = {
        id: crypto.randomUUID(),
        body,
        created_at: new Date().toISOString(),
      };
      setError(null);
      setHypotheses((prev) => sortOldest([...prev, h]));
      const { error } = await supabase.from(TABLE).insert({ id: h.id, body });
      if (error) {
        setHypotheses((prev) => prev.filter((x) => x.id !== h.id));
        fail("Couldn't save that hypothesis.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  const updateHypothesis = useCallback(
    async (h: SleepHypothesis, body: string) => {
      setError(null);
      setHypotheses((prev) =>
        prev.map((x) => (x.id === h.id ? { ...x, body } : x)),
      );
      const { error } = await supabase
        .from(TABLE)
        .update({ body })
        .eq("id", h.id);
      if (error) {
        setHypotheses((prev) => prev.map((x) => (x.id === h.id ? h : x)));
        fail("Couldn't save that hypothesis.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  const removeHypothesis = useCallback(
    (h: SleepHypothesis) => {
      setHypotheses((prev) => prev.filter((x) => x.id !== h.id));
      queueDelete({
        message: "Hypothesis deleted",
        rows: [`${TABLE}:${h.id}`],
        commit: () => supabase.from(TABLE).delete().eq("id", h.id),
        undo: () =>
          setHypotheses((prev) =>
            sortOldest([h, ...prev.filter((x) => x.id !== h.id)]),
          ),
        onError: (err) => fail("Couldn't delete that hypothesis.", err),
      });
    },
    [fail],
  );

  return {
    hypotheses,
    error,
    dismissError: () => setError(null),
    addHypothesis,
    updateHypothesis,
    removeHypothesis,
  };
}

// When each finished workout started and how long it took, for the sleep
// data: workouts late in the day can keep you up.
export function useWorkoutTimes(userId?: string) {
  const [times, setTimes] = useState<WorkoutTime[]>(() =>
    userId ? readUserCache<WorkoutTime[]>("workout_times", userId, []) : [],
  );
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase
      .from("workouts")
      .select("started_at, ended_at, paused_seconds, activity")
      .not("ended_at", "is", null)
      .order("started_at", { ascending: false })
      .limit(1000)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) return reportError(error, "Couldn't load workout times.");
        const list = data as WorkoutTime[];
        setTimes(list);
        writeUserCache("workout_times", userId, list);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);
  return times;
}
