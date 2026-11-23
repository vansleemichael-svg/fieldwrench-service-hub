import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { docsAllowed, docsCookieString, isFieldWrenchHost } from "./docsCookie";

describe("docs cookie", () => {
  it("only on fieldwrenchpro.com hosts", () => {
    expect(isFieldWrenchHost("fieldwrenchpro.com")).toBe(true);
    expect(isFieldWrenchHost("www.fieldwrenchpro.com")).toBe(true);
    expect(isFieldWrenchHost("evilfieldwrenchpro.com")).toBe(false);
    expect(isFieldWrenchHost("localhost")).toBe(false);
    expect(isFieldWrenchHost("id-preview--x.lovable.app")).toBe(false);
  });
  it("Max-Age is seconds until expiry", () => {
    expect(docsCookieString("tok", 1000, 400)).toBe("fw_docs=tok; Domain=.fieldwrenchpro.com; Path=/; Secure; SameSite=Lax; Max-Age=600");
  });
  it("clears when signed out or expired", () => {
    expect(docsCookieString(null, null, 0)).toBe("fw_docs=; Domain=.fieldwrenchpro.com; Path=/; Secure; SameSite=Lax; Max-Age=0");
    expect(docsCookieString("tok", 100, 200)).toContain("Max-Age=0");
  });
  it("requires aal2 when a factor is verified", () => {
    expect(docsAllowed("aal1", "aal2")).toBe(false);
    expect(docsAllowed("aal2", "aal2")).toBe(true);
    expect(docsAllowed("aal1", "aal1")).toBe(true);
  });
});
