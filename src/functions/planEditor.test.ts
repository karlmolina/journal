import { describe, expect, it } from "vitest";
import type { Exercise } from "../hooks/useExercises";
import type { Injury } from "../hooks/useInjuries";
import type { PlannedExercise, PlannedSession } from "../hooks/useWorkoutPlans";
import {
  bestDay,
  dayLoad,
  estimateMinutes,
  fromDosage,
  neighborDays,
  recoveryConflicts,
  remapWithout,
  removedAt,
  suggestionsFor,
  trainedGroups,
  withoutExercise,
  supersetWithNext,
  leaveSuperset,
  spreadAcrossDays,
  injuryCoverage,
  sessionsFrom,
} from "./planEditor";

const lib = (
  name: string,
  body_regions: string[],
  more: Partial<Exercise> = {},
): Exercise => ({
  id: name,
  user_id: null,
  name,
  category: "strength",
  purposes: [],
  body_regions,
  dosage: "3 × 10",
  equipment: null,
  description: null,
  steps: [],
  unilateral: false,
  ...more,
});
const library = [
  lib("Spanish squat", ["knee", "quad"], {
    purposes: ["healing"],
    dosage: "5 × 45 sec hold",
  }),
  lib("Band terminal knee extension", ["knee"], {
    purposes: ["healing"],
    equipment: "Resistance band",
  }),
  lib("Side plank", ["core"], { category: "stability", dosage: "3 × 30 sec" }),
  lib("Couch stretch", ["hip", "quad"], { category: "stretch" }),
  lib("Chest-supported row", ["upper_back", "arms"]),
];
const byName = new Map(library.map((e) => [e.name.toLowerCase(), e]));
const lookup = (name: string) => byName.get(name.toLowerCase());

const ex = (name: string, more: Partial<PlannedExercise> = {}) => ({
  name,
  sets: 3,
  reps: "10",
  rest_seconds: 60,
  notes: "",
  ...more,
});
const day = (...names: string[]): PlannedSession => ({
  day: "",
  focus: "",
  duration_minutes: 30,
  exercises: names.map((n) => ex(n)),
});

describe("trainedGroups", () => {
  it("uses the library, then guesses from the name", () => {
    expect(trainedGroups("Spanish squat", lookup)).toEqual(["quads"]);
    expect(trainedGroups("Back squat", lookup)).toEqual(["quads", "glutes"]);
    expect(trainedGroups("Chest supported cable row", lookup)[0]).toBe("back");
  });
  it("leaves out stretches and cardio", () => {
    expect(trainedGroups("Couch stretch", lookup)).toEqual([]);
    expect(trainedGroups("Treadmill run", lookup)).toEqual([]);
  });
});

describe("recovery between days", () => {
  it("counts the last day as next to Day 1", () => {
    expect(neighborDays(0, 4)).toEqual([3, 1]);
    expect(neighborDays(0, 2)).toEqual([1]);
    expect(neighborDays(0, 1)).toEqual([]);
  });
  it("flags a muscle trained as the main one two days in a row", () => {
    const loads = [
      day("Back squat", "Bench press"),
      day("Leg press"),
      day("Chest-supported row"),
    ].map((s) => dayLoad(s, lookup));
    expect(recoveryConflicts(loads)).toEqual([
      { group: "quads", days: [0, 1] },
    ]);
  });
  it("doesn't flag a muscle only worked along the way", () => {
    // Bench works arms; the row's main group is back.
    const loads = [day("Bench press"), day("Bicep curl")].map((s) =>
      dayLoad(s, lookup),
    );
    expect(loads[0].get("arms")).toBe("some");
    expect(recoveryConflicts(loads)).toEqual([]);
  });
  it("wraps the last day around to Day 1", () => {
    const loads = [day("Plank"), day("Bench press"), day("Side plank")].map(
      (s) => dayLoad(s, lookup),
    );
    expect(recoveryConflicts(loads)).toEqual([{ group: "core", days: [2, 0] }]);
  });
});

describe("suggestions", () => {
  const knee: Injury = {
    id: "i1",
    region: "knee",
    side: "left",
    name: null,
    notes: null,
    started_on: "2026-11-01",
    healed_on: null,
    injury_checkins: [],
  };
  it("puts rehab for injuries first, without bands or repeats", () => {
    const sessions = [day("Bench press"), day("Chest-supported row")];
    const s = suggestionsFor(0, sessions, library, [knee], lookup);
    expect(s[0]).toMatchObject({
      name: "Spanish squat",
      reason: "For your left knee",
      for_injury: true,
      exercise: { sets: 5, reps: "45 sec hold" },
    });
    const names = s.map((x) => x.name);
    expect(names).not.toContain("Band terminal knee extension");
    expect(names).not.toContain("Chest-supported row");
    expect(names).not.toContain("Couch stretch");
  });
  it("leaves out a muscle trained the day before or after", () => {
    const sessions = [day("Bench press"), day("Plank"), day("Pull-up")];
    const names = suggestionsFor(0, sessions, library, [], lookup).map(
      (x) => x.name,
    );
    expect(names).not.toContain("Side plank");
    expect(names).toContain("Spanish squat");
  });
  it("still offers rehab next to a day on the same muscle, last and marked", () => {
    const sessions = [day("Bench press"), day("Leg press")];
    const s = suggestionsFor(0, sessions, library, [knee], lookup);
    expect(s.find((x) => x.name === "Spanish squat")?.reason).toBe(
      "For your left knee · no day off",
    );
  });
  it("picks a day where the muscle gets a day off", () => {
    // Days 1 and 3 are next to the leg day.
    const sessions = [
      day("Bench press"),
      day("Leg press"),
      day("Row"),
      day("Curl"),
    ];
    expect([1, 3]).toContain(bestDay("Spanish squat", sessions, lookup));
  });
});

