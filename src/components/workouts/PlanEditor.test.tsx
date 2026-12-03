import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PlanEditor from "./PlanEditor";
import type { Exercise } from "../../hooks/useExercises";
import type { Injury } from "../../hooks/useInjuries";
import type { PlannedExercise, WorkoutPlan } from "../../hooks/useWorkoutPlans";

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" } }),
}));

const ex = (name: string): PlannedExercise => ({
  name,
  sets: 3,
  reps: "10",
  rest_seconds: 60,
  notes: "",
});
const plan: WorkoutPlan = {
  id: "p1",
  goals: "",
  days_per_week: 3,
  minutes_per_session: 30,
  equipment: null,
  revised_from: null,
  instruction: null,
  created_at: "2026-11-01T00:00:00Z",
  plan: {
    title: "Strength",
    summary: "",
    safety_notes: [],
    sessions: [
      {
        day: "",
        focus: "Legs",
        duration_minutes: 30,
        exercises: [ex("Back squat")],
      },
      {
        day: "",
        focus: "More legs",
        duration_minutes: 30,
        exercises: [ex("Leg press")],
      },
      {
        day: "",
        focus: "Pull",
        duration_minutes: 30,
        exercises: [ex("Pull-up")],
      },
    ],
  },
};
const library: Exercise[] = [
  {
    id: "e1",
    user_id: null,
    name: "Spanish squat",
    category: "strength",
    purposes: ["healing"],
    body_regions: ["knee", "quad"],
    dosage: "5 × 45 sec hold",
    equipment: null,
    description: null,
    steps: [],
    unilateral: false,
  },
];
const knee: Injury = {
  id: "i1",
  region: "knee",
  side: "left",
  name: "Patellar tendon",
  notes: null,
  started_on: "2026-11-01",
  healed_on: null,
  injury_checkins: [
    {
      id: "c1",
      injury_id: "i1",
      checked_on: "2026-11-20",
      pain: 3,
      notes: null,
    },
  ],
};

const setup = (more: Partial<Parameters<typeof PlanEditor>[0]> = {}) => {
  const props = {
    plan,
    library,
    injuries: [knee],
    lookup: (n: string) => library.find((e) => e.name === n),
    suggestions: [],
    onAdd: vi.fn(async () => true),
    onReplace: vi.fn(async () => true),
    onRemove: vi.fn(),
    onMove: vi.fn(),
    onMoveToDay: vi.fn(),
    onReshape: vi.fn(),
    onBuild: vi.fn(),
    onDone: vi.fn(),
    ...more,
  };
  render(<PlanEditor {...props} />);
  return props;
};

describe("Editing a plan by hand", () => {
  it("flags a muscle trained two days in a row", () => {
    setup();
    expect(
      screen.getByText(/Quads on Day 1 and Day 2, back to back/),
    ).toBeTruthy();
    const day1 = screen.getByRole("region", { name: "Day 1" });
    expect(
      within(day1).getByText(/Quads is trained on Day 2 too, with no day off/),
    ).toBeTruthy();
  });

  it("removes and moves exercises", async () => {
    const props = setup();
    const day2 = screen.getByRole("region", { name: "Day 2" });
    await userEvent.click(
      within(day2).getByRole("button", { name: /Leg press/ }),
    );
    await userEvent.click(
      within(day2).getByRole("button", { name: "Move to day" }),
    );
    const days = within(day2).getByRole("group", {
      name: "Move Leg press to another day",
    });
    // Day 1 is next to Day 2's legs... after the move, Day 3 is next to Day 1.
    expect(within(days).queryByRole("button", { name: /Day 2/ })).toBeNull();
    await userEvent.click(within(days).getByRole("button", { name: /Day 3/ }));
    expect(props.onMoveToDay).toHaveBeenCalledWith(1, 0, 2);
    await userEvent.click(
      within(day2).getByRole("button", { name: /Leg press/ }),
    );
    await userEvent.click(within(day2).getByRole("button", { name: "Remove" }));
    expect(props.onRemove).toHaveBeenCalledWith(1, 0);
  });

  it("opens the builder instead of listing injury rehab", async () => {
    const props = setup();
    expect(
      screen.queryByRole("region", { name: "For your injuries" }),
    ).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: /Pick exercises and spread them/ }),
    );
    expect(props.onBuild).toHaveBeenCalled();
  });

  it("still suggests rehab in a day's add form", async () => {
    const props = setup();
    const day3 = screen.getByRole("region", { name: "Day 3" });
    await userEvent.click(
      within(day3).getByRole("button", { name: "+ Add exercise" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Spanish squat/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: /^Add to Day/ }));
    expect(props.onAdd).toHaveBeenCalledWith(
      2,
      expect.objectContaining({
        name: "Spanish squat",
        sets: 5,
        reps: "45 sec hold",
      }),
    );
  });

  it("makes a superset with the next exercise and leaves it", async () => {
    const twoDays: WorkoutPlan = {
      ...plan,
      plan: {
        ...plan.plan,
        sessions: [
          {
            day: "",
            focus: "Pull",
            duration_minutes: 30,
            exercises: [ex("Row"), ex("Curl"), ex("Plank")],
          },
        ],
      },
    };
    const props = setup({ plan: twoDays });
    await userEvent.click(screen.getByRole("button", { name: /^Row/ }));
    await userEvent.click(
      screen.getByRole("button", { name: "Superset with next" }),
    );
    expect(props.onReshape).toHaveBeenCalledWith(0, [
      expect.objectContaining({ name: "Row", superset: "A" }),
      expect.objectContaining({ name: "Curl", superset: "A" }),
      expect.objectContaining({ name: "Plank" }),
    ]);
  });
});
