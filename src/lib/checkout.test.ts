import { describe, expect, it } from "vitest";
import { missingForCheckout, minutesBetween } from "./checkout";

const base = { description: "", completion_notes: "", status_code_id: null, equipmentCount: 0, lineCount: 0, checklist: [], photoCount: 0, signature_path: null };

describe("check-out requirements", () => {
  it("defaults to requiring work performed notes", () => {
    expect(missingForCheckout(base, null)).toEqual(["Work performed notes"]);
    expect(missingForCheckout({ ...base, completion_notes: "Replaced fan" }, null)).toEqual([]);
  });
  it("lists only the fields the job group requires", () => {
    expect(missingForCheckout(base, ["signature", "line_items"])).toEqual(["Time & material"]);
  });
  it("never requires legacy checklist completion", () => {
    expect(missingForCheckout({ ...base, checklist: [{ done: true }, { done: false }] }, ["checklist"])).toEqual([]);
  });
  it("never blocks checkout for a missing signature even when configured", () => {
    expect(missingForCheckout(base, ["signature"])).toEqual([]);
  });
  it("keeps other configured requirements enforced", () => {
    expect(missingForCheckout(base, ["description", "completion_notes", "equipment", "photo", "status_code"])).toEqual(["Work description", "Work performed notes", "Job status", "Equipment serviced", "At least one photo"]);
  });
  it("computes on-site minutes", () => {
    expect(minutesBetween("2026-01-01T09:00:00Z", "2026-01-01T10:30:00Z")).toBe(90);
  });
});
