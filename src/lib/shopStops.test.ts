import { describe, expect, it } from "vitest";
import { stopEnd, stopFingerprint, stopInstant } from "./shopStopRules";
const stop = { id: "TEST-stop", scheduled_start: "2026-11-21T13:00:00.000Z", duration_min: 30, type: "TEST Prep", notes: null, checklist: [], ride_along_employee_id: null };
describe("Shop Stop timing and cache rules", () => {
  it("a 30-minute 08:00 stop ends at 08:30", () => expect(stopEnd(stop)).toBe("2026-11-21T13:30:00.000Z"));
  it("resolves the company date rather than the browser zone", () => expect(stopInstant("2026-11-21", "08:00", "America/New_York")).toBe("2026-11-21T13:00:00.000Z"));
  it("resolves summer time correctly", () => expect(stopInstant("2026-07-01", "08:00", "America/New_York")).toBe("2026-07-01T12:00:00.000Z"));
  it("rejects a nonexistent spring-forward time", () => expect(() => stopInstant("2026-03-08", "02:30", "America/New_York")).toThrow("does not exist"));
  it("handles an overnight end", () => expect(stopEnd({ scheduled_start: "2026-11-22T04:45:00Z", duration_min: 30 })).toBe("2026-11-22T05:15:00.000Z"));
  it("acknowledgement does not change the fingerprint", () => expect(stopFingerprint({ ...stop, ...{ acknowledged_at: "2026-11-21T12:00:00Z" } })).toBe(stopFingerprint(stop)));
  it("a duration change invalidates the fingerprint", () => expect(stopFingerprint({ ...stop, duration_min: 45 })).not.toBe(stopFingerprint(stop)));
  it("a notes change invalidates the fingerprint", () => expect(stopFingerprint({ ...stop, notes: "TEST revised" })).not.toBe(stopFingerprint(stop)));
  it("deletion invalidates the fingerprint", () => expect(stopFingerprint(null)).not.toBe(stopFingerprint(stop)));
});