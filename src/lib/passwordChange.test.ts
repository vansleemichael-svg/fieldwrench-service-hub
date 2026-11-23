import { describe, expect, it } from "vitest";
import { passwordChangeError, PW_MAX, PW_MIN } from "./passwordRules";

describe("own password change", () => {
  it("needs the current password", () => expect(passwordChangeError("", "newpass123", "newpass123")).toMatch(/current password/));
  it("rejects a mismatched confirm", () => expect(passwordChangeError("old-pass1", "newpass123", "newpass124")).toMatch(/don't match/));
  it("matches account creation limits (8–200)", () => {
    expect([PW_MIN, PW_MAX]).toEqual([8, 200]);
    expect(passwordChangeError("old-pass1", "short7!", "short7!")).toMatch(/at least 8/);
    expect(passwordChangeError("old-pass1", "x".repeat(201), "x".repeat(201))).toMatch(/at most 200/);
  });
  it("rejects reusing the same password", () => expect(passwordChangeError("samepass1", "samepass1", "samepass1")).toMatch(/different/));
  it("accepts a valid change", () => expect(passwordChangeError("old-pass1", "newpass123", "newpass123")).toBeNull());
});
