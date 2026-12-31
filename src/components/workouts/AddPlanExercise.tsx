import type React from "react";
import { useState } from "react";
import ExerciseInput from "./ExerciseInput";
import type { PlannedExercise } from "../../hooks/useWorkoutPlans";
import { WEIGHT_UNIT } from "../../functions/workoutSets";
import useDragAdjust from "../../hooks/useDragAdjust";
import useDraft, { clearDraft } from "../../hooks/useDraft";
import { boldFieldClass } from "../styles";
import { plannedSeconds } from "../../functions/planProgress";

// A hold is timed ("30 sec"); otherwise each set counts reps.
const isHoldReps = (reps: string) => plannedSeconds(reps) != null;

// Reads like "3 sets": the number sits right up against its unit, and dragging
// on the box turns a scroll wheel of values.
const unitFieldClass =
  "flex flex-1 min-w-0 items-baseline gap-1 rounded-xl bg-base-content/8 px-3 py-2.5 transition focus-within:bg-base-content/12";
const unitInputClass =
  "w-full min-w-0 bg-transparent text-right font-semibold outline-none";
const unitClass =
  "shrink-0 text-sm font-medium text-base-content/45 dark:text-base-content/65";

const weightLabel = WEIGHT_UNIT === "lb" ? "lbs" : WEIGHT_UNIT;

