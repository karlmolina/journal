import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import ErrorBanner from "../../components/ErrorBanner";
import { PlanForm, ReviseForm } from "../../components/workouts/PlanForms";
import PlanView from "../../components/workouts/PlanView";
import PlanWeek from "../../components/workouts/PlanWeek";
import PlanEditor from "../../components/workouts/PlanEditor";
import PlanBuilder, { MAX_DAYS } from "../../components/workouts/PlanBuilder";
import PlanNotes from "../../components/workouts/PlanNotes";
import Chip from "../../components/Chip";
import useDraft from "../../hooks/useDraft";
import { queueDelete } from "../../functions/undoDelete";
import { nameKey } from "../../functions/exerciseName";
import {
  insertedAt,
  remapWithout,
  removedAt,
  withoutExercise,
} from "../../functions/planEditor";
import { useAuth } from "../../context/AuthContext";
import useWorkoutPlans, {
  type PlannedExercise,
  type PlannedSession,
  type PlanRequest,
  type WorkoutPlan,
} from "../../hooks/useWorkoutPlans";
import useWorkouts from "../../hooks/useWorkouts";
import useInjuries from "../../hooks/useInjuries";
import useExercises from "../../hooks/useExercises";
import usePlanPreferences, {
  DEFAULT_PREFERENCES,
} from "../../hooks/usePlanPreferences";
import { buildPlanPrompt } from "../../functions/planPrompt";
import {
  currentPlans,
  dislikedNames,
  grewFrom,
  moveExercise,
  movedTo,
  nextSessionIndex,
  followPlanEdit,
  withSetCount,
} from "../../functions/planProgress";
import { exerciseSuggestions } from "../../functions/exerciseSuggestions";

