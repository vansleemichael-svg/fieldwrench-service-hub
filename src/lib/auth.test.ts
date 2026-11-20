import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), rpc: vi.fn(), needsMfa: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  auth: { getSession: mocks.getSession }, rpc: mocks.rpc,
} }));
vi.mock("./mfa", () => ({ needsMfa: mocks.needsMfa }));
import { fetchMe, meQuery, prepareLogin } from "./auth";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ data: { session: { user: { id: "tech-user", email: "tech@example.test" } } }, error: null });
  mocks.needsMfa.mockResolvedValue(false);
  mocks.rpc.mockResolvedValue({ data: {
    user_id: "tech-user", group: "technician", roles: ["technician"], name: "Test technician",
    employee_id: "employee-1", initials: "TT", permissions: { view_analytics: false },
  }, error: null });
});

describe("login identity readiness", () => {
  it("replaces a cached signed-out identity before navigating a technician", async () => {
    const qc = new QueryClient();
    qc.setQueryData(meQuery.queryKey, null);
    expect(await prepareLogin(qc)).toBe("/tech");
    expect(qc.getQueryData<{ employeeId: string }>(meQuery.queryKey)?.employeeId).toBe("employee-1");
    await qc.ensureQueryData(meQuery);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc).toHaveBeenCalledWith("login_context");
  });
  it("does not interpret a failed role read as an unassigned account", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: new Error("Network unavailable") });
    await expect(fetchMe()).rejects.toThrow("Network unavailable");
  });
  it("requires MFA before fetching protected identity", async () => {
    mocks.needsMfa.mockResolvedValue(true);
    expect(await prepareLogin(new QueryClient())).toBe("/mfa");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("cannot mix a previous user's identity with the new session", async () => {
    mocks.rpc.mockResolvedValue({ data: { user_id: "old-user" }, error: null });
    await expect(fetchMe()).rejects.toThrow("Couldn't load your account");
  });
});