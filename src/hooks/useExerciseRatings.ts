import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import { readUserCache, writeUserCache } from "../functions/userCache";
import { reportError } from "../functions/reportError";
import { nameKey } from "../functions/exerciseName";

// Your own 1 to 5 star rating of an exercise and why, by its name. Recommended
// exercises lean on them (see recommendExercises).
export interface ExerciseRating {
  name_key: string;
  rating: number;
  reason: string | null;
  updated_at: string;
}

const CACHE_KEY = "exercise_ratings";
const TABLE = "exercise_ratings";

export default function useExerciseRatings(userId?: string) {
  const [ratings, setRatings] = useState<ExerciseRating[]>(() =>
    userId ? readUserCache<ExerciseRating[]>(CACHE_KEY, userId, []) : [],
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (userId) writeUserCache(CACHE_KEY, userId, ratings);
  }, [userId, ratings]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    supabase
      .from(TABLE)
      .select("name_key, rating, reason, updated_at")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          reportError(error, "useExerciseRatings");
          setError("Couldn't load your exercise ratings.");
          return;
        }
        setRatings(data as ExerciseRating[]);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const byName = useMemo(
    () => new Map(ratings.map((r) => [r.name_key, r])),
    [ratings],
  );
  const ratingOf = useCallback(
    (name: string) => byName.get(nameKey(name)),
    [byName],
  );

  // Saves a rating (1 to 5) and why.
  const rate = useCallback(
    async (name: string, rating: number, reason: string) => {
      if (!userId) return false;
      const key = nameKey(name);
      const before = ratings;
      setError(null);
      const row: ExerciseRating = {
        name_key: key,
        rating,
        reason: reason.trim() || null,
        updated_at: new Date().toISOString(),
      };
      setRatings((prev) => [...prev.filter((r) => r.name_key !== key), row]);
      const { error } = await supabase
        .from(TABLE)
        .upsert({ ...row, user_id: userId });
      if (error) {
        setRatings(before);
        reportError(error, "useExerciseRatings");
        setError("Couldn't save that rating.");
        return false;
      }
      return true;
    },
    [userId, ratings],
  );

  return {
    ratings,
    ratingOf,
    rate,
    error,
    dismissError: () => setError(null),
  };
}