export default function Plan() {
  const { user } = useAuth();
  const {
    plans,
    loading,
    saving,
    error,
    dismissError,
    importPlan,
    addExercise,
    saveSession,
    saveSessions,
    saveNotes,
    rename,
    setRetired,
    removePlan,
  } = useWorkoutPlans(user?.id);
  const { active, history, start, setPlanChanges } = useWorkouts(user?.id);
  const { injuries } = useInjuries(user?.id);
  const { exercises, byLowerName, ensureExercise } = useExercises(user?.id);
  const { preferences, save: savePreferences } = usePlanPreferences(user?.id);
  const navigate = useNavigate();
  // The plan open on the page; the first one you follow until you pick.
  const [selectedId, setSelectedId] = useDraft<string | null>(
    "plan-tab",
    "selected",
    null,
  );
  // How each plan is shown: its days in order, or one set for the week.
  const [views, setViews] = useDraft<Record<string, "days" | "week">>(
    "plan-tab",
    "views",
    {},
  );
  const [planning, setPlanning] = useState(false);
  // The plan open in the editor.
  const [editingId, setEditingId] = useDraft<string | null>(
    "plan-editor",
    "plan",
    null,
  );
  // The plan being rebuilt from picked exercises, or "new" for a new one.
  const [buildingId, setBuildingId] = useDraft<string | null>(
    "plan-builder",
    "plan",
    null,
  );
  // Undo puts a removed exercise back into the plan as it is by then.
  const latestPlans = useRef(plans);
  useEffect(() => {
    latestPlans.current = plans;
  }, [plans]);
  const latestActive = useRef(active);
  useEffect(() => {
    latestActive.current = active;
  }, [active]);

  const lookup = useCallback(
    (name: string) => byLowerName.get(nameKey(name)),
    [byLowerName],
  );

  const suggestions = useMemo(
    () =>
      exerciseSuggestions(active ? [active, ...history] : history, exercises),
    [active, history, exercises],
  );

  // A name that isn't in the library yet is added as your own exercise, and
  // one that is takes the library's spelling.
  const handleAddExercise = (
    plan: WorkoutPlan,
    session: number,
    exercise: PlannedExercise,
  ) => {
    const found = byLowerName.get(exercise.name.toLowerCase());
    if (!found) ensureExercise(exercise.name, false);
    const changes = followPlanEdit(
      active,
      plan,
      session,
      grewFrom(plan.plan.sessions[session].exercises.length),
    );
    // Right away, so a quick second edit starts from it.
    if (changes) setPlanChanges(changes);
    return addExercise(plan, session, {
      ...exercise,
      name: found?.name ?? exercise.name,
    });
  };

  // Moving an exercise also keeps a running workout of that day pointing at
  // the same exercises for its swaps and early ends.
  const handleMove = (
    plan: WorkoutPlan,
    session: number,
    index: number,
    direction: -1 | 1,
  ) => {
    const moved = moveExercise(
      plan.plan.sessions[session].exercises,
      index,
      direction,
    );
    if (!moved) return;
    const changes = followPlanEdit(active, plan, session, movedTo(moved.from));
    if (changes) setPlanChanges(changes);
    saveSession(plan, session, moved.exercises, "Couldn't reorder the plan.");
  };

  // A running workout of that day keeps pointing at the same exercises.
  const follow = (
    plan: WorkoutPlan,
    session: number,
    to: (i: number) => number,
  ) => {
    const w = latestActive.current;
    if (w?.plan_id === plan.id && w.plan_session === session && w.plan_changes)
      setPlanChanges(remapWithout(w.plan_changes, to));
  };

  // An exercise changed in place, in the plan, so every later workout has it.
  const handleReplace = (
    plan: WorkoutPlan,
    session: number,
    index: number,
    exercise: PlannedExercise,
  ) => {
    const found = byLowerName.get(nameKey(exercise.name));
    if (!found) ensureExercise(exercise.name, false);
    const old = plan.plan.sessions[session].exercises;
    const before = old[index];
    const renamed = nameKey(before.name) !== nameKey(exercise.name);
    return saveSession(
      plan,
      session,
      old.map((e, j) =>
        j === index
          ? {
              ...before,
              ...exercise,
              name: found?.name ?? exercise.name,
              // A different exercise doesn't carry the old one's goal.
              ...(renamed && {
                goal: undefined,
                goal_weight: undefined,
                progression: undefined,
                unilateral: found?.unilateral,
              }),
            }
          : e,
      ),
      `Couldn't change ${before.name}.`,
    );
  };

  const handleRemove = (plan: WorkoutPlan, session: number, index: number) => {
    const before = plan.plan.sessions[session].exercises;
    const removed = before[index];
    const after = withoutExercise(before, index);
    follow(plan, session, removedAt(index));
    saveSession(plan, session, after, `Couldn't remove ${removed.name}.`);
    queueDelete({
      message: `${removed.name} removed`,
      rows: [],
      // Already saved; undo puts it back.
      commit: () => Promise.resolve({ error: null }),
      undo: () => {
        const now = latestPlans.current.find((p) => p.id === plan.id);
        const current = now?.plan.sessions[session]?.exercises;
        if (!now || !current) return;
        // Unchanged since: the day as it was, superset and all.
        const unchanged = JSON.stringify(current) === JSON.stringify(after);
        const at = Math.min(index, current.length);
        follow(now, session, insertedAt(at));
        saveSession(
          now,
          session,
          unchanged
            ? before
            : [...current.slice(0, at), removed, ...current.slice(at)],
          `Couldn't put ${removed.name} back.`,
        );
      },
      onError: () => {},
    });
  };

  // Taken out of one day and added to the end of another, on its own.
  const handleMoveToDay = (
    plan: WorkoutPlan,
    session: number,
    index: number,
    to: number,
  ) => {
    const from = plan.plan.sessions[session].exercises;
    const exercise = { ...from[index], superset: "" };
    const target = plan.plan.sessions[to].exercises;
    follow(plan, session, removedAt(index));
    follow(plan, to, (i) => (i >= target.length ? i + 1 : i));
    saveSessions(
      plan,
      { [session]: withoutExercise(from, index), [to]: [...target, exercise] },
      `Couldn't move ${exercise.name}.`,
    );
  };

  const handleAddNote = (plan: WorkoutPlan, text: string, day?: number) => {
    const now = latestPlans.current.find((p) => p.id === plan.id) ?? plan;
    const note = {
      text,
      at: new Date().toISOString(),
      ...(day != null ? { day } : {}),
    };
    return saveNotes(
      now,
      [...(now.plan.notes ?? []), note],
      "Couldn't save that note.",
    );
  };

  const handleRemoveNote = (plan: WorkoutPlan, index: number) => {
    const before = plan.plan.notes ?? [];
    const removed = before[index];
    if (!removed) return;
    saveNotes(
      plan,
      before.filter((_, i) => i !== index),
      "Couldn't delete that note.",
    );
    queueDelete({
      message: removed.day != null ? "Comment deleted" : "Note deleted",
      rows: [],
      // Already saved; undo puts it back.
      commit: () => Promise.resolve({ error: null }),
      undo: () => {
        const now = latestPlans.current.find((p) => p.id === plan.id);
        if (!now) return;
        const current = now.plan.notes ?? [];
        const at = Math.min(index, current.length);
        saveNotes(
          now,
          [...current.slice(0, at), removed, ...current.slice(at)],
          "Couldn't put that note back.",
        );
      },
      onError: () => {},
    });
  };

  const current = currentPlans(plans);
  const selected =
    plans.find((p) => p.id === selectedId) ?? current[0] ?? plans[0];
  const isCurrent = !!selected && current.includes(selected);
  const older = plans.filter((p) => !current.includes(p) && p !== selected);
  const showForm = planning || (!loading && plans.length === 0);
  const building =
    buildingId === "new"
      ? "new"
      : buildingId && selected && buildingId === selected.id
        ? selected
        : null;
  const editing =
    !showForm && !building && selected && editingId === selected.id;

  const prompt = (
    request: PlanRequest,
    current?: WorkoutPlan,
    instruction?: string,
  ) =>
    buildPlanPrompt({
      request,
      injuries,
      workouts: history,
      exercises,
      currentPlan: current?.plan,
      instruction,
      disliked: dislikedNames(plans),
    });

  // A revision keeps the plan's own goals and equipment.
  const requestFor = (p: WorkoutPlan): PlanRequest => ({
    goals: p.goals,
    days_per_week: p.days_per_week,
    minutes_per_session: p.minutes_per_session,
    equipment: p.equipment ?? "",
  });

  // The latest plan's settings stand in until saved preferences load.
  const formInitial: PlanRequest =
    preferences ?? (current[0] ? requestFor(current[0]) : DEFAULT_PREFERENCES);

  const handleImport = async (
    plan: WorkoutPlan["plan"],
    request: PlanRequest,
  ) => {
    const id = await importPlan(plan, request);
    if (id) {
      setSelectedId(id);
      setPlanning(false);
      return true;
    }
    return false;
  };

  // Picked exercises spread over the days, saved as a new plan, or as a new
  // version of the one rebuilt so past workouts keep theirs.
  const handleBuild = async (sessions: PlannedSession[]) => {
    for (const s of sessions)
      for (const e of s.exercises)
        if (!byLowerName.get(nameKey(e.name))) ensureExercise(e.name, false);
    const days = Math.min(Math.max(sessions.length, 1), MAX_DAYS);
    const id =
      building && building !== "new"
        ? await importPlan(
            { ...building.plan, sessions },
            requestFor(building),
            { from: building, instruction: "Rebuilt from picked exercises" },
          )
        : await importPlan(
            {
              title: "My plan",
              summary: "",
              safety_notes: [],
              sessions,
            },
            { ...formInitial, days_per_week: days },
          );
    if (id) {
      setSelectedId(id);
      setBuildingId(null);
      setEditingId(null);
      setPlanning(false);
    }
    return !!id;
  };

  return (
    <div className="flex flex-col gap-3 pb-6">
      {error && <ErrorBanner message={error} onDismiss={dismissError} />}

      {building && (
        <PlanBuilder
          key={building === "new" ? "new" : building.id}
          scope={`plan-build:${building === "new" ? "new" : building.id}`}
          heading={building === "new" ? "New plan" : building.plan.title}
          initialNames={
            building === "new"
              ? []
              : [
                  ...new Map(
                    building.plan.sessions
                      .flatMap((s) => s.exercises)
                      .map((e) => [nameKey(e.name), e.name]),
                  ).values(),
                ]
          }
          initialDays={
            building === "new"
              ? formInitial.days_per_week
              : building.plan.sessions.length
          }
          current={
            building === "new"
              ? []
              : building.plan.sessions.flatMap((s) => s.exercises)
          }
          library={exercises}
          injuries={injuries}
          lookup={lookup}
          suggestions={suggestions}
          onSave={handleBuild}
          onCancel={() => setBuildingId(null)}
        />
      )}

      {building ? null : showForm ? (
        <PlanForm
          key={preferences ? "saved" : "default"}
          initial={formInitial}
          saving={saving}
          buildPrompt={(request) => prompt(request)}
          onSavePreferences={savePreferences}
          onImport={handleImport}
          onCancel={plans.length > 0 ? () => setPlanning(false) : undefined}
        />
      ) : (
        <button
          type="button"
          className="btn btn-primary rounded-full font-bold self-center"
          onClick={() => setPlanning(true)}
        >
          {current.length > 0 ? "Add another plan" : "Make a new plan"}
        </button>
      )}
      {!building && !editing && (
        <button
          type="button"
          className="btn btn-ghost btn-sm rounded-full font-bold self-center -mt-1"
          onClick={() => setBuildingId("new")}
        >
          Or build one by picking exercises
        </button>
      )}

      {loading && plans.length === 0 && (
        <div className="flex justify-center py-4 text-base-content/40 dark:text-base-content/70">
          <span className="loading loading-spinner loading-md"></span>
        </div>
      )}

      {current.length > 1 && !showForm && !building && !editing && (
        <div className="flex flex-wrap gap-1.5" aria-label="Your plans">
          {current.map((p) => (
            <Chip
              key={p.id}
              selected={p === selected}
              onClick={() => setSelectedId(p.id)}
            >
              {p.plan.title}
            </Chip>
          ))}
        </div>
      )}

      {selected?.plan.retired_at && !showForm && !building && !editing && (
        <div className="rounded-2xl bg-base-content/5 dark:bg-base-content/9 px-4 py-3 flex items-center gap-3">
          <p className="flex-1 text-sm font-semibold">
            You stopped using this plan.
          </p>
          <button
            type="button"
            className="btn btn-sm btn-primary rounded-full font-bold"
            onClick={() => setRetired(selected, false)}
          >
            Use it again
          </button>
        </div>
      )}

      {active && !showForm && !building && (
        <button
          type="button"
          className="rounded-2xl bg-primary/12 px-4 py-3 text-sm font-bold text-left cursor-pointer"
          onClick={() => navigate("/workouts")}
        >
          A workout is in progress. Go to it →
        </button>
      )}

      {editing && (
        <PlanEditor
          plan={selected}
          library={exercises}
          injuries={injuries}
          lookup={lookup}
          suggestions={suggestions}
          onAdd={(session, exercise) =>
            handleAddExercise(selected, session, exercise)
          }
          onReplace={(session, index, exercise) =>
            handleReplace(selected, session, index, exercise)
          }
          onRemove={(session, index) => handleRemove(selected, session, index)}
          onMove={(session, index, direction) =>
            handleMove(selected, session, index, direction)
          }
          onMoveToDay={(session, index, to) =>
            handleMoveToDay(selected, session, index, to)
          }
          onReshape={(session, exercises, from) => {
            if (from) follow(selected, session, movedTo(from));
            saveSession(
              selected,
              session,
              exercises,
              "Couldn't change the superset.",
            );
          }}
          onBuild={() => setBuildingId(selected.id)}
          onRename={(title) => rename(selected, title)}
          onDone={() => setEditingId(null)}
        />
      )}

      {selected && !showForm && !editing && !building && (
        <div className="flex gap-1.5" role="group" aria-label="Show the plan">
          {(
            [
              ["days", "Day by day"],
              ["week", "Pick each day"],
            ] as const
          ).map(([view, label]) => (
            <Chip
              key={view}
              selected={(views[selected.id] ?? "days") === view}
              onClick={() => setViews((v) => ({ ...v, [selected.id]: view }))}
            >
              {label}
            </Chip>
          ))}
        </div>
      )}

      {selected &&
        !showForm &&
        !editing &&
        !building &&
        views[selected.id] === "week" && (
          <PlanWeek
            plan={selected}
            workouts={active ? [active, ...history] : history}
            inProgress={active !== null}
            onStart={async (exercises) => {
              await start(undefined, {
                added: exercises,
                week_plan: selected.id,
              });
              navigate("/workouts");
            }}
          />
        )}

      {selected &&
        !showForm &&
        !editing &&
        !building &&
        views[selected.id] !== "week" && (
          <>
            <PlanView
              onEdit={() => setEditingId(selected.id)}
              onAddNote={(day, text) => handleAddNote(selected, text, day)}
              onRemoveNote={(index) => handleRemoveNote(selected, index)}
              plan={selected}
              next={nextSessionIndex(selected, plans, history)}
              inProgress={active !== null}
              workouts={active ? [active, ...history] : history}
              suggestions={suggestions}
              onLog={(exercise) =>
                navigate("/workouts", { state: { exercise } })
              }
              onAddExercise={(session, exercise) =>
                handleAddExercise(selected, session, exercise)
              }
              onMove={(session, index, direction) =>
                handleMove(selected, session, index, direction)
              }
              onDislike={(session, index, disliked) =>
                saveSession(
                  selected,
                  session,
                  selected.plan.sessions[session].exercises.map((e, j) =>
                    j === index ? { ...e, disliked } : e,
                  ),
                  "Couldn't save that.",
                )
              }
              onSetRounds={(session, indexes, rounds) =>
                saveSession(
                  selected,
                  session,
                  withSetCount(
                    selected.plan.sessions[session].exercises,
                    indexes,
                    rounds,
                  ),
                  "Couldn't change the rounds.",
                )
              }
              onStart={async (session) => {
                await start({ plan_id: selected.id, plan_session: session });
                navigate("/workouts");
              }}
            />
            <PlanNotes
              key={`notes:${selected.id}`}
              planId={selected.id}
              notes={selected.plan.notes ?? []}
              onAdd={(text) => handleAddNote(selected, text)}
              onRemove={(index) => handleRemoveNote(selected, index)}
            />
            <ReviseForm
              key={selected.id}
              hasNotes={
                (selected.plan.notes ?? []).length > 0 ||
                selected.plan.sessions.some((s) =>
                  s.exercises.some((e) => e.disliked),
                )
              }
              saving={saving}
              buildPrompt={(instruction) =>
                prompt(requestFor(selected), selected, instruction)
              }
              onImport={async (plan, instruction) => {
                const id = await importPlan(plan, requestFor(selected), {
                  from: selected,
                  instruction,
                });
                if (id) setSelectedId(id);
                return !!id;
              }}
            />
            {isCurrent && (
              <button
                type="button"
                className="btn btn-ghost btn-sm rounded-full font-semibold text-base-content/55 dark:text-base-content/75 self-center"
                onClick={() => {
                  setRetired(selected, true);
                  setSelectedId(null);
                }}
              >
                Stop using this plan
              </button>
            )}
          </>
        )}

      {older.length > 0 && !showForm && !editing && !building && (
        <>
          <h2 className="mt-3 ml-1 text-sm font-bold tracking-wide text-base-content/60 dark:text-base-content/80">
            Earlier plans
          </h2>
          {older.map((p) => (
            <div
              key={p.id}
              className="flex items-center gap-2 rounded-2xl bg-base-content/5 dark:bg-base-content/9 pl-4 pr-2 py-2"
            >
              <button
                type="button"
                className="flex-1 min-w-0 text-left cursor-pointer"
                onClick={() => setSelectedId(p.id)}
              >
                <p className="font-bold truncate">{p.plan.title}</p>
                <p className="text-xs font-semibold text-base-content/55 dark:text-base-content/75 truncate">
                  {new Date(p.created_at).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })}
                  {p.plan.retired_at
                    ? " · Stopped"
                    : p.instruction && ` · ${p.instruction}`}
                </p>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm rounded-full font-semibold text-base-content/55 dark:text-base-content/75"
                onClick={() => removePlan(p)}
              >
                Delete
              </button>
            </div>
          ))}
        </>
      )}

      <p className="text-xs font-medium text-base-content/50 dark:text-base-content/75 text-center px-4">
        Plans are written by AI and aren't medical advice. Check with a
        professional before training through an injury.
      </p>
    </div>
  );
}
