import { describe, expect, it } from "vitest";
import { currentPay, filterWorkers, needsDispatchLink, paySchema, statusTone, workerSchema, type WorkerRow } from "./workerRules";

const w = (o: Partial<WorkerRow>): WorkerRow => ({ id: "x", full_name: "A", worker_type: "w2_technician", status: "active", home_shop: null, trades: [], employee_id: null, archived_at: null, ...o });
const base = { full_name: "Ann", email: "", phone: "", worker_type: "w2_technician" as const, status: "active" as const, trades: [], hire_date: "", termination_date: "", home_shop: "", supervisor_id: null, employee_id: null, emergency_contact_name: "", emergency_contact_phone: "", payroll_ref: "" };

describe("workerRules", () => {
  it("hides archived workers unless asked", () => {
    const rows = [w({ id: "1" }), w({ id: "2", archived_at: "2026-01-01" })];
    expect(filterWorkers(rows, {}).map((r) => r.id)).toEqual(["1"]);
    expect(filterWorkers(rows, { archived: true })).toHaveLength(2);
  });
  it("filters by type, status, shop and search", () => {
    const rows = [w({ id: "1", full_name: "Bo", home_shop: "North" }), w({ id: "2", full_name: "Cy", worker_type: "sub_1099", status: "on_leave" })];
    expect(filterWorkers(rows, { type: "sub_1099" }).map((r) => r.id)).toEqual(["2"]);
    expect(filterWorkers(rows, { status: "active" }).map((r) => r.id)).toEqual(["1"]);
    expect(filterWorkers(rows, { shop: "North" }).map((r) => r.id)).toEqual(["1"]);
    expect(filterWorkers(rows, { q: "nor" }).map((r) => r.id)).toEqual(["1"]);
  });
  it("maps status to badge tone", () => {
    expect(statusTone("active")).toBe("ok");
    expect(statusTone("on_leave")).toBe("warn");
    expect(statusTone("inactive")).toBe("muted");
  });
  it("flags W-2 techs and apprentices without a dispatch link only", () => {
    expect(needsDispatchLink({ worker_type: "w2_technician", employee_id: null })).toBe(true);
    expect(needsDispatchLink({ worker_type: "apprentice_helper", employee_id: null })).toBe(true);
    expect(needsDispatchLink({ worker_type: "w2_technician", employee_id: "e" })).toBe(false);
    expect(needsDispatchLink({ worker_type: "sub_1099", employee_id: null })).toBe(false);
  });
  it("picks the latest pay effective on or before today", () => {
    const rows = [
      { id: "a", effective_date: "2026-01-01", created_at: "1" },
      { id: "b", effective_date: "2026-06-01", created_at: "1" },
      { id: "c", effective_date: "2027-01-01", created_at: "1" },
    ];
    expect(currentPay(rows, "2026-07-01")?.id).toBe("b");
    expect(currentPay(rows, "2025-01-01")).toBeNull();
  });
  it("requires an end date when inactive and end after hire", () => {
    expect(workerSchema.safeParse({ ...base, status: "inactive" }).success).toBe(false);
    expect(workerSchema.safeParse({ ...base, hire_date: "2026-05-01", termination_date: "2026-04-01" }).success).toBe(false);
    expect(workerSchema.safeParse({ ...base, status: "inactive", termination_date: "2026-04-01" }).success).toBe(true);
  });
  it("requires a name and valid email", () => {
    expect(workerSchema.safeParse({ ...base, full_name: " " }).success).toBe(false);
    expect(workerSchema.safeParse({ ...base, email: "nope" }).success).toBe(false);
  });
  it("rejects negative pay and blank reason", () => {
    const p = { pay_type: "hourly", base_rate: "30", effective_date: "2026-01-01", reason: "Raise", pay_notes: "" };
    expect(paySchema.safeParse(p).success).toBe(true);
    expect(paySchema.safeParse({ ...p, base_rate: "-1" }).success).toBe(false);
    expect(paySchema.safeParse({ ...p, reason: " " }).success).toBe(false);
  });
});
