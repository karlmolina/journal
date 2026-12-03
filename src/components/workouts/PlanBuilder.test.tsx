import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PlanBuilder from "./PlanBuilder";
import type { Exercise } from "../../hooks/useExercises";
import type { Injury } from "../../hooks/useInjuries";
import type { PlannedSession } from "../../hooks/useWorkoutPlans";

vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" } }),
}));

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
const knee = {
  id: "i1",
  region: "knee",
  side: "left",
  name: "Sprain",
  notes: null,
  started_on: "2026-11-01",
  healed_on: null,
  injury_checkins: [],
} as unknown as Injury;

describe("building a plan from picked exercises", () => {
  it("shows injury coverage, spreads over the days and saves", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(s: PlannedSession[]) => Promise<boolean>>(
      async () => true,
    );
    render(
      <PlanBuilder
        scope="test-build"
        heading="New plan"
        initialNames={["Bench press", "Pull-up"]}
        initialDays={2}
        current={[]}
        library={library}
        injuries={[knee]}
        lookup={(n) => library.find((e) => e.name === n)}
        suggestions={[]}
        onSave={onSave}
        onCancel={() => {}}
      />,
    );

    const spread = screen.getByRole("region", { name: "How they spread" });
    expect(within(spread).getByText("None")).toBeTruthy();
    // The library's rehab for the knee, one tap to add.
    await user.click(
      within(spread).getByRole("button", { name: "+ Spanish squat" }),
    );
    expect(within(spread).queryByText("None")).toBeNull();

    await user.type(
      screen.getByPlaceholderText("Add an exercise"),
      "Back squat",
    );
    await user.click(screen.getByRole("button", { name: "Add" }));
    await user.click(
      screen.getByRole("button", { name: "Spread across 2 days" }),
    );
    await user.click(screen.getByRole("button", { name: "Save as my plan" }));

    const sessions = onSave.mock.calls[0][0];
    expect(sessions).toHaveLength(2);
    expect(
      sessions.flatMap((s) => s.exercises.map((e) => e.name)).sort(),
    ).toEqual(["Back squat", "Bench press", "Pull-up", "Spanish squat"]);
    // Both quads exercises on the same day.
    const squatDay = sessions.findIndex((s) =>
      s.exercises.some((e) => e.name === "Back squat"),
    );
    expect(sessions[squatDay].exercises.map((e) => e.name)).toContain(
      "Spanish squat",
    );
  });
});
