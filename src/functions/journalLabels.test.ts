import { describe, expect, it } from "vitest";
import {
  badPattern,
  highlightMatches,
  labelsFor,
  normalizePattern,
  type JournalLabel,
} from "./journalLabels";

const label = (id: string, name: string, pattern: string): JournalLabel => ({
  id,
  name,
  pattern,
  created_at: "2026-12-19T00:00:00Z",
});

const sleep = label("s", "Sleep", "sleep|slept|tired");
const gym = label("g", "Gym", "");

describe("labelsFor", () => {
  it("applies labels whose pattern matches, ignoring case", () => {
    const entry = { id: "1", text: "Slept badly, so TIRED today" };
    expect(labelsFor(entry, [sleep, gym], [])).toEqual([
      { id: "s", name: "Sleep", manual: false },
    ]);
  });

  it("adds labels put on by hand", () => {
    const entry = { id: "1", text: "Leg day" };
    expect(
      labelsFor(entry, [sleep, gym], [{ entry_id: "1", label_id: "g" }]),
    ).toEqual([{ id: "g", name: "Gym", manual: true }]);
  });

  it("lists a matched label once even when also put on by hand", () => {
    const entry = { id: "1", text: "slept in" };
    expect(
      labelsFor(entry, [sleep], [{ entry_id: "1", label_id: "s" }]),
    ).toEqual([{ id: "s", name: "Sleep", manual: false }]);
  });

  it("skips patterns that aren't valid", () => {
    const entry = { id: "1", text: "anything" };
    expect(labelsFor(entry, [label("x", "X", "(")], [])).toEqual([]);
  });
});

describe("patterns", () => {
  it("reads a comma list as alternatives", () => {
    expect(normalizePattern("sleep, slept ,tired")).toBe("sleep|slept|tired");
    expect(normalizePattern("\\bnap(s)?\\b")).toBe("\\bnap(s)?\\b");
  });

  it("flags patterns that aren't valid", () => {
    expect(badPattern("(")).toBe(true);
    expect(badPattern("")).toBe(false);
    expect(badPattern("a|b")).toBe(false);
  });

  it("highlights every match", () => {
    expect(highlightMatches("Slept, then slept", "slept")).toBe(
      "\ue000Slept\ue001, then \ue000slept\ue001",
    );
  });
});
