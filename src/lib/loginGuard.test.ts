import { describe, expect, it } from "vitest";
import { afterFailure, companySlugForHost, isLocked, LIMIT_PER_ID, slugFromHost } from "./loginGuard";

describe("companySlugForHost", () => {
  it("uses the subdomain when present", () => expect(companySlugForHost("acme.fieldwrenchpro.com")).toBe("acme"));
  it.each(["fieldwrenchpro.com", "www.fieldwrenchpro.com", "id-preview--x.lovable.app", null])("defaults %s to the demo company", (h) => expect(companySlugForHost(h)).toBe("demo"));
});

const now = new Date("2026-11-20T12:00:00Z");

describe("slugFromHost", () => {
  it("reads the company from its web address", () => expect(slugFromHost("acme.fieldwrenchpro.com")).toBe("acme"));
  it("bare domain has no company", () => expect(slugFromHost("fieldwrenchpro.com")).toBeNull());
  it("www is not a company", () => expect(slugFromHost("www.fieldwrenchpro.com")).toBeNull());
  it("other hosts have no company", () => expect(slugFromHost("acme.evil.com")).toBeNull());
});

describe("lockout", () => {
  it("5th failure locks for 15 minutes", () => {
    let a = null as ReturnType<typeof afterFailure> | null;
    for (let i = 0; i < LIMIT_PER_ID; i++) a = afterFailure(a, LIMIT_PER_ID, now);
    expect(isLocked(a, now)).toBe(true);
    expect(isLocked(a, new Date(now.getTime() + 14 * 60_000))).toBe(true);
    expect(isLocked(a, new Date(now.getTime() + 15 * 60_000 + 1))).toBe(false);
  });
  it("4 failures do not lock", () => {
    let a = null as ReturnType<typeof afterFailure> | null;
    for (let i = 0; i < 4; i++) a = afterFailure(a, LIMIT_PER_ID, now);
    expect(isLocked(a, now)).toBe(false);
  });
});
