import { describe, expect, it } from "vitest";
import { agingBucket, callbackIds, profit, toCsv, type AJob } from "./analytics";

const job = (p: Partial<AJob>): AJob => ({
  id: "a", job_number: 1, status: "completed", priority: "normal", created_at: "2026-01-01T08:00:00Z", scheduled_date: "2026-01-01", scheduled_start: null,
  completed_at: "2026-01-01T12:00:00Z", actual_start: "2026-01-01T10:00:00Z", actual_end: "2026-01-01T12:00:00Z", location_id: "L1", customer_id: "c",
  customer_name: "C", job_group: "PM", price_level: "Standard", lead: "t1", techs: ["t1"], equipment: [],
  lines: [{ qty: 1, unit_price: 300, unit_cost: 0, line_type: "labor", description: "Labor", price_book_item_id: null }, { qty: 2, unit_price: 50, unit_cost: 20, line_type: "material", description: "Filter", price_book_item_id: null }],
  ...p,
});

describe("analytics rules", () => {
  it("profit is billed minus part cost when no labor rate is set", () => {
    expect(profit(job({}), null)).toBe(360);
  });
  it("profit subtracts on-site hours × labor rate when set", () => {
    expect(profit(job({}), 40)).toBe(280); // 2h × $40
  });
  it("a repeat visit to the same location within 30 days is a callback", () => {
    const a = job({ id: "a" });
    const b = job({ id: "b", created_at: "2026-01-20T08:00:00Z", completed_at: null });
    const c = job({ id: "c", location_id: "L2", created_at: "2026-01-01T08:00:00Z", completed_at: "2026-01-01T12:00:00Z" });
    expect([...callbackIds([a, b, c])]).toEqual(["a"]);
  });
  it("no callback after 30 days", () => {
    expect(callbackIds([job({ id: "a" }), job({ id: "b", created_at: "2026-02-05T08:00:00Z", completed_at: null })]).size).toBe(0);
  });
  it("aging buckets at 30/60/90 days past due", () => {
    const inv = (due: string) => ({ id: "i", number: null, customer: "", total: 1, amount_paid: 0, issued_at: null, due_at: due, status: "sent" });
    const today = new Date("2026-04-01T00:00:00Z");
    expect(agingBucket(inv("2026-04-10"), today)).toBe("Current");
    expect(agingBucket(inv("2026-03-15"), today)).toBe("1–30");
    expect(agingBucket(inv("2026-02-15"), today)).toBe("31–60");
    expect(agingBucket(inv("2026-01-15"), today)).toBe("61–90");
    expect(agingBucket(inv("2025-12-01"), today)).toBe("90+");
  });
  it("csv escapes commas and quotes", () => {
    expect(toCsv([{ a: 'x,"y"', b: 1 }])).toBe('a,b\n"x,""y""",1');
  });
});
