import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HomeExercises from "./HomeExercises";
import type { WorkoutPlan } from "../../hooks/useWorkoutPlans";
import { isHomePlan } from "../../functions/planProgress";

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" } }),
}));

const home = {
  id: "h1",
  goals: "",
  days_per_week: 1,
  minutes_per_session: 30,
  equipment: null,
  revised_from: null,
  instruction: null,
  created_at: "2026-12-04T00:00:00Z",
  plan: {
    title: "At home",
    summary: "",
    safety_notes: [],
    kind: "home",
    sessions: [
      {
        day: "Home",
        focus: "At home",
        duration_minutes: 0,
        exercises: [
          {
            name: "Band pull-apart",
            sets: 2,
            reps: "15",
            rest_seconds: 30,
            notes: "",
          },
        ],
      },
    ],
  },
} as WorkoutPlan;

describe("home exercises", () => {
  it("is kept apart from the weekly plan", () => {
    expect(isHomePlan(home)).toBe(true);
    expect(
      isHomePlan({ ...home, plan: { ...home.plan, kind: undefined } }),
    ).toBe(false);
  });

  it("starts with an add button and adds the first exercise", async () => {
    const onAdd = vi.fn().mockResolvedValue(true);
    render(
      <HomeExercises
        plan={undefined}
        inProgress={false}
        suggestions={[]}
        onAdd={onAdd}
        onRemove={() => {}}
        onStart={() => {}}
      />,
    );
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "+ Add exercise" }),
    );
    await userEvent.type(
      screen.getByPlaceholderText(/Exercise, like/),
      "Cat-cow",
    );
    await userEvent.click(screen.getByRole("button", { name: "Add to home" }));
    expect(onAdd).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Cat-cow", sets: 3 }),
    );
  });

  it("lists, removes and starts", async () => {
    const onRemove = vi.fn();
    const onStart = vi.fn();
    render(
      <HomeExercises
        plan={home}
        inProgress={false}
        suggestions={[]}
        onAdd={vi.fn()}
        onRemove={onRemove}
        onStart={onStart}
      />,
    );
    expect(screen.getByText("Band pull-apart")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Remove Band pull-apart from home exercises",
      }),
    );
    expect(onRemove).toHaveBeenCalledWith(0);
    await userEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(onStart).toHaveBeenCalled();
  });
});
