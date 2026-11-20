import { describe, expect, it } from "vitest";
import { moveItem, packColumn, reassignTechnician, unassignedSchedule } from "./schedule";

describe("packColumn", () => {
  it("packs jobs back to back from the day start using durations", () => {
    const slots = packColumn(
      [
        { id: "a", duration_min: 60 },
        { id: "b", duration_min: 90 },
        { id: "c", duration_min: 30 },
      ],
      "2026-10-27",
      "08:00",
    );
    expect(slots.map((s) => [s.start.getHours(), s.start.getMinutes()])).toEqual([
      [8, 0],
      [9, 0],
      [10, 30],
    ]);
    expect(slots[2]!.end.getHours()).toBe(11);
  });
});

describe("moveItem", () => {
  it("moving a job earlier pushes the others later", () => {
    const lists = { t1: [{ id: "a" }, { id: "b" }, { id: "c" }] };
    const next = moveItem(lists, "t1", "t1", "c", 0);
    expect(next["t1"]!.map((x) => x.id)).toEqual(["c", "a", "b"]);
  });
  it("moving to another technician removes it from the source", () => {
    const lists = { t1: [{ id: "a" }, { id: "b" }], t2: [{ id: "x" }] };
    const next = moveItem(lists, "t1", "t2", "a", 1);
    expect(next["t1"]!.map((x) => x.id)).toEqual(["b"]);
    expect(next["t2"]!.map((x) => x.id)).toEqual(["x", "a"]);
  });
});

describe("dispatch assignment rules", () => {
  it("unassign clears all technicians, schedule and position and resets status", () => {
    const before = { work_order_assignments: [{ employee_id: "lead", is_lead: true }, { employee_id: "assistant", is_lead: false }], scheduled_date: "2026-10-27", scheduled_start: "2026-10-27T08:00:00Z", scheduled_end: "2026-10-27T09:00:00Z", sort_order: 4, status: "scheduled" };
    const job = { ...before, ...unassignedSchedule() };
    expect(job).toEqual({ work_order_assignments: [], scheduled_date: null, scheduled_start: null, scheduled_end: null, sort_order: 0, status: "unscheduled" });
  });
  it("moving the lead preserves assistants and assignment metadata", () => {
    expect(reassignTechnician([{ employee_id: "a", is_lead: true, slot: null }, { employee_id: "b", is_lead: false, slot: 1 }], "a", "c")).toEqual([{ employee_id: "b", is_lead: false, slot: 1 }, { employee_id: "c", is_lead: true, slot: null }]);
  });
  it("moving an assistant preserves the lead and other assistants", () => {
    expect(reassignTechnician([{ employee_id: "a", is_lead: true }, { employee_id: "b", is_lead: false }, { employee_id: "c", is_lead: false }], "b", "d")).toEqual([{ employee_id: "a", is_lead: true }, { employee_id: "c", is_lead: false }, { employee_id: "d", is_lead: false }]);
  });
  it("moving onto an already assigned technician merges without duplicates", () => {
    expect(reassignTechnician([{ employee_id: "a", is_lead: true }, { employee_id: "b", is_lead: false }], "a", "b")).toEqual([{ employee_id: "b", is_lead: true }]);
  });
});
