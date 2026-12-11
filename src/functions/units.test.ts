import { describe, expect, it } from "vitest";
import { amountsIn, convertQty, ingredientIn, unitChoices } from "./units";
import { groceryList, parseIngredient } from "./meals";

describe("units", () => {
  it("converts cups to fl oz and can", () => {
    expect(convertQty(1, "cup", "oz")).toBeCloseTo(8, 0);
    expect(convertQty(2, "clove", "g")).toBeNull();
  });
  it("shows cans rounded up with the written amount", () => {
    expect(amountsIn([["cup", 1.5]], "can")).toEqual(["1 can (1 ½ cups)"]);
    expect(amountsIn([["cup", 1.5]], "oz")).toEqual(["12 oz"]);
    expect(amountsIn([["cup", 1.5]])).toEqual(["1 ½ cups"]);
  });
  it("adds up amounts in different units", () => {
    expect(
      amountsIn(
        [
          ["cup", 1],
          ["tbsp", 2],
        ],
        "oz",
      ),
    ).toEqual(["9 oz"]);
  });
  it("offers only units that convert", () => {
    expect(unitChoices("clove")).toEqual([]);
    expect(unitChoices("cup")).toContain("can");
  });
  it("applies a picked unit on the grocery list and recipe", () => {
    const i = parseIngredient("1 1/2 cups coconut milk")!;
    const [item] = groceryList(
      [{ name: "Curry", factor: 1, ingredients: [i] }],
      { "coconut milk": "can" },
    );
    expect(item.amounts).toEqual(["1 can (1 ½ cups)"]);
    expect(item.unitChoices).toContain("oz");
    expect(ingredientIn(i, 2, "can")).toBe("2 cans (3 cups) coconut milk");
  });
});