describe("editing helpers", () => {
  it("reads dosages", () => {
    expect(fromDosage("3 × 12 each side")).toEqual({
      sets: 3,
      reps: "12 each side",
    });
    expect(fromDosage("1 min each direction")).toEqual({
      sets: 3,
      reps: "1 min each direction",
    });
  });
  it("estimates a day's minutes", () => {
    expect(estimateMinutes([ex("Plank", { reps: "30 sec" })], lookup)).toBe(5);
    // A superset rests once a round.
    expect(
      estimateMinutes(
        [ex("A", { superset: "A" }), ex("B", { superset: "A" })],
        lookup,
      ),
    ).toBe(7);
  });
  it("undoes a superset left with one exercise", () => {
    const list = [
      ex("A", { superset: "A" }),
      ex("B", { superset: "A" }),
      ex("C"),
    ];
    expect(withoutExercise(list, 0).map((e) => [e.name, e.superset])).toEqual([
      ["B", ""],
      ["C", undefined],
    ]);
  });
  it("drops a removed exercise's changes and moves later ones up", () => {
    expect(
      remapWithout(
        {
          swaps: { "0": "X", "1": "Y", "2": "Z" },
          ended: [1, 2],
          order: [2, 1, 0],
          sets: { "1": 4 },
        },
        removedAt(1),
      ),
    ).toEqual({
      swaps: { "0": "X", "1": "Z" },
      ended: [1],
      sides: {},
      order: [1, 0],
      sets: {},
    });
  });
});

describe("supersets in the editor", () => {
  const letters = (list: PlannedExercise[]) =>
    list.map((e) => `${e.name}${e.superset ? `:${e.superset}` : ""}`);
  it("joins an exercise with the next, and grows a superset into a circuit", () => {
    const list = [
      ex("A"),
      ex("B"),
      ex("C", { superset: "C" }),
      ex("D", { superset: "C" }),
    ];
    expect(letters(supersetWithNext(list, 0))).toEqual([
      "A:A",
      "B:A",
      "C:B",
      "D:B",
    ]);
    expect(letters(supersetWithNext(list, 1))).toEqual([
      "A",
      "B:A",
      "C:A",
      "D:A",
    ]);
  });
  it("leaves a superset, moving out of the middle of a circuit", () => {
    const list = [
      ex("A", { superset: "A" }),
      ex("B", { superset: "A" }),
      ex("C", { superset: "A" }),
      ex("D"),
    ];
    const left = leaveSuperset(list, 1);
    expect(letters(left.exercises)).toEqual(["A:A", "C:A", "B", "D"]);
    expect(left.from).toEqual([0, 2, 1, 3]);
    expect(letters(leaveSuperset(list.slice(0, 2), 0).exercises)).toEqual([
      "B",
      "A",
    ]);
  });
});

describe("spreading picked exercises over the days", () => {
  const groupsOf = (days: string[][]) =>
    days.map((d) => new Set(d.map((n) => trainedGroups(n, lookup)[0])));

  it("evens out the days with no muscle two days in a row", () => {
    const names = [
      "Back squat",
      "Leg press",
      "Lunge",
      "Bench press",
      "Push-up",
      "Pull-up",
      "Chest-supported row",
      "Deadlift",
      "Side plank",
      "Dead bug",
      "Pallof press",
      "Calf raise",
    ];
    const days = spreadAcrossDays(names, 4, lookup);
    expect(days.flat().sort()).toEqual([...names].sort());
    for (const d of days) expect(d.length).toBe(3);
    const loads = days.map((d) => dayLoad(day(...d), lookup));
    expect(recoveryConflicts(loads)).toEqual([]);
    // Each muscle's exercises kept together where they fit.
    expect(groupsOf(days).filter((g) => g.has("quads")).length).toBe(1);
  });

  it("keeps the picked order within a day", () => {
    const days = spreadAcrossDays(["Back squat", "Leg press"], 1, lookup);
    expect(days).toEqual([["Back squat", "Leg press"]]);
  });

  it("keeps sets and weight of exercises already in the plan", () => {
    const [d] = sessionsFrom(
      [["Back squat", "Spanish squat", "Mystery move"]],
      [{ ...ex("back squat", { weight: 135, superset: "A" }) }],
      lookup,
    );
    expect(d.exercises[0]).toMatchObject({ weight: 135, superset: "" });
    expect(d.exercises[1]).toMatchObject({ sets: 5, reps: "45 sec hold" });
    expect(d.exercises[2]).toMatchObject({ sets: 3, reps: "10" });
    expect(d.day).toBe("Day 1");
  });

  it("counts the exercises that work each injury", () => {
    const knee = {
      id: "i1",
      region: "knee",
      side: "left",
      name: null,
      notes: null,
      started_on: "2026-11-01",
      healed_on: null,
      injury_checkins: [],
    } as unknown as Injury;
    const [c] = injuryCoverage(["Spanish squat", "Side plank"], [knee], lookup);
    expect(c.label).toBe("Left knee");
    expect(c.exercises).toEqual(["Spanish squat"]);
  });
});
