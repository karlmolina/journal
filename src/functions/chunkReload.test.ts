import { describe, expect, it } from "vitest";
import { chunkUrl, isChunkError } from "./chunkReload";

describe("chunk load errors", () => {
  const chrome = new TypeError(
    "Failed to fetch dynamically imported module: https://www.journal8.app/assets/Session-CZbu6As-.js",
  );

  it("recognises failed page imports", () => {
    expect(isChunkError(chrome)).toBe(true);
    expect(
      isChunkError(new TypeError("Importing a module script failed.")),
    ).toBe(true);
    expect(isChunkError(new Error("Cannot read properties of undefined"))).toBe(
      false,
    );
    expect(isChunkError("Failed to fetch dynamically imported module")).toBe(
      false,
    );
  });

  it("finds the file that failed", () => {
    expect(chunkUrl(chrome)).toBe(
      "https://www.journal8.app/assets/Session-CZbu6As-.js",
    );
    expect(
      chunkUrl(new TypeError("Importing a module script failed.")),
    ).toBeNull();
  });
});
