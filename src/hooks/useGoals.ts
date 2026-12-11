import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { readUserCache, writeUserCache } from "../functions/userCache";
import { notDeleted, queueDelete } from "../functions/undoDelete";
import { reportError } from "../functions/reportError";

// A goal and the reasons for having it.
export interface Goal {
  id: string;
  title: string;
  reasons: string[];
  // How to get there, one step per entry.
  steps: string[];
  created_at: string;
}

export type GoalInput = Pick<Goal, "title" | "reasons" | "steps">;

const CACHE_KEY = "goals";
const TABLE = "goals";

// Goals cached before steps existed have none.
const withSteps = (g: Goal): Goal => ({ ...g, steps: g.steps ?? [] });

// Oldest first, so goals stay where you put them.
const sortGoals = (goals: Goal[]) =>
  [...goals].sort((a, b) => a.created_at.localeCompare(b.created_at));

export default function useGoals(userId?: string) {
  const [goals, setGoals] = useState<Goal[]>(() =>
    userId
      ? readUserCache<Goal[]>(CACHE_KEY, userId, []).map(withSteps)
      : [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (userId) writeUserCache(CACHE_KEY, userId, goals);
  }, [userId, goals]);

  const fail = useCallback((message: string, err: unknown) => {
    reportError(err, message);
    setError(message);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("id, title, reasons, steps, created_at")
      .order("created_at")
      .then(({ data, error }) => {
        if (cancelled) return;
        setLoading(false);
        if (error) return fail("Couldn't load your goals.", error);
        setGoals(
          (data as Goal[])
            .map(withSteps)
            .filter(notDeleted(TABLE)),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [userId, fail]);

  const addGoal = useCallback(
    async (input: GoalInput) => {
      const goal: Goal = {
        id: crypto.randomUUID(),
        ...input,
        created_at: new Date().toISOString(),
      };
      setError(null);
      setGoals((prev) => sortGoals([...prev, goal]));
      const { error } = await supabase
        .from(TABLE)
        .insert({ id: goal.id, ...input });
      if (error) {
        setGoals((prev) => prev.filter((g) => g.id !== goal.id));
        fail("Couldn't save your goal.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  const updateGoal = useCallback(
    async (goal: Goal, input: GoalInput) => {
      setError(null);
      setGoals((prev) =>
        prev.map((g) => (g.id === goal.id ? { ...g, ...input } : g)),
      );
      const { error } = await supabase
        .from(TABLE)
        .update(input)
        .eq("id", goal.id);
      if (error) {
        setGoals((prev) => prev.map((g) => (g.id === goal.id ? goal : g)));
        fail("Couldn't save your goal.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  const removeGoal = useCallback(
    (goal: Goal) => {
      setGoals((prev) => prev.filter((g) => g.id !== goal.id));
      queueDelete({
        message: "Goal deleted",
        rows: [`${TABLE}:${goal.id}`],
        commit: () => supabase.from(TABLE).delete().eq("id", goal.id),
        undo: () =>
          setGoals((prev) =>
            sortGoals([goal, ...prev.filter((g) => g.id !== goal.id)]),
          ),
        onError: (err) => fail("Couldn't delete the goal.", err),
      });
    },
    [fail],
  );

  return {
    goals,
    loading,
    error,
    dismissError: () => setError(null),
    addGoal,
    updateGoal,
    removeGoal,
  };
}
