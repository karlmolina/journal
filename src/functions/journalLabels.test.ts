import { describe, expect, it } from "vitest";
import {
  addWord,
  badPattern,
  highlightMatches,
  labelRegex,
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

const sleep = label("s", "Sleep", "sleep, slept, tired");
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
    expect(labelsFor(entry, [label("x", "X", "a(b")], [])).toEqual([]);
  });
});

describe("patterns", () => {
  it("tidies the list into commas, old | lists too", () => {
    expect(normalizePattern("sleep, slept ,tired")).toBe("sleep, slept, tired");
    expect(normalizePattern("walked|jogged|walk")).toBe(
      "walked, jogged, walk",
    );
    expect(normalizePattern("\\bnap(s)?\\b")).toBe("\\bnap(s)?\\b");
  });

  it("matches every form of each word", () => {
    const re = labelRegex("walk home, jog, bake, cry")!;
    for (const t of [
      "walk home",
      "Walked home",
      "walking  home",
      "walks home",
      "jogged",
      "jogging",
      "baked",
      "baking",
      "cried",
      "cries",
    ])
      expect(re.test(t), t).toBe(true);
    for (const t of ["walky", "sidewalk", "walk", "bakery shop"])
      expect(re.test(t), t).toBe(false);
  });

  it("matches whole words, unless the word ends in *", () => {
    expect(labelRegex("bed")!.test("bedtime")).toBe(false);
    expect(labelRegex("bed")!.test("went to bed")).toBe(true);
    expect(labelRegex("bed*")!.test("bedtime")).toBe(true);
  });

  it("still reads a regex", () => {
    expect(labelRegex("nap(s)?")!.test("two naps")).toBe(true);
  });

  it("flags patterns that aren't valid", () => {
    expect(badPattern("a(b")).toBe(true);
    expect(badPattern("")).toBe(false);
    expect(badPattern("a, b")).toBe(false);
  });

  it("adds a word once", () => {
    expect(addWord("sleep, tired", "nap")).toBe("sleep, tired, nap");
    expect(addWord("sleep|tired", "Tired")).toBe("sleep, tired");
    expect(addWord("", "  walk   home ")).toBe("walk home");
  });

  it("highlights every match", () => {
    expect(highlightMatches("Slept, then sleeping", "slept, sleep")).toBe(
      "\ue000Slept\ue001, then \ue000sleeping\ue001",
    );
  });
});
