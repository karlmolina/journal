import type { Exercise } from "../hooks/useExercises";
import type { Injury } from "../hooks/useInjuries";
import type { PlannedExercise, PlannedSession } from "../hooks/useWorkoutPlans";
import type { PlanChanges } from "../hooks/useWorkouts";
import { guessBodyParts } from "./bodyPartScores";
import { libraryRegion, placeLabel } from "./bodyRegions";
import { nameKey } from "./exerciseName";
import {
  plannedSeconds,
  remapPlanChanges,
  supersetLetter,
  workoutOrder,
} from "./planProgress";

// Guidance for editing a plan by hand: which muscle groups each day trains,
// where the same group is trained two days in a row (no day to recover), and
// exercises to add that suit your injuries or give a muscle its day off.

export type Lookup = (name: string) => Exercise | undefined;

// The muscle groups an exercise trains, its main one first. Stretches,
// mobility drills and cardio don't need a day off afterwards.
export function trainedGroups(name: string, lookup: Lookup): string[] {
  const e = lookup(name);
  if (e && e.category !== "strength" && e.category !== "stability") return [];
  const regions =
    e && e.body_regions.length > 0 ? e.body_regions : guessBodyParts(name);
  return [
    ...new Set(
      regions.flatMap((r) => (RECOVERY_GROUPS[r] ? [RECOVERY_GROUPS[r]] : [])),
    ),
  ];
}

// The muscles that need a day off, by library region. Legs are split into
// their own muscles; a knee exercise works the quads.
const RECOVERY_GROUPS: Record<string, string> = {
  chest: "chest",
  upper_back: "back",
  mid_back: "back",
  lower_back: "back",
  neck: "back",
  shoulder: "shoulders",
  arms: "arms",
  elbow: "arms",
  wrist_hand: "arms",
  core: "core",
  glute: "glutes",
  hip: "glutes",
  quad: "quads",
  knee: "quads",
  hamstring: "hamstrings",
  calf: "calves",
  ankle_foot: "ankles",
};

// How hard a day works a group: as an exercise's main group, or only along
// the way (a bench press's arms).
export type Load = "main" | "some";

export function dayLoad(
  session: PlannedSession,
  lookup: Lookup,
): Map<string, Load> {
  const load = new Map<string, Load>();
  for (const e of session.exercises)
    trainedGroups(e.name, lookup).forEach((g, i) => {
      if (i === 0) load.set(g, "main");
      else if (!load.has(g)) load.set(g, "some");
    });
  return load;
}

// The days right before and after a day. Days are done in order and start
// over after the last, so the last day's next day is Day 1.
export function neighborDays(day: number, count: number): number[] {
  if (count <= 1) return [];
  if (count === 2) return [1 - day];
  return [(day - 1 + count) % count, (day + 1) % count];
}

// The days next to `day` that also train `group` as a main group.
export function backToBack(
  day: number,
  group: string,
  loads: Map<string, Load>[],
): number[] {
  return neighborDays(day, loads.length).filter(
    (d) => loads[d].get(group) === "main",
  );
}

export interface RecoveryConflict {
  group: string;
  // Two days in a row, in plan order (the last day before Day 1).
  days: [number, number];
}

// Every group trained as a main group on two days in a row.
export function recoveryConflicts(
  loads: Map<string, Load>[],
): RecoveryConflict[] {
  const n = loads.length;
  const pairs: [number, number][] = [];
  for (let d = 0; d + 1 < n; d++) pairs.push([d, d + 1]);
  if (n > 2) pairs.push([n - 1, 0]);
  const conflicts: RecoveryConflict[] = [];
  for (const [a, b] of pairs)
    for (const [group, load] of loads[a])
      if (load === "main" && loads[b].get(group) === "main")
        conflicts.push({ group, days: [a, b] });
  return conflicts;
}

// About how long a day takes: each set's work (its time, else about 40
// seconds; both sides for one side at a time) plus its rest, and a superset
// rests once a round.
export function estimateMinutes(
  exercises: PlannedExercise[],
  lookup: Lookup,
): number {
  let seconds = 0;
  for (let j = 0; j < exercises.length; j++) {
    const e = exercises[j];
    const sides = (e.unilateral ?? lookup(e.name)?.unilateral) ? 2 : 1;
    const work = (plannedSeconds(e.reps) ?? 40) * sides;
    const letter = supersetLetter(e);
    const lastOfRound =
      !letter ||
      supersetLetter(exercises[j + 1] ?? e) !== letter ||
      j + 1 >= exercises.length;
    seconds += e.sets * (work + (lastOfRound ? e.rest_seconds : 0));
  }
  return Math.round(seconds / 60);
}

