import { useSyncExternalStore } from "react";

// App preferences for this device, kept in localStorage like the theme. They
// aren't account data, so signing out leaves them be.
export const SETTINGS_KEY = "journal_settings";

// Where opening the app lands: "last" is the page you were last on.
export type StartPage =
  "last" | "/journal" | "/workouts" | "/todos" | "/meals" | "/sleep" | "/goals";

export interface Settings {
  startPage: StartPage;
  // The first open of each day goes to Sleep to log last night.
  sleepFirst: boolean;
  // Swiping left or right on a page goes to the next or previous section.
  swipeSections: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  startPage: "last",
  sleepFirst: true,
  swipeSections: true,
};

export const START_PAGES: { value: StartPage; label: string }[] = [
  { value: "last", label: "Where I left off" },
  { value: "/journal", label: "Journal" },
  { value: "/workouts", label: "Workouts" },
  { value: "/todos", label: "Todos" },
  { value: "/meals", label: "Meals" },
  { value: "/sleep", label: "Sleep" },
  { value: "/goals", label: "Goals" },
];

let cached: { raw: string | null; value: Settings } | null = null;

export function readSettings(): Settings {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SETTINGS_KEY);
  } catch {
    // Storage disabled: defaults.
  }
  if (cached && cached.raw === raw) return cached.value;
  let value = DEFAULT_SETTINGS;
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object")
      value = { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    // Unreadable: defaults.
  }
  cached = { raw, value };
  return value;
}

const listeners = new Set<() => void>();

export function writeSettings(change: Partial<Settings>) {
  const next = { ...readSettings(), ...change };
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  } catch {
    // Ignore quota / private mode errors.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changing them.
  const onStorage = (e: StorageEvent) => {
    if (e.key === SETTINGS_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useSettings(): [Settings, (change: Partial<Settings>) => void] {
  const settings = useSyncExternalStore(subscribe, readSettings, readSettings);
  return [settings, writeSettings];
}
