import { afterEach, describe, expect, it } from "vitest";
import { AWAY_MS, arrive, resetLastSeen, stopAt, takeLeftAt } from "./lastSeen";

afterEach(() => {
  resetLastSeen();
  localStorage.clear();
});

describe("stopping a workout left running", () => {
  it("keeps when you left after a long enough time away, once", () => {
    const t = 1_800_000_000_000;
    arrive(t);
    expect(takeLeftAt()).toBeNull();
    arrive(t + AWAY_MS - 1000);
    expect(takeLeftAt()).toBeNull();
    arrive(t + AWAY_MS - 1000 + AWAY_MS);
    expect(takeLeftAt()).toBe(t + AWAY_MS - 1000);
    expect(takeLeftAt()).toBeNull();
  });

  it("stops only a running workout started before you left", () => {
    const started = "2026-12-31T10:00:00Z";
    const left = Date.parse("2026-12-31T10:30:00Z");
    expect(stopAt({ started_at: started, paused_at: null }, left)).toBe(left);
    expect(
      stopAt({ started_at: started, paused_at: "2026-12-31T10:20:00Z" }, left),
    ).toBeNull();
    expect(
      stopAt({ started_at: "2026-12-31T11:00:00Z", paused_at: null }, left),
    ).toBeNull();
    expect(stopAt({ started_at: started, paused_at: null }, null)).toBeNull();
  });
});