// No bands or sled in this gym.
const MISSING_EQUIPMENT = /\bband|sled\b/i;
export const needsMissingEquipment = (
  e: Pick<Exercise, "name" | "equipment">,
) =>
  MISSING_EQUIPMENT.test(e.name) || MISSING_EQUIPMENT.test(e.equipment ?? "");

// Holds: planks, wall sits, isometrics, timed sets.
export const isIsometric = (e: Pick<Exercise, "name" | "dosage">) =>
  /isometric|\bhold|plank|wall sit|dead hang|copenhagen|\bsec\b/i.test(
    `${e.name} ${e.dosage ?? ""}`,
  );

// A library dosage like "3 × 12 each side" as sets and reps.
export function fromDosage(dosage: string | null): {
  sets: number;
  reps: string;
} {
  const m = dosage?.match(/^\s*(\d+)\s*[×x]\s*(.+)$/);
  if (m) return { sets: Number(m[1]), reps: m[2].trim() };
  return { sets: 3, reps: dosage?.trim() || "10" };
}

export interface Suggestion {
  name: string;
  // Why it's here, like "For your left knee" or "Hold · Core".
  reason: string;
  for_injury: boolean;
  exercise: PlannedExercise;
}

export const asPlanned = (e: Exercise): PlannedExercise => ({
  name: e.name,
  ...fromDosage(e.dosage),
  rest_seconds: 45,
  notes: "",
  weight: null,
  unilateral: e.unilateral,
});

// The injuries still healing, with the library's rehab and prevention moves
// for each (bands and sled left out).
export function injuryExercises(injuries: Injury[], library: Exercise[]) {
  return injuries
    .filter((i) => !i.healed_on)
    .map((injury) => {
      const region = libraryRegion(injury.region);
      return {
        injury,
        label: placeLabel(injury.region, injury.side),
        pain: injury.injury_checkins.at(-1)?.pain ?? null,
        exercises: library
          .filter(
            (e) =>
              e.purposes.length > 0 &&
              e.body_regions.includes(region) &&
              !needsMissingEquipment(e),
          )
          .sort(
            (a, b) =>
              Number(isIsometric(b)) - Number(isIsometric(a)) ||
              Number(b.purposes.includes("healing")) -
                Number(a.purposes.includes("healing")),
          ),
      };
    });
}

// Exercises to add to `day`: rehab for your injuries first, then ones whose
// main muscle isn't trained the day before or after, holds first. Leaves out
// anything already in the plan, so no day repeats another's.
export function suggestionsFor(
  day: number,
  sessions: PlannedSession[],
  library: Exercise[],
  injuries: Injury[],
  lookup: Lookup,
  limit = 8,
): Suggestion[] {
  const inPlan = new Set(
    sessions.flatMap((s) => s.exercises.map((e) => nameKey(e.name))),
  );
  const loads = sessions.map((s) => dayLoad(s, lookup));
  const rested = (e: Exercise) => {
    const main = trainedGroups(e.name, lookup)[0];
    return !main || backToBack(day, main, loads).length === 0;
  };
  const out: Suggestion[] = [];
  const taken = new Set<string>();
  const add = (e: Exercise, reason: string, for_injury: boolean) => {
    const k = nameKey(e.name);
    if (inPlan.has(k) || taken.has(k)) return;
    taken.add(k);
    out.push({ name: e.name, reason, for_injury, exercise: asPlanned(e) });
  };
  // Rehab stays on offer next to a day on the same muscle (light holds
  // often are), but after the ones that leave it a day off, and says so.
  for (const { label, exercises } of injuryExercises(injuries, library))
    [...exercises.filter(rested), ...exercises.filter((e) => !rested(e))]
      .slice(0, 4)
      .forEach((e) =>
        add(
          e,
          `For your ${label.toLowerCase()}${rested(e) ? "" : " · no day off"}`,
          true,
        ),
      );
  const injuryCount = out.length;
  const today = loads[day];
  library
    .filter(
      (e) =>
        (e.category === "strength" || e.category === "stability") &&
        !needsMissingEquipment(e) &&
        rested(e),
    )
    .map((e) => ({ e, main: trainedGroups(e.name, lookup)[0] }))
    .filter(({ main }) => main)
    .sort(
      (a, b) =>
        Number(isIsometric(b.e)) - Number(isIsometric(a.e)) ||
        // Fits what the day already trains.
        Number(today?.has(b.main)) - Number(today?.has(a.main)),
    )
    .forEach(({ e, main }) =>
      add(e, `${isIsometric(e) ? "Hold · " : ""}${groupName(main)}`, false),
    );
  // Room for a few of each kind.
  const injury = out.slice(0, injuryCount).slice(0, Math.ceil(limit / 2));
  return [...injury, ...out.slice(injuryCount)].slice(0, limit);
}

