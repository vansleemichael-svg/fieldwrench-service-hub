import { describe, expect, it } from "vitest";
import { defaultToken, resolveTechColors, TECH_PALETTE } from "./techColors";

describe("technician colors", () => {
  it("palette is a fixed set of 10 theme tokens", () => {
    expect(TECH_PALETTE.map((p) => p.token)).toEqual(["tc-1", "tc-2", "tc-3", "tc-4", "tc-5", "tc-6", "tc-7", "tc-8", "tc-9", "tc-10"]);
  });
  it("defaults cycle through the palette by position", () => {
    expect(defaultToken(0)).toBe("tc-1");
    expect(defaultToken(9)).toBe("tc-10");
    expect(defaultToken(10)).toBe("tc-1");
  });
  it("a user's own choice wins over the default", () => {
    expect(resolveTechColors(["a", "b"], { b: "tc-7" })).toEqual({ a: "tc-1", b: "tc-7" });
  });
  it("ignores values outside the palette (no free colors)", () => {
    expect(resolveTechColors(["a"], { a: "#ff0000" })).toEqual({ a: "tc-1" });
  });
});
