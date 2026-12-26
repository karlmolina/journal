import { beforeEach, describe, expect, it } from "vitest";
import {
  LAST_OPEN_DAY_KEY,
  LAST_PAGE_KEY,
  appDay,
  openingPage,
  resumePage,
} from "./useLastPage";
import { writeSettings } from "../functions/settings";

describe("opening page", () => {
  beforeEach(() => localStorage.clear());

  it("goes to sleep the first time each day, then the last page", () => {
    localStorage.setItem(LAST_PAGE_KEY, "/workouts/plan");
    const morning = new Date(2026, 11, 4, 8, 0);
    expect(openingPage(morning)).toBe("/sleep");
    expect(openingPage(new Date(2026, 11, 4, 12, 0))).toBe("/workouts/plan");
    expect(openingPage(new Date(2026, 11, 5, 7, 0))).toBe("/sleep");
  });

  it("counts the hours after midnight as the evening before", () => {
    expect(appDay(new Date(2026, 11, 5, 1, 30))).toBe("2026-12-04");
    expect(appDay(new Date(2026, 11, 5, 4, 0))).toBe("2026-12-05");
    localStorage.setItem(LAST_OPEN_DAY_KEY, "2026-12-04");
    localStorage.setItem(LAST_PAGE_KEY, "/journal");
    expect(openingPage(new Date(2026, 11, 5, 1, 30))).toBe("/journal");
  });

  it("follows the start page and sleep choice from Settings", () => {
    localStorage.setItem(LAST_PAGE_KEY, "/workouts/plan");
    writeSettings({ startPage: "/todos", firstOpenPage: "off" });
    expect(openingPage(new Date(2026, 11, 4, 8, 0))).toBe("/todos");
    expect(resumePage(new Date(2026, 11, 4, 9, 0))).toBe("/todos");
    writeSettings({ startPage: "last", firstOpenPage: "/sleep" });
    expect(openingPage(new Date(2026, 11, 5, 8, 0))).toBe("/sleep");
    expect(openingPage(new Date(2026, 11, 5, 9, 0))).toBe("/workouts/plan");
    expect(resumePage(new Date(2026, 11, 5, 10, 0))).toBeNull();
    writeSettings({ firstOpenPage: "/goals" });
    expect(openingPage(new Date(2026, 11, 6, 8, 0))).toBe("/goals");
    expect(resumePage(new Date(2026, 11, 7, 8, 0))).toBe("/goals");
  });

  it("keeps an old sleep-first switch", () => {
    localStorage.setItem(LAST_PAGE_KEY, "/journal");
    localStorage.setItem(
      "journal_settings",
      JSON.stringify({ startPage: "last", sleepFirst: false }),
    );
    expect(openingPage(new Date(2026, 11, 4, 8, 0))).toBe("/journal");
  });
});
