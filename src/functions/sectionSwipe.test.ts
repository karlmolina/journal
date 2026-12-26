import { describe, expect, it } from "vitest";
import { adjacentSection, isPageSwipe } from "./sectionSwipe";

describe("section swipe", () => {
  it("swiping left goes to the next section, right to the previous", () => {
    expect(adjacentSection("/journal", -100)).toBe("/workouts");
    expect(adjacentSection("/workouts/plan", -100)).toBe("/todos");
    expect(adjacentSection("/workouts/plan", 100)).toBe("/journal");
    expect(adjacentSection("/journal", 100)).toBeNull();
    expect(adjacentSection("/meals", -100)).toBeNull();
    expect(adjacentSection("/sleep", -100)).toBeNull();
  });

  it("only counts quick, mostly sideways swipes", () => {
    const swipe = { dx: -120, dy: 10, elapsed: 250, startedAfter: 40 };
    expect(isPageSwipe(swipe, 390)).toBe(true);
    expect(isPageSwipe({ ...swipe, dx: -40 }, 390)).toBe(false);
    expect(isPageSwipe({ ...swipe, dy: 80 }, 390)).toBe(false);
    expect(isPageSwipe({ ...swipe, startedAfter: 500 }, 390)).toBe(false);
    expect(isPageSwipe({ ...swipe, elapsed: 1500 }, 390)).toBe(false);
  });
});