const GROUP_NAMES: Record<string, string> = {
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
export const groupName = (g: string) => GROUP_NAMES[g] ?? g;
// The order rows show in.
export const GROUP_ORDER = Object.keys(GROUP_NAMES);

// The day an exercise fits best: one where its main muscle gets a day off on
// both sides, then the shortest.
export function bestDay(
  name: string,
  sessions: PlannedSession[],
  lookup: Lookup,
): number {
  const loads = sessions.map((s) => dayLoad(s, lookup));
  const main = trainedGroups(name, lookup)[0];
  const score = (d: number) =>
    (main ? backToBack(d, main, loads).length * 100 : 0) +
    sessions[d].exercises.length;
  return sessions.reduce(
    (best, _, d) => (score(d) < score(best) ? d : best),
    0,
  );
}

// The day's exercises without the one at `index`. A superset left with one
// exercise isn't a superset anymore.
export function withoutExercise(
  exercises: PlannedExercise[],
  index: number,
): PlannedExercise[] {
  const rest = exercises.filter((_, j) => j !== index);
  const letter = supersetLetter(exercises[index]);
  if (!letter) return rest;
  const left = rest.filter((e) => supersetLetter(e) === letter);
  return left.length === 1
    ? rest.map((e) => (e === left[0] ? { ...e, superset: "" } : e))
    : rest;
}

// After the exercise at `index` was taken out of a plan day: the ones after
// it move up one, and its own changes are gone (-1).
export const removedAt = (index: number) => (i: number) =>
  i < index ? i : i === index ? -1 : i - 1;

// After an exercise was put back at `index`.
export const insertedAt = (index: number) => (i: number) =>
  i >= index ? i + 1 : i;

// remapPlanChanges, dropping whatever pointed at a removed exercise.
export function remapWithout(
  changes: PlanChanges,
  to: (i: number) => number,
): PlanChanges {
  const mapped = remapPlanChanges(changes, to);
  const keep = <T>(o?: Record<string, T>) =>
    o && Object.fromEntries(Object.entries(o).filter(([k]) => k !== "-1"));
  return {
    ...mapped,
    swaps: keep(mapped.swaps) ?? {},
    ended: (mapped.ended ?? []).filter((i) => i >= 0),
    sides: keep(mapped.sides) ?? {},
    ...(mapped.removed && {
      removed: mapped.removed.filter((i) => i >= 0),
    }),
    ...(mapped.order && { order: mapped.order.filter((i) => i >= 0) }),
    ...(mapped.sets && { sets: keep(mapped.sets) }),
    ...(mapped.edits && { edits: keep(mapped.edits) }),
  };
}

// Superset letters as A, B, C... in order, one per run of two or more; an
// exercise on its own has none.
export function relabelSupersets(
  exercises: PlannedExercise[],
): PlannedExercise[] {
  const out = exercises.map((e) => ({ ...e }));
  let next = 0;
  let j = 0;
  while (j < out.length) {
    const letter = supersetLetter(out[j]);
    let k = j + 1;
    if (letter) while (k < out.length && supersetLetter(out[k]) === letter) k++;
    const label = k - j > 1 ? String.fromCharCode(65 + next++) : "";
    for (let m = j; m < k; m++)
      if (out[m].superset !== undefined || label) out[m].superset = label;
    j = k;
  }
  return out;
}

// The exercise at `index` and the one after it, with their supersets, made
// one superset (or circuit).
export function supersetWithNext(
  exercises: PlannedExercise[],
  index: number,
): PlannedExercise[] {
  if (index + 1 >= exercises.length) return exercises;
  const join = (j: number) => {
    const letter = supersetLetter(exercises[j]);
    return letter
      ? exercises.flatMap((e, k) => (supersetLetter(e) === letter ? [k] : []))
      : [j];
  };
  const members = new Set([...join(index), ...join(index + 1)]);
  return relabelSupersets(
    exercises.map((e, k) => (members.has(k) ? { ...e, superset: "#" } : e)),
  );
}

// Takes the exercise at `index` out of its superset. From the middle of a
// circuit it moves to just after it, so the rest stay together. `from[i]` is
// where the exercise now at i used to be.
export function leaveSuperset(
  exercises: PlannedExercise[],
  index: number,
): { exercises: PlannedExercise[]; from: number[] } {
  const letter = supersetLetter(exercises[index]);
  let end = index;
  while (
    end + 1 < exercises.length &&
    supersetLetter(exercises[end + 1]) === letter
  )
    end++;
  const from = exercises.map((_, k) => k);
  from.splice(end, 0, ...from.splice(index, 1));
  const moved = from.map((k) =>
    k === index ? { ...exercises[k], superset: "" } : exercises[k],
  );
  return { exercises: relabelSupersets(moved), from };
}

// The body regions an exercise works: the library's, else a guess from its
// name.
export function exerciseRegions(name: string, lookup: Lookup): string[] {
  const e = lookup(name);
  return e && e.body_regions.length > 0 ? e.body_regions : guessBodyParts(name);
}

// For each injury still healing, the exercises picked that work its region.
export function injuryCoverage(
  names: string[],
  injuries: Injury[],
  lookup: Lookup,
) {
  return injuries
    .filter((i) => !i.healed_on)
    .map((injury) => {
      const region = libraryRegion(injury.region);
      return {
        injury,
        label: placeLabel(injury.region, injury.side),
        exercises: names.filter((n) =>
          exerciseRegions(n, lookup).includes(region),
        ),
      };
    });
}

// How many of the exercises picked train each muscle group as their main
// one, in GROUP_ORDER.
export function groupCounts(names: string[], lookup: Lookup) {
  const counts = new Map<string, number>();
  for (const n of names) {
    const main = trainedGroups(n, lookup)[0];
    if (main) counts.set(main, (counts.get(main) ?? 0) + 1);
  }
  return GROUP_ORDER.filter((g) => counts.has(g)).map((g) => ({
    group: g,
    count: counts.get(g)!,
  }));
}

// Pairs of days in a row, the last day before Day 1 (see recoveryConflicts).
function dayPairs(n: number): [number, number][] {
  const pairs: [number, number][] = [];
  for (let d = 0; d + 1 < n; d++) pairs.push([d, d + 1]);
  if (n > 2) pairs.push([n - 1, 0]);
  return pairs;
}

// Spreads exercises over `dayCount` days: about as many on each day, and no
// muscle trained as the main one on two days in a row (Day 1 follows the
// last). A muscle's exercises go together on the same days where they can,
// which leaves it days off in between. Gives each day's names, in the order
// they were picked. Where a muscle can't get a day off (more days with it
// than fit), it keeps the fewest days back to back.
export function spreadAcrossDays(
  names: string[],
  dayCount: number,
  lookup: Lookup,
): string[][] {
  const n = Math.max(1, Math.floor(dayCount));
  const mains = names.map((name) => trainedGroups(name, lookup)[0]);
  const pairs = dayPairs(n);

  // How bad a spread of the exercises at `which` (on `days`) is: a muscle
  // back to back counts most, then uneven days, then mixing muscles on a day.
  const cost = (which: number[], days: number[]) => {
    const groups = Array.from({ length: n }, () => new Set<string>());
    const counts = new Array<number>(n).fill(0);
    which.forEach((i, k) => {
      counts[days[k]]++;
      if (mains[i]) groups[days[k]].add(mains[i]);
    });
    let clashes = 0;
    for (const [a, b] of pairs)
      for (const g of groups[a]) if (groups[b].has(g)) clashes++;
    const mean = which.length / n;
    const uneven = counts.reduce((sum, c) => sum + (c - mean) ** 2, 0);
    const mixed = groups.reduce((sum, g) => sum + g.size, 0);
    return clashes * 1000 + uneven * 10 + mixed;
  };

  // The muscles with the most exercises go first, each exercise to the
  // best day for the ones placed so far.
  const frequency = new Map<string, number>();
  for (const g of mains) if (g) frequency.set(g, (frequency.get(g) ?? 0) + 1);
  const often = (i: number) => (mains[i] ? frequency.get(mains[i])! : 0);
  const order = names
    .map((_, i) => i)
    .sort(
      (a, b) =>
        often(b) - often(a) ||
        (mains[a] ?? "").localeCompare(mains[b] ?? "") ||
        a - b,
    );
  const placed: number[] = [];
  const assign: number[] = [];
  for (const i of order) {
    let best = 0;
    let bestCost = Infinity;
    for (let d = 0; d < n; d++) {
      const c = cost([...placed, i], [...assign, d]);
      if (c < bestCost) [best, bestCost] = [d, c];
    }
    placed.push(i);
    assign.push(best);
  }

  // Then moves and swaps, while any makes it better.
  let current = cost(placed, assign);
  const tryIt = (undo: () => void) => {
    const c = cost(placed, assign);
    if (c < current) {
      current = c;
      return true;
    }
    undo();
    return false;
  };
  for (let round = 0; round < 50; round++) {
    let better = false;
    for (let k = 0; k < assign.length; k++)
      for (let d = 0; d < n; d++) {
        const was = assign[k];
        if (was === d) continue;
        assign[k] = d;
        if (tryIt(() => (assign[k] = was))) better = true;
      }
    for (let k = 0; k < assign.length; k++)
      for (let m = k + 1; m < assign.length; m++) {
        if (assign[k] === assign[m]) continue;
        const swap = () => ([assign[k], assign[m]] = [assign[m], assign[k]]);
        swap();
        if (tryIt(swap)) better = true;
      }
    if (!better) break;
  }

  const days: string[][] = Array.from({ length: n }, () => []);
  const dayOf = new Map(placed.map((i, k) => [i, assign[k]]));
  names.forEach((name, i) => days[dayOf.get(i)!].push(name));
  return days;
}

// A day's focus from its main muscles, most exercises first.
export function dayFocus(names: string[], lookup: Lookup): string {
  const top = groupCounts(names, lookup)
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((g) => groupName(g.group));
  return top.length > 0 ? top.join(", ") : "Mixed";
}

// Plan days from the spread: each exercise as the plan had it (sets, reps,
// weight, goal), else as the library doses it. Supersets don't carry over,
// since their partners may be on other days now.
export function sessionsFrom(
  days: string[][],
  current: PlannedExercise[],
  lookup: Lookup,
): PlannedSession[] {
  const had = new Map(current.map((e) => [nameKey(e.name), e]));
  return days.map((names, d) => {
    const exercises = names.map((name): PlannedExercise => {
      const old = had.get(nameKey(name));
      if (old) return { ...old, superset: "" };
      const found = lookup(name);
      return found
        ? asPlanned(found)
        : {
            name,
            sets: 3,
            reps: "10",
            rest_seconds: 45,
            notes: "",
            weight: null,
          };
    });
    return {
      day: `Day ${d + 1}`,
      focus: dayFocus(names, lookup),
      duration_minutes: estimateMinutes(exercises, lookup),
      exercises,
    };
  });
}

// A running workout's changes after the exercise at `index` was taken out
// of its plan day of `length` exercises for good. Without sets done today it
// goes from today too; with some (`keepToday`), it stays today, in its
// place, as an exercise added just today and ended with the sets it has.
export function removeFromPlanDay(
  changes: PlanChanges | null,
  length: number,
  index: number,
  exercise: PlannedExercise,
  keepToday: boolean,
): PlanChanges {
  const added = changes?.added ?? [];
  const kept = length - 1 + added.length;
  const to = (i: number) =>
    i < index ? i : i === index ? (keepToday ? kept : -1) : i - 1;
  // Today's order as it was, so nothing moves.
  const order = workoutOrder(changes, length + added.length);
  const mapped = remapWithout({ ...changes, order }, to);
  if (!keepToday) return mapped;
  return {
    ...mapped,
    added: [...added, { ...exercise, superset: "", disliked: undefined }],
    ended: [...(mapped.ended ?? []).filter((i) => i !== kept), kept],
  };
}
