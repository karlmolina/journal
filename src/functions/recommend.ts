import type { Exercise } from "../hooks/useExercises";
import type { Workout } from "../hooks/useWorkouts";
import type { ExerciseRating } from "../hooks/useExerciseRatings";
import { nameKey } from "./exerciseName";
import {
  needsMissingEquipment,
  trainedGroups,
  type Lookup,
} from "./planEditor";

// Exercises to pick from instead of following the plan: ones that work
// muscles that have had time off since the last few workouts, that you
// haven't done lately (or ever), and that you've rated well. Ones you rated 1
// or 2 stars or marked as disliked are left out.

export interface Recommendation {
  exercise: Exercise;
  // Why it's here, like ["Hamstrings rested 3 days", "New to you"].
  reasons: string[];
  rating?: ExerciseRating;
  score: number;
}

const DAY = 86_400_000;
const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
// Calendar days between then and now: 0 today, 1 yesterday.
const daysAgo = (then: number, now: number) =>
  Math.round((startOfDay(now) - startOfDay(then)) / DAY);

const GROUP_LABELS: Record<string, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  arms: "Arms",
  core: "Core",
  glutes: "Glutes",
  quads: "Quads",
  hamstrings: "Hamstrings",
  calves: "Calves",
  ankles: "Ankles",
};
const groupLabel = (g: string) => GROUP_LABELS[g] ?? g;

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

// How many days since each muscle group and each exercise was last worked.
export function recentWork(history: Workout[], lookup: Lookup, now: number) {
  const groups = new Map<string, number>();
  const exercises = new Map<string, number>();
  for (const w of history) {
    if (w.activity) continue;
    const d = daysAgo(Date.parse(w.started_at), now);
    for (const s of w.workout_sets) {
      const k = nameKey(s.exercise_name);
      if (!exercises.has(k) || exercises.get(k)! > d) exercises.set(k, d);
      for (const g of trainedGroups(s.exercise_name, lookup))
        if (!groups.has(g) || groups.get(g)! > d) groups.set(g, d);
    }
  }
  return { groups, exercises };
}

export function recommendExercises({
  library,
  history,
  lookup,
  ratingOf,
  disliked = [],
  spare = [],
  skip = [],
  now = Date.now(),
  count = 6,
}: {
  library: Exercise[];
  history: Workout[];
  lookup: Lookup;
  ratingOf: (name: string) => ExerciseRating | undefined;
  disliked?: string[];
  // Exercises whose muscles are left alone: the rest of today's plan day, and
  // the next plan day, so they're fresh for it.
  spare?: string[];
  // Exercises already in today's workout.
  skip?: string[];
  now?: number;
  count?: number;
}): Recommendation[] {
  const { groups, exercises } = recentWork(history, lookup, now);
  const dislikedKeys = new Set(disliked.map(nameKey));
  const skipKeys = new Set(skip.map(nameKey));
  const spared = new Set(spare.flatMap((n) => trainedGroups(n, lookup)));
  const scored: (Recommendation & { main: string | null })[] = [];

  for (const e of library) {
    const k = nameKey(e.name);
    if (e.category === "cardio" || needsMissingEquipment(e)) continue;
    if (dislikedKeys.has(k) || skipKeys.has(k)) continue;
    const rating = ratingOf(e.name);
    if (rating && rating.rating <= 2) continue;

    const reasons: string[] = [];
    let score = 0;
    const trained = trainedGroups(e.name, lookup);
    const main = trained[0] ?? null;
    if (main) {
      const rested = groups.get(main);
      // Worked today or yesterday: not fresh, so not today.
      if (rested != null && rested <= 1) continue;
      // Worked today or by the next plan day: left alone.
      if (spared.has(main)) continue;
      score += Math.min(rested ?? 5, 5) * 2;
      reasons.push(
        rested == null || rested >= 5
          ? `${groupLabel(main)} fresh`
          : `${groupLabel(main)} rested ${plural(rested, "day")}`,
      );
      // A muscle it works along the way that's still tired.
      for (const g of trained.slice(1))
        if ((groups.get(g) ?? 9) <= 1 || spared.has(g)) score -= 2;
    } else {
      // Stretches and mobility drills: fine any day, a few at most.
      score += 3;
    }

    const last = exercises.get(k);
    if (last == null) {
      score += 4;
      reasons.push("New to you");
    } else if (last >= 14) {
      score += 3;
      reasons.push(`Last done ${plural(Math.floor(last / 7), "week")} ago`);
    } else if (last >= 7) {
      score += 1;
    } else if (last <= 3) {
      score -= 4;
    }

    if (rating) {
      score += (rating.rating - 3) * 2.5;
      reasons.push(`You rated it ${rating.rating}★`);
    }
    scored.push({ exercise: e, reasons, rating, score, main });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score || a.exercise.name.localeCompare(b.exercise.name),
  );

  // A spread: at most two for one muscle, and two stretches or drills.
  const picked: Recommendation[] = [];
  const perGroup = new Map<string, number>();
  for (const r of scored) {
    if (picked.length >= count) break;
    const g = r.main ?? "none";
    const n = perGroup.get(g) ?? 0;
    if (n >= 2) continue;
    perGroup.set(g, n + 1);
    picked.push({
      exercise: r.exercise,
      reasons: r.reasons,
      rating: r.rating,
      score: r.score,
    });
  }
  return picked;
}
