import { describe, expect, it } from "vitest";
import { creationSchedule } from "./workOrderCreation";
describe("new work order scheduling", () => {
  it("keeps jobs without a technician in Unscheduled even if a date was entered", () => {
    expect(creationSchedule("2026-10-27", "08:00", 60, "", false)).toEqual({ scheduled_date: null, scheduled_start: null, scheduled_end: null, status: "unscheduled", sort_order: 0 });
  });
  it("Save and dispatch requires a technician and schedule", () => {
    expect(() => creationSchedule("2026-10-27", "08:00", 60, "", true)).toThrow("Choose a lead technician");
    expect(() => creationSchedule("", "08:00", 60, "tech", true)).toThrow("Choose a lead technician");
  });
  it("Save and dispatch sets dispatched and computes the end time", () => {
    const row = creationSchedule("2026-10-27", "08:00", 90, "tech", true);
    expect(row.status).toBe("dispatched");
    expect(Date.parse(row.scheduled_end ?? "") - Date.parse(row.scheduled_start ?? "")).toBe(90 * 60000);
  });
});