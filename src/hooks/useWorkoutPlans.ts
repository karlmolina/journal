import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { readUserCache, writeUserCache } from "../functions/userCache";
import { notDeleted, queueDelete } from "../functions/undoDelete";
import { reportError } from "../functions/reportError";

export interface PlannedExercise {
  name: string;
  sets: number;
  reps: string;
  rest_seconds: number;
  notes: string;
  // Progression fields; plans written before they existed don't have them.
  // Weight to use now and the goal's weight, in lb; null when not weighted.
  weight?: number | null;
  goal?: string;
  goal_weight?: number | null;
  // The rule for moving toward the goal.
  progression?: string;
  // Done one side at a time: each set is a left and a right.
  unilateral?: boolean;
  // Exercises sharing a letter ("A") are a superset; "" or missing is none.
  superset?: string;
  // You don't like it: marked for the next version of the plan to replace.
  disliked?: boolean;
}

export interface PlannedSession {
  day: string;
  focus: string;
  duration_minutes: number;
  exercises: PlannedExercise[];
}

// Something you think about the plan, like what you like or don't, kept for
// the next time it's changed.
export interface PlanNote {
  text: string;
  // When it was written, ISO.
  at: string;
  // The plan day (session index) it's about; missing for the whole plan.
  day?: number;
}

export interface WorkoutPlan {
  id: string;
  goals: string;
  days_per_week: number;
  minutes_per_session: number;
  equipment: string | null;
  plan: {
    title: string;
    summary: string;
    sessions: PlannedSession[];
    safety_notes: string[];
    // Your own notes on it; plans written before notes don't have them.
    notes?: PlanNote[];
    // When you stopped using it; it moves to earlier plans. You can follow
    // several plans at once until then.
    retired_at?: string;
  };
  // Set when an earlier plan was rewritten on request.
  revised_from: string | null;
  instruction: string | null;
  created_at: string;
}

export interface PlanRequest {
  goals: string;
  days_per_week: number;
  minutes_per_session: number;
  equipment: string;
}

const CACHE_KEY = "workout_plans";
const SELECT =
  "id, goals, days_per_week, minutes_per_session, equipment, plan, revised_from, instruction, created_at";

const readCache = (userId: string) =>
  readUserCache<WorkoutPlan[]>(CACHE_KEY, userId, []);

const writeCache = (userId: string, value: WorkoutPlan[]) =>
  writeUserCache(CACHE_KEY, userId, value);