// A form for one more exercise at the end of a plan day or a workout: pick
// one from the library or type a new name, with its sets, reps or time, rest
// and weight. Given an exercise, it edits that one instead.
export default function AddPlanExercise({
  submitLabel,
  draft,
  above,
  initial,
  suggestions,
  nameHint,
  onAdd,
  onCancel,
}: {
  // Like "Add to Day 2".
  submitLabel: string;
  // Where unsaved input is kept until it's added or cancelled.
  draft: string;
  // Shown over the fields, like a choice of where it goes.
  above?: React.ReactNode;
  // The exercise being edited, to start from.
  initial?: PlannedExercise;
  // Exercise names, most recent first.
  suggestions: string[];
  // Shown under the name, like a warning about the muscles it trains.
  nameHint?: (name: string) => React.ReactNode;
  onAdd: (exercise: PlannedExercise) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [name, setName] = useDraft(draft, "name", initial?.name ?? "");
  const [sets, setSets] = useDraft(draft, "sets", String(initial?.sets ?? 3));
  const [reps, setReps] = useDraft(draft, "reps", initial?.reps ?? "10");
  const [rest, setRest] = useDraft(
    draft,
    "rest",
    String(initial?.rest_seconds ?? 60),
  );
  const [weight, setWeight] = useDraft(
    draft,
    "weight",
    initial?.weight != null ? String(initial.weight) : "",
  );
  const [notes, setNotes] = useDraft(draft, "notes", initial?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const dragSets = useDragAdjust({
    value: sets,
    onChange: setSets,
    label: "Sets",
    min: 1,
  });
  const dragRest = useDragAdjust({
    value: rest,
    onChange: setRest,
    label: "Rest (seconds)",
    min: 0,
  });
  const dragWeight = useDragAdjust({
    value: weight,
    onChange: setWeight,
    label: `Weight (${weightLabel})`,
    // Below 0 is assisted, like a machine taking weight off dips.
  });

  const parsedSets = /^\s*[1-9]\d*\s*$/.test(sets) ? Number(sets) : null;
  const parsedRest = /^\s*\d+\s*$/.test(rest) ? Number(rest) : null;
  const parsedWeight = /^\s*-?\d+(\.\d+)?\s*$/.test(weight)
    ? Number(weight)
    : null;
  const invalid =
    parsedSets === null ||
    parsedRest === null ||
    (weight.trim() !== "" && parsedWeight === null);
  const canAdd = name.trim() !== "" && reps.trim() !== "" && !invalid;
  const hold = isHoldReps(reps);
  // Switching keeps the number when it makes sense: 10 reps becomes a
  // 30 sec hold, a 45 sec hold becomes 10 reps.
  const setHold = (on: boolean) => {
    if (on === hold) return;
    const n = Number(reps.match(/\d+/)?.[0]);
    setReps(
      on
        ? `${n >= 15 ? n : 30} sec`
        : String(n > 0 && n <= 30 && !hold ? n : 10),
    );
  };

  return (
    <form
      className="flex flex-col gap-2 rounded-xl bg-base-content/5 p-3 animate-expand-in"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!canAdd || saving) return;
        setSaving(true);
        const ok = await onAdd({
          name: name.trim(),
          sets: parsedSets!,
          reps: reps.trim(),
          rest_seconds: parsedRest!,
          notes: notes.trim(),
          weight: parsedWeight,
        });
        setSaving(false);
        if (ok) {
          clearDraft(draft);
          onCancel();
        }
      }}
    >
      {above}
      <ExerciseInput
        className={boldFieldClass}
        value={name}
        onChange={setName}
        suggestions={suggestions}
      />
      {nameHint?.(name.trim())}
      <div className="flex items-center gap-2">
        <label className={unitFieldClass} {...dragSets.bind}>
          <input
            className={unitInputClass}
            inputMode="numeric"
            value={sets}
            onChange={(e) => setSets(e.target.value)}
            aria-label="Sets"
          />
          <span className={unitClass} aria-hidden>
            sets
          </span>
        </label>
        <span
          className="text-base font-semibold text-base-content/45 dark:text-base-content/65"
          aria-hidden
        >
          ×
        </span>
        <input
          className={`${boldFieldClass} flex-1`}
          placeholder="8-10 or 30 sec"
          value={reps}
          onChange={(e) => setReps(e.target.value)}
          aria-label="Reps or time per set"
        />
      </div>
      <div
        className="flex items-center gap-1 self-start rounded-full bg-base-content/8 p-1"
        role="group"
        aria-label="Reps or hold"
      >
        {(
          [
            [false, "Reps"],
            [true, "Hold"],
          ] as const
        ).map(([on, label]) => (
          <button
            key={label}
            type="button"
            className={`rounded-full px-3 py-1 text-sm font-bold cursor-pointer transition ${
              hold === on
                ? "bg-base-100 dark:bg-base-300 shadow-sm"
                : "text-base-content/55 dark:text-base-content/75"
            }`}
            aria-pressed={hold === on}
            onClick={() => setHold(on)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <label className={unitFieldClass} {...dragRest.bind}>
          <input
            className={unitInputClass}
            inputMode="numeric"
            value={rest}
            onChange={(e) => setRest(e.target.value)}
            aria-label="Rest in seconds"
          />
          <span className={unitClass} aria-hidden>
            s rest
          </span>
        </label>
        <label className={unitFieldClass} {...dragWeight.bind}>
          <input
            className={unitInputClass}
            inputMode="decimal"
            placeholder="—"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            aria-label={`Weight in ${WEIGHT_UNIT} (optional)`}
          />
          <span className={unitClass} aria-hidden>
            {weightLabel}
          </span>
        </label>
      </div>
      <input
        className={boldFieldClass}
        placeholder="Notes, like form cues (optional)"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        aria-label="Notes"
      />
      {invalid && (
        <p className="text-sm font-semibold text-error">
          Use whole sets and seconds, and a weight like 22.5.
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          className="btn btn-ghost rounded-full font-bold flex-1"
          onClick={() => {
            clearDraft(draft);
            onCancel();
          }}
          disabled={saving}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-primary rounded-full font-bold flex-1 active:scale-[0.98] transition"
          disabled={!canAdd || saving}
        >
          {submitLabel}
        </button>
      </div>
      {dragSets.picker}
      {dragRest.picker}
      {dragWeight.picker}
    </form>
  );
}
