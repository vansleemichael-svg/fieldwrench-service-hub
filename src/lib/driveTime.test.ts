import { describe, expect, it } from "vitest";
import { dateKeyIn, driveMinutes, driveSourceKey, firstJobToday, leaveByTiming, mapsDirectionsUrl } from "./driveTime";

const day = dateKeyIn(new Date(), "America/New_York");
const job = (id: string, date: string | null, start: string | null) => ({ id, scheduled_date: date, scheduled_start: start });

describe("leave-by drive time", () => {
  const stop = { id: "TEST-stop", scheduled_start: "2026-11-21T13:00:00Z", duration_min: 30, type: "TEST Prep", notes: null, checklist: [], ride_along_employee_id: null };
  it("no stop preserves job start minus drive", () => expect(leaveByTiming("2026-11-21T14:00:00Z", 1800)).toEqual({ leaveBy: "2026-11-21T13:30:00.000Z", lateMinutes: 0 }));
  it("never departs before a stop ends", () => expect(leaveByTiming("2026-11-21T13:45:00Z", 1800, stop)).toEqual({ leaveBy: "2026-11-21T13:30:00.000Z", lateMinutes: 15 }));
  it("a stop does not force an earlier unnecessary departure", () => expect(leaveByTiming("2026-11-21T15:00:00Z", 1800, stop).leaveBy).toBe("2026-11-21T14:30:00.000Z"));
  it("separates tenant/employee route cache keys", () => expect(driveSourceKey("TEST-A", "tech", "shop", "job", "start", stop)).not.toBe(driveSourceKey("TEST-B", "tech", "shop", "job", "start", stop)));
  it("refreshes route cache when stop end changes", () => expect(driveSourceKey("TEST-A", "tech", "shop", "job", "start", stop)).not.toBe(driveSourceKey("TEST-A", "tech", "shop", "job", "start", { ...stop, duration_min: 45 })));
  it("picks only the earliest job of today", () => {
    const rows = [
      job("later", day, `${day}T14:00:00`),
      job("first", day, `${day}T08:30:00`),
      job("middle", day, `${day}T11:00:00`),
    ];
    expect(firstJobToday(rows, "America/New_York")?.id).toBe("first");
  });

  it("breaks a shared start time the same way every time", () => {
    const rows = [job("b", day, `${day}T08:30:00`), job("a", day, `${day}T08:30:00`)];
    expect(firstJobToday(rows, "America/New_York")?.id).toBe("a");
    expect(firstJobToday(rows.reverse(), "America/New_York")?.id).toBe("a");
  });

  it("ignores jobs on other days, tomorrow included", () => {
    const today = job("today", day, `${day}T09:00:00`);
    const tomorrow = job("tomorrow", "2099-01-01", "2099-01-01T07:00:00");
    expect(firstJobToday([today, tomorrow], "America/New_York")?.id).toBe("today");
    expect(firstJobToday([tomorrow], "America/New_York")).toBeNull();
  });

  it("returns nothing when today has no scheduled job", () => {
    expect(firstJobToday([job("undated", null, null)], "America/New_York")).toBeNull();
    expect(firstJobToday([], "America/New_York")).toBeNull();
  });

  it("rounds drive time up to whole minutes and never to zero", () => {
    expect(driveMinutes(2280)).toBe(38);
    expect(driveMinutes(30)).toBe(1);
    expect(driveMinutes(0)).toBe(1);
  });

  it("builds office-to-job directions", () => {
    const url = mapsDirectionsUrl("1 Main St, Boston, MA", "5 Oak Ave, Quincy, MA");
    expect(url).toContain("https://www.google.com/maps/dir/?");
    expect(url).toContain("origin=1+Main+St%2C+Boston%2C+MA");
    expect(url).toContain("destination=5+Oak+Ave%2C+Quincy%2C+MA");
    expect(url).toContain("travelmode=driving");
  });
});
