import { describe, expect, it } from "vitest";
import { safeDocsNext } from "./docsRedirect";

describe("safeDocsNext", () => {
  it("allows docs URLs", () => expect(safeDocsNext("https://docs.fieldwrenchpro.com/guides/start")).toBe("https://docs.fieldwrenchpro.com/guides/start"));
  it("rejects another domain", () => expect(safeDocsNext("https://evil.com/")).toBeNull());
  it("rejects look-alike host", () => expect(safeDocsNext("https://docs.fieldwrenchpro.com.evil.com/")).toBeNull());
  it("rejects javascript: URLs", () => {
    expect(safeDocsNext("javascript:alert(1)")).toBeNull();
    expect(safeDocsNext("JavaScript:alert(1)//https://docs.fieldwrenchpro.com/")).toBeNull();
  });
  it("rejects http, userinfo, protocol-relative, ports and empty", () => {
    expect(safeDocsNext("http://docs.fieldwrenchpro.com/")).toBeNull();
    expect(safeDocsNext("https://docs.fieldwrenchpro.com@evil.com/")).toBeNull();
    expect(safeDocsNext("//docs.fieldwrenchpro.com/")).toBeNull();
    expect(safeDocsNext("https://docs.fieldwrenchpro.com:8443/")).toBeNull();
    expect(safeDocsNext("https://docs.fieldwrenchpro.com")).toBeNull();
    expect(safeDocsNext(undefined)).toBeNull();
  });
});
