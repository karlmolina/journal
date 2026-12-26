import { describe, expect, it } from "vitest";
import { describeHeld, noteBody, pageName } from "./holdNote";

describe("hold to note", () => {
  it("names the page and the nearest named thing", () => {
    document.body.innerHTML = `
      <section><h3>Day 2</h3>
        <button aria-label="Start Day 2"><svg><path id="icon"/></svg></button>
        <p id="plain">Some words here</p>
      </section>`;
    const icon = document.getElementById("icon")!;
    expect(describeHeld(icon, "/workouts/plan")).toBe(
      'Workouts › Plan · "Start Day 2" button',
    );
    const plain = document.getElementById("plain")!;
    expect(describeHeld(plain, "/workouts/plan")).toMatch(
      /^Workouts › Plan · "Day 2.*Some words here" card$/,
    );
  });

  it("names pages and writes the note with what was held", () => {
    expect(pageName("/meals/groceries")).toBe("Meals › Groceries");
    expect(pageName("/workouts")).toBe("Workouts › Workout");
    expect(noteBody('Sleep · "Save" button', "make it bigger")).toBe(
      '[Sleep · "Save" button] make it bigger',
    );
    expect(noteBody(null, "make it bigger")).toBe("make it bigger");
  });
});