export default function useWorkoutPlans(userId?: string) {
  const [plans, setPlans] = useState<WorkoutPlan[]>(() =>
    userId ? readCache(userId) : [],
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (userId) writeCache(userId, plans);
  }, [userId, plans]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    // Every plan you follow, however many versions came before them.
    supabase
      .from("workout_plans")
      .select(SELECT)
      .order("created_at", { ascending: false })
      .limit(60)
      .then(({ data, error }) => {
        if (cancelled) return;
        setLoading(false);
        if (error) {
          reportError(error, "useWorkoutPlans");
          setError("Couldn't load your plans.");
          return;
        }
        setPlans((data as WorkoutPlan[]).filter(notDeleted("workout_plans")));
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Saves a plan pasted from a chatbot, as new or as a revision of `from`.
  // Gives the new plan's id, or null when it couldn't be saved.
  const importPlan = useCallback(
    async (
      plan: WorkoutPlan["plan"],
      request: PlanRequest,
      revision?: { from: WorkoutPlan; instruction: string },
    ) => {
      setSaving(true);
      setError(null);
      const { data, error } = await supabase
        .from("workout_plans")
        .insert({
          goals: request.goals,
          // A revision can add or drop days.
          days_per_week: revision
            ? Math.min(Math.max(plan.sessions.length, 1), 7)
            : request.days_per_week,
          minutes_per_session: request.minutes_per_session,
          equipment: request.equipment || null,
          plan,
          revised_from: revision?.from.id ?? null,
          instruction: revision?.instruction ?? null,
        })
        .select(SELECT)
        .single();
      setSaving(false);
      if (error) {
        reportError(error, "useWorkoutPlans");
        setError("Couldn't save that plan. Try importing it again.");
        return null;
      }
      setPlans((prev) => [data as WorkoutPlan, ...prev]);
      return (data as WorkoutPlan).id;
    },
    [],
  );

  // Saves a change to the plan in place, not as a new version.
  const savePlan = useCallback(
    async (plan: WorkoutPlan, body: WorkoutPlan["plan"], failure: string) => {
      const updated: WorkoutPlan = { ...plan, plan: body };
      const put = (p: WorkoutPlan) =>
        setPlans((prev) => prev.map((q) => (q.id === p.id ? p : q)));
      put(updated);
      setError(null);
      const { data, error } = await supabase
        .from("workout_plans")
        .update({ plan: updated.plan })
        .eq("id", plan.id)
        .select("id");
      // No row back means nothing was allowed to change.
      if (error || data.length === 0) {
        reportError(error ?? "Plan update changed no rows", "useWorkoutPlans");
        put(plan);
        setError(failure);
        return false;
      }
      return true;
    },
    [],
  );

  // Saves plan days' exercises (by day index) in the plan itself, so every
  // later workout of those days has them.
  const saveSessions = useCallback(
    (
      plan: WorkoutPlan,
      days: Record<number, PlannedExercise[]>,
      failure: string,
    ) =>
      savePlan(
        plan,
        {
          ...plan.plan,
          sessions: plan.plan.sessions.map((s, i) =>
            days[i] ? { ...s, exercises: days[i] } : s,
          ),
        },
        failure,
      ),
    [savePlan],
  );

  const saveNotes = useCallback(
    (plan: WorkoutPlan, notes: PlanNote[], failure: string) =>
      savePlan(plan, { ...plan.plan, notes }, failure),
    [savePlan],
  );

  const rename = useCallback(
    (plan: WorkoutPlan, title: string) =>
      savePlan(plan, { ...plan.plan, title }, "Couldn't rename the plan."),
    [savePlan],
  );

  // Stops following a plan (it moves to earlier plans), or picks it back up.
  const setRetired = useCallback(
    (plan: WorkoutPlan, retired: boolean) => {
      const body = { ...plan.plan };
      if (retired) body.retired_at = new Date().toISOString();
      else delete body.retired_at;
      return savePlan(
        plan,
        body,
        retired
          ? "Couldn't stop that plan."
          : "Couldn't pick that plan back up.",
      );
    },
    [savePlan],
  );

  const saveSession = useCallback(
    (
      plan: WorkoutPlan,
      session: number,
      exercises: PlannedExercise[],
      failure: string,
    ) => saveSessions(plan, { [session]: exercises }, failure),
    [saveSessions],
  );

  // Added at the end so the exercises already there keep their places,
  // which workouts' swaps and ends point at.
  const addExercise = useCallback(
    (plan: WorkoutPlan, session: number, exercise: PlannedExercise) =>
      saveSession(
        plan,
        session,
        [...plan.plan.sessions[session].exercises, exercise],
        `Couldn't add ${exercise.name} to the plan.`,
      ),
    [saveSession],
  );

  const removePlan = useCallback((plan: WorkoutPlan) => {
    setPlans((prev) => prev.filter((p) => p.id !== plan.id));
    setError(null);
    queueDelete({
      message: "Plan deleted",
      rows: [`workout_plans:${plan.id}`],
      commit: () => supabase.from("workout_plans").delete().eq("id", plan.id),
      undo: () =>
        setPlans((prev) =>
          prev.some((p) => p.id === plan.id)
            ? prev
            : [...prev, plan].sort((a, b) =>
                b.created_at.localeCompare(a.created_at),
              ),
        ),
      onError: (error) => {
        reportError(error, "useWorkoutPlans");
        setError("Couldn't delete that plan.");
      },
    });
  }, []);

  return {
    plans,
    loading,
    saving,
    error,
    dismissError: () => setError(null),
    importPlan,
    addExercise,
    saveSession,
    saveSessions,
    saveNotes,
    rename,
    setRetired,
    removePlan,
  };
}
