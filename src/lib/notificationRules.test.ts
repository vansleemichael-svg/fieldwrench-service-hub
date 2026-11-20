import { describe, expect, it } from "vitest";
import { notificationKind, dropSafety } from "./notificationRules";
import { requireWritten } from "./writeSafety";
describe("technician notification rules", () => {
  it("new lead or assistant gets assigned even when time also changes", () => expect(notificationKind(false, true, true, false)).toBe("assigned"));
  it("removed lead or assistant gets removed", () => expect(notificationKind(true, false, true, false)).toBe("removed"));
  it("remaining crew gets rescheduled", () => expect(notificationKind(true, true, true, false)).toBe("rescheduled"));
  it("no-op does not notify", () => expect(notificationKind(true, true, false, false)).toBeNull());
  it("actor is not notified", () => expect(notificationKind(false, true, true, true)).toBeNull());
  it("completed jobs cannot move", () => expect(dropSafety({ status: "completed" })).toBe("blocked"));
  it("checked-in jobs need confirmation", () => expect(dropSafety({ status: "in_progress", actual_start: "2026-10-27T14:00:00Z" })).toBe("confirm"));
  it("unstarted jobs can move", () => expect(dropSafety({ status: "scheduled" })).toBe("allow"));
  it("zero-row updates cannot show saved", () => expect(() => requireWritten({ data: [], error: null })).toThrow("Save blocked"));
  it("denied inserts cannot show saved", () => expect(() => requireWritten({ data: null, error: { message: "denied" } })).toThrow("denied"));
});