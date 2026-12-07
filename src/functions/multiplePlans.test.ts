import { describe, expect, it } from "vitest";
import type { PlannedExercise, WorkoutPlan } from "../hooks/useWorkoutPlans";
import { applyPlanChanges, currentPlans, dislikedNames } from "./planProgress";
import { removeFromPlanDay, withoutExercise } from "./planEditor";
import { buildPlanPrompt } from "./planPrompt";

const ex = (name: string, more: Partial<PlannedExercise> = {}) => ({
  name,
  sets: 3,
  reps: "8",
  rest_seconds: 60,
  notes: "",
  ...more,
});

const plan = (
  id: string,
  created_at: string,
  more: Partial<WorkoutPlan> = {},
  body: Partial<WorkoutPlan["plan"]> = {},
): WorkoutPlan => ({
  id,
  goals: "",
  days_per_week: 1,
  minutes_per_session: 30,
  equipment: null,
  revised_from: null,
  instruction: null,
  created_at,
  ...more,
  plan: {
    title: id,
    summary: "",
    safety_notes: [],
    sessions: [
      { day: "", focus: "Day", duration_minutes: 30, exercises: [ex("Squat")] },
    ],
    ...body,
  },
});

describe("following more than one plan", () => {
  it("keeps the latest version of each plan, oldest plan first, without stopped ones", () => {
    const gym1 = plan("gym1", "2026-10-01");
    const gym2 = plan("gym2", "2026-12-01", { revised_from: "gym1" });
    const home = plan("home", "2026-11-01");
    const old = plan("old", "2026-09-01", {}, { retired_at: "2026-11-02" });
    expect(currentPlans([gym2, home, gym1, old]).map((p) => p.id)).toEqual([
      "gym2",
      "home",
    ]);
  });
});

describe("exercises you don't like", () => {
  const disliked = plan(
    "p",
    "2026-10-01",
    {},
    {
      sessions: [
        {
          day: "",
          focus: "Legs",
          duration_minutes: 30,
          exercises: [ex("Squat"), ex("Leg extension", { disliked: true })],
        },
      ],
    },
  );

  it("are listed across plans", () => {
    expect(dislikedNames([disliked])).toEqual(["Leg extension"]);
  });

  const prompt = (currentPlan?: WorkoutPlan["plan"]) =>
    buildPlanPrompt({
      request: {
        goals: "",
        days_per_week: 1,
        minutes_per_session: 30,
        equipment: "",
      },
      injuries: [],
      workouts: [],
      exercises: [],
      currentPlan,
      instruction: currentPlan ? "Change it" : undefined,
      disliked: ["Leg extension"],
    });

  it("are replaced when the plan is changed", () => {
    expect(prompt(disliked.plan)).toContain(
      "Replace these with something else, I don't like them: Leg extension",
    );
  });

  it("are left out of a new plan", () => {
    expect(prompt()).toContain(
      "Don't use these, I don't like them: Leg extension",
    );
  });

  it("sends comments on days with the day they're about", () => {
    const text = prompt(
      plan(
        "p",
        "2026-12-01",
        {},
        {
          notes: [
            { text: "Knee felt off\non lunges", at: "2026-12-03", day: 1 },
            { text: "Too long", at: "2026-12-02", day: 0 },
            { text: "Love the holds", at: "2026-12-04" },
          ],
        },
      ).plan,
    );
    expect(text).toContain(
      "My notes on this plan (what I like and don't):\n- Love the holds\n- Day 1: Too long\n- Day 2: Knee felt off on lunges",
    );
  });
});

describe("taking an exercise out of the plan mid-workout", () => {
  const day = [ex("Squat"), ex("Lunge"), ex("Plank")];

  it("drops it from today too when none of its sets are done", () => {
    const changes = removeFromPlanDay(
      { ended: [2], added: [ex("Curl")] },
      3,
      1,
      day[1],
      false,
    );
    const today = applyPlanChanges(withoutExercise(day, 1), changes);
    expect(today.map((e) => [e.name, !!e.ended])).toEqual([
      ["Squat", false],
      ["Plank", true],
      ["Curl", false],
    ]);
  });

  it("keeps it today, ended in its place, once it has sets", () => {
    const changes = removeFromPlanDay(
      { swaps: { "0": "Front squat" } },
      3,
      1,
      day[1],
      true,
    );
    const today = applyPlanChanges(withoutExercise(day, 1), changes);
    expect(today.map((e) => [e.name, !!e.ended, !!e.added])).toEqual([
      ["Front squat", false, false],
      ["Lunge", true, true],
      ["Plank", false, false],
    ]);
  });
});
