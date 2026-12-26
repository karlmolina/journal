import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { readSettings } from "../functions/settings";

export const LAST_PAGE_KEY = "journal_last_page";
export const LAST_OPEN_DAY_KEY = "journal_last_open_day";

// Pages worth coming back to; sign-in and the root redirect are not.
const SAVED = /^\/(journal|workouts|todos|sleep|goals|meals|invites)(\/|$|\?)/;

// A day starts at 4 AM, so opening the app after midnight before bed still
// counts as the evening before.
const DAY_STARTS_AT_HOUR = 4;

// Coming back to the app after this long counts as opening it again.
const RESUME_AFTER_MS = 60 * 60 * 1000;

export function appDay(now = new Date()) {
  const d = new Date(now);
  if (d.getHours() < DAY_STARTS_AT_HOUR) d.setDate(d.getDate() - 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function readLastPage(): string | null {
  try {
    const page = localStorage.getItem(LAST_PAGE_KEY);
    return page && SAVED.test(page) ? page : null;
  } catch {
    return null;
  }
}

// True the first time it's asked on a new day, then false until tomorrow.
export function firstOpenToday(now = new Date()): boolean {
  try {
    const today = appDay(now);
    if (localStorage.getItem(LAST_OPEN_DAY_KEY) === today) return false;
    localStorage.setItem(LAST_OPEN_DAY_KEY, today);
    return true;
  } catch {
    return false;
  }
}

// Where opening the app lands: the first-open page from Settings the first
// time each day (by default Sleep, so last night gets logged), otherwise the start page picked in Settings
// (by default the page you were last on).
export function openingPage(now = new Date()): string | null {
  const { firstOpenPage, startPage } = readSettings();
  if (firstOpenToday(now) && firstOpenPage !== "off") return firstOpenPage;
  return startPage === "last" ? readLastPage() : startPage;
}

// Where coming back to the app after a while away goes, if anywhere: like
// opening it, except "where I left off" stays put.
export function resumePage(now = new Date()): string | null {
  const { firstOpenPage, startPage } = readSettings();
  if (firstOpenToday(now) && firstOpenPage !== "off") return firstOpenPage;
  return startPage === "last" ? null : startPage;
}

// Remembers the page you're on and goes back to it when the app is opened on
// the journal, where the sign-in redirect and home screen shortcuts land. The
// root page sends you there itself. The first open of the day goes to the
// sleep tracker instead, also when the app comes back from the background
// (and so does a fixed start page from Settings).
export default function useLastPage() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const page = location.pathname + location.search;
  // Only the page the app opened on is a candidate for restoring, so later
  // visits to the journal are left alone.
  const openedOnJournal = useRef(location.pathname === "/journal");
  const [ready, setReady] = useState(false);
  // Worked out once, since asking marks today as opened.
  const opening = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (ready || loading) return;
    if (user && openedOnJournal.current) {
      if (opening.current === undefined) opening.current = openingPage();
      const target = opening.current;
      if (target && target !== page) navigate(target, { replace: true });
    }
    setReady(true);
  }, [ready, user, loading, page, navigate]);

  useEffect(() => {
    // Wait for any restore so the landing page doesn't overwrite the saved one.
    if (!ready || !user || !SAVED.test(page)) return;
    try {
      localStorage.setItem(LAST_PAGE_KEY, page);
      // Any page counts as having opened the app today.
      localStorage.setItem(LAST_OPEN_DAY_KEY, appDay());
    } catch {
      // Ignore quota / private mode errors; this is only a convenience.
    }
  }, [ready, user, page]);

  // An installed app often comes back from the background without
  // reloading; after a while away on a new day, that's the first open too.
  useEffect(() => {
    if (!user) return;
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt;
      hiddenAt = null;
      if (away < RESUME_AFTER_MS) return;
      const target = resumePage();
      if (target && window.location.pathname !== target) navigate(target);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [user, navigate]);
}
