import { useCallback, useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { supabase } from "../supabase";
import { readUserCache, writeUserCache } from "../functions/userCache";
import { notDeleted, queueDelete } from "../functions/undoDelete";
import { reportError } from "../functions/reportError";
import type { Ingredient } from "../functions/meals";
import { byUseBy, kitchenAisle, type KitchenItem } from "../functions/kitchen";
import type { Recipe } from "../functions/mealPrompt";

export interface Meal {
  id: string;
  name: string;
  // How many people the recipe feeds.
  servings: number;
  total_minutes: number | null;
  ingredients: Ingredient[];
  steps: string[];
  source_url: string | null;
  // 1 to 5 stars; null (or missing, in older caches) for not rated.
  rating?: number | null;
  // Your own notes: what you'd do differently, how it turned out.
  notes?: string | null;
  created_at: string;
}

export interface PlannedMeal {
  id: string;
  meal_id: string;
  // How many people to cook for.
  servings: number;
  created_at: string;
}

export interface MealSettings {
  diets: string[];
  diet_notes: string;
  checked_groceries: string[];
  // Unit picked per food (by itemKey), like { "coconut milk": "can" }.
  units: Record<string, string>;
}

const DEFAULT_SETTINGS: MealSettings = {
  diets: [],
  diet_notes: "",
  checked_groceries: [],
  units: {},
};

export const DEFAULT_SERVINGS = 2;

const MEAL_COLUMNS =
  "id, name, servings, total_minutes, ingredients, steps, source_url, rating, notes, created_at";

interface Cached {
  meals: Meal[];
  plan: PlannedMeal[];
  settings: MealSettings;
  // Groceries you added yourself, and what's at home.
  kitchen: KitchenItem[];
}

const KITCHEN_COLUMNS =
  "id, name, amount, aisle, place, use_by, kept, staple, created_at";

// The fields of a kitchen item you can change.
export type KitchenFields = Pick<
  KitchenItem,
  "name" | "amount" | "aisle" | "place" | "use_by" | "kept" | "staple"
>;

const CACHE_KEY = "meals";

const EMPTY: Cached = {
  meals: [],
  plan: [],
  settings: DEFAULT_SETTINGS,
  kitchen: [],
};

// Caches from before the kitchen list have no `kitchen`, and ones from
// before units no `settings.units`.
const withDefaults = (c: Cached): Cached => ({
  ...EMPTY,
  ...c,
  settings: { ...DEFAULT_SETTINGS, ...c.settings },
});

const sortKitchen = (items: KitchenItem[]) => [...items].sort(byUseBy);

const byName = (meals: Meal[]) =>
  [...meals].sort((a, b) => a.name.localeCompare(b.name));
// The plan in the order meals were added to it.
const byAdded = (plan: PlannedMeal[]) =>
  [...plan].sort((a, b) => a.created_at.localeCompare(b.created_at));

// The meal library, the meals planned next and the Meals tab's settings, all
// loaded together since every page of the tab needs them.
export default function useMeals(userId?: string) {
  const [data, setData] = useState<Cached>(() =>
    userId
      ? withDefaults(readUserCache<Cached>(CACHE_KEY, userId, EMPTY))
      : EMPTY,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const latest = useRef(data);
  useEffect(() => {
    latest.current = data;
    if (userId) writeUserCache(CACHE_KEY, userId, data);
  }, [userId, data]);

  const fail = useCallback((message: string, err: unknown) => {
    reportError(err, message);
    setError(message);
  }, []);

  // Each load gets a number so an older one finishing late is ignored.
  const loads = useRef(0);
  const load = useCallback(async () => {
    if (!userId) return;
    const n = ++loads.current;
    const [meals, plan, settings, kitchen] = await Promise.all([
      supabase.from("meals").select(MEAL_COLUMNS),
      supabase
        .from("meal_plan")
        .select("id, meal_id, servings, created_at")
        .order("created_at"),
      supabase
        .from("meal_settings")
        .select("diets, diet_notes, checked_groceries, units")
        .maybeSingle(),
      supabase.from("kitchen_items").select(KITCHEN_COLUMNS),
    ]);
    if (n !== loads.current) return;
    setLoading(false);
    const err = meals.error ?? plan.error ?? settings.error;
    if (err) return fail("Couldn't load your meals.", err);
    const library = (meals.data as Meal[]).filter(notDeleted("meals"));
    const ids = new Set(library.map((m) => m.id));
    // The kitchen list is extra: if it fails to load, the meals still show.
    if (kitchen.error)
      reportError(kitchen.error, "Couldn't load kitchen items.");
    setData((d) => ({
      meals: byName(library),
      plan: (plan.data as PlannedMeal[])
        .filter(notDeleted("meal_plan"))
        .filter((p) => ids.has(p.meal_id)),
      settings: {
        ...DEFAULT_SETTINGS,
        ...(settings.data as MealSettings | null),
      },
      kitchen: kitchen.error
        ? d.kitchen
        : sortKitchen(
            (kitchen.data as KitchenItem[])
              .filter(notDeleted("kitchen_items"))
              .map((i) => ({ ...i, aisle: kitchenAisle(i.aisle) })),
          ),
    }));
  }, [userId, fail]);

  // Loaded again whenever the app comes back into view, so changes made by
  // someone you share meals with show up.
  useEffect(() => {
    const counter = loads;
    load();
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      counter.current++;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  // A new meal in the library, and on the plan for `servings` people when
  // given. Returns the meal, or null when it couldn't be saved.
  const addMeal = useCallback(
    async (
      fields: Partial<Omit<Meal, "id" | "created_at">> & { name: string },
      planServings?: number,
    ) => {
      const meal: Meal = {
        servings: planServings ?? DEFAULT_SERVINGS,
        total_minutes: null,
        ingredients: [],
        steps: [],
        source_url: null,
        ...fields,
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
      };
      const planned: PlannedMeal | null = planServings
        ? {
            id: crypto.randomUUID(),
            meal_id: meal.id,
            servings: planServings,
            created_at: meal.created_at,
          }
        : null;
      setData((d) => ({
        ...d,
        meals: byName([...d.meals, meal]),
        plan: planned ? [...d.plan, planned] : d.plan,
      }));
      setError(null);
      const { error } = await supabase.from("meals").insert(meal);
      const planError =
        !error && planned
          ? (await supabase.from("meal_plan").insert(planned)).error
          : null;
      if (error || planError) {
        setData((d) => ({
          ...d,
          meals: error ? d.meals.filter((m) => m.id !== meal.id) : d.meals,
          plan: d.plan.filter((p) => p.id !== planned?.id),
        }));
        fail("Couldn't save that meal.", error ?? planError);
        return null;
      }
      return meal;
    },
    [fail],
  );

  const updateMeal = useCallback(
    async (id: string, patch: Partial<Omit<Meal, "id" | "created_at">>) => {
      const before = latest.current.meals.find((m) => m.id === id);
      if (!before) return false;
      setData((d) => ({
        ...d,
        meals: byName(
          d.meals.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        ),
      }));
      setError(null);
      const { error } = await supabase
        .from("meals")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) {
        setData((d) => ({
          ...d,
          meals: byName(d.meals.map((m) => (m.id === id ? before : m))),
        }));
        fail("Couldn't save that meal.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  // Deleting a meal also takes it off the plan.
  const removeMeal = useCallback(
    (id: string) => {
      const { meals, plan } = latest.current;
      const meal = meals.find((m) => m.id === id);
      if (!meal) return;
      const planned = plan.filter((p) => p.meal_id === id);
      setData((d) => ({
        ...d,
        meals: d.meals.filter((m) => m.id !== id),
        plan: d.plan.filter((p) => p.meal_id !== id),
      }));
      setError(null);
      queueDelete({
        message: "Meal deleted",
        rows: [`meals:${id}`, ...planned.map((p) => `meal_plan:${p.id}`)],
        commit: () => supabase.from("meals").delete().eq("id", id),
        undo: () =>
          setData((d) =>
            d.meals.some((m) => m.id === id)
              ? d
              : {
                  ...d,
                  meals: byName([...d.meals, meal]),
                  plan: byAdded([...d.plan, ...planned]),
                },
          ),
        onError: (err) => fail("Couldn't delete that meal.", err),
      });
    },
    [fail],
  );

  const addToPlan = useCallback(
    async (mealId: string, servings: number) => {
      const planned: PlannedMeal = {
        id: crypto.randomUUID(),
        meal_id: mealId,
        servings,
        created_at: new Date().toISOString(),
      };
      setData((d) => ({ ...d, plan: [...d.plan, planned] }));
      setError(null);
      const { error } = await supabase.from("meal_plan").insert(planned);
      if (error) {
        setData((d) => ({
          ...d,
          plan: d.plan.filter((p) => p.id !== planned.id),
        }));
        fail("Couldn't add that to your plan.", error);
      }
    },
    [fail],
  );

  const setPlanServings = useCallback(
    async (id: string, servings: number) => {
      const before = latest.current.plan.find((p) => p.id === id);
      if (!before || before.servings === servings) return;
      setData((d) => ({
        ...d,
        plan: d.plan.map((p) => (p.id === id ? { ...p, servings } : p)),
      }));
      const { error } = await supabase
        .from("meal_plan")
        .update({ servings })
        .eq("id", id);
      if (error) {
        setData((d) => ({
          ...d,
          plan: d.plan.map((p) => (p.id === id ? before : p)),
        }));
        fail("Couldn't change the servings.", error);
      }
    },
    [fail],
  );

  // Takes a meal off the plan (made it, or changed your mind); it stays in
  // the library.
  const removeFromPlan = useCallback(
    (id: string, message = "Removed from plan") => {
      const planned = latest.current.plan.find((p) => p.id === id);
      if (!planned) return;
      setData((d) => ({ ...d, plan: d.plan.filter((p) => p.id !== id) }));
      setError(null);
      queueDelete({
        message,
        rows: [`meal_plan:${id}`],
        commit: () => supabase.from("meal_plan").delete().eq("id", id),
        undo: () =>
          setData((d) =>
            d.plan.some((p) => p.id === id)
              ? d
              : {
                  ...d,
                  plan: byAdded([...d.plan, planned]),
                },
          ),
        onError: (err) => fail("Couldn't update your plan.", err),
      });
    },
    [fail],
  );

  // Recipes from a chatbot reply, each for an existing meal or, when the bot
  // added one, a new meal on its own in the library.
  const importRecipes = useCallback(
    async (pairs: { recipe: Recipe; meal: { id: string } | null }[]) => {
      const results = await Promise.all(
        pairs.map(({ recipe, meal }) => {
          const fields = {
            servings: recipe.servings,
            total_minutes: recipe.total_minutes,
            ingredients: recipe.ingredients,
            steps: recipe.steps,
          };
          return meal
            ? updateMeal(meal.id, fields)
            : addMeal({ name: recipe.name, ...fields }).then(Boolean);
        }),
      );
      return results.every(Boolean);
    },
    [addMeal, updateMeal],
  );

  // Saving settings is best effort for diets; ticks on the grocery list are
  // put back if they don't save.
  const saveSettings = useCallback(
    async (patch: Partial<MealSettings>) => {
      if (!userId) return;
      const before = latest.current.settings;
      const next = { ...before, ...patch };
      setData((d) => ({ ...d, settings: next }));
      // No user_id: the row is the one for the meals you're using, which
      // may be someone else's you joined.
      const { error } = await supabase.from("meal_settings").upsert({
        ...next,
        updated_at: new Date().toISOString(),
      });
      if (error) {
        setData((d) => ({ ...d, settings: before }));
        fail("Couldn't save that.", error);
      }
    },
    [userId, fail],
  );

  // Show a food in another unit everywhere (null goes back to the
  // recipe's own units).
  const setUnit = useCallback(
    (key: string, unit: string | null) => {
      const units = { ...latest.current.settings.units };
      if (unit) units[key] = unit;
      else delete units[key];
      return saveSettings({ units });
    },
    [saveSettings],
  );

  // New kitchen items, like a grocery you typed in or food put away.
  const addKitchenItems = useCallback(
    async (fields: KitchenFields[]) => {
      if (fields.length === 0) return true;
      const now = new Date().toISOString();
      const items: KitchenItem[] = fields.map((f) => ({
        ...f,
        id: crypto.randomUUID(),
        created_at: now,
      }));
      const ids = new Set(items.map((i) => i.id));
      setData((d) => ({
        ...d,
        kitchen: sortKitchen([...d.kitchen, ...items]),
      }));
      setError(null);
      const { error } = await supabase.from("kitchen_items").insert(items);
      if (error) {
        setData((d) => ({
          ...d,
          kitchen: d.kitchen.filter((i) => !ids.has(i.id)),
        }));
        fail("Couldn't save that.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  // The same change to one or more kitchen items.
  const updateKitchenItems = useCallback(
    async (ids: string[], patch: Partial<KitchenFields>) => {
      const set = new Set(ids);
      const before = latest.current.kitchen.filter((i) => set.has(i.id));
      if (before.length === 0) return false;
      setData((d) => ({
        ...d,
        kitchen: sortKitchen(
          d.kitchen.map((i) => (set.has(i.id) ? { ...i, ...patch } : i)),
        ),
      }));
      setError(null);
      const { error } = await supabase
        .from("kitchen_items")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .in("id", ids);
      if (error) {
        const old = new Map(before.map((i) => [i.id, i]));
        setData((d) => ({
          ...d,
          kitchen: sortKitchen(d.kitchen.map((i) => old.get(i.id) ?? i)),
        }));
        fail("Couldn't save that.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  // Used up, thrown out, or no longer needed. Undo puts them back.
  const removeKitchenItems = useCallback(
    (ids: string[], message: string) => {
      const set = new Set(ids);
      const removed = latest.current.kitchen.filter((i) => set.has(i.id));
      if (removed.length === 0) return;
      setData((d) => ({
        ...d,
        kitchen: d.kitchen.filter((i) => !set.has(i.id)),
      }));
      setError(null);
      queueDelete({
        message,
        rows: removed.map((i) => `kitchen_items:${i.id}`),
        commit: () =>
          supabase
            .from("kitchen_items")
            .delete()
            .in(
              "id",
              removed.map((i) => i.id),
            ),
        undo: () =>
          setData((d) => {
            const have = new Set(d.kitchen.map((i) => i.id));
            return {
              ...d,
              kitchen: sortKitchen([
                ...d.kitchen,
                ...removed.filter((i) => !have.has(i.id)),
              ]),
            };
          }),
        onError: (err) => fail("Couldn't remove that.", err),
      });
    },
    [fail],
  );

  return {
    reload: load,
    ...data,
    loading,
    error,
    dismissError: () => setError(null),
    addMeal,
    updateMeal,
    removeMeal,
    addToPlan,
    setPlanServings,
    removeFromPlan,
    importRecipes,
    saveSettings,
    setUnit,
    addKitchenItems,
    updateKitchenItems,
    removeKitchenItems,
  };
}

export type MealsData = ReturnType<typeof useMeals>;

// The meals loaded by the Meals shell, for its pages.
export const useMealsData = () => useOutletContext<MealsData>();
