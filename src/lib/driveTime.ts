/** Pure helpers behind the technician "leave by" line. Safe in the browser and on the server. */
import { stopEnd, stopFingerprint, type StopTiming } from "./shopStopRules";

export function driveSourceKey(companyId: string, employeeId: string, origin: string, dest: string, start: string, stop: StopTiming | null): string {
  return JSON.stringify([companyId, employeeId, origin, dest, start, stopFingerprint(stop)]);
}
export function leaveByTiming(start: string, durationS: number, stop: StopTiming | null = null) {
  const jobStart = Date.parse(start);
  const recommended = jobStart - durationS * 1000;
  const departure = stop ? Math.max(recommended, Date.parse(stopEnd(stop))) : recommended;
  return { leaveBy: new Date(departure).toISOString(), lateMinutes: Math.max(0, Math.ceil((departure + durationS * 1000 - jobStart) / 60_000)) };
}

export interface DriveJobRow {
  id: string;
  scheduled_date: string | null;
  scheduled_start: string | null;
}

/** Calendar day (YYYY-MM-DD) of an instant inside a time zone. */
export function dateKeyIn(d: Date, timeZone?: string | null): string {
  const opts: Intl.DateTimeFormatOptions = { year: "numeric", month: "2-digit", day: "2-digit" };
  try {
    return new Intl.DateTimeFormat("en-CA", timeZone ? { ...opts, timeZone } : opts).format(d);
  } catch {
    return new Intl.DateTimeFormat("en-CA", opts).format(d);
  }
}

/**
 * The technician's earliest job today, or null when they have none.
 * Exactly one job can win, so the schedule shows at most one "leave by" line.
 */
export function firstJobToday<T extends DriveJobRow>(rows: T[], timeZone?: string | null, dayOffset = 0): T | null {
  const today = dateKeyIn(new Date(Date.now() + dayOffset * 86_400_000), timeZone);
  const todays = rows.filter((r) => r.scheduled_date === today && !!r.scheduled_start);
  if (!todays.length) return null;
  return todays.reduce((a, b) => {
    const at = new Date(a.scheduled_start as string).getTime();
    const bt = new Date(b.scheduled_start as string).getTime();
    // Jobs sharing a start time are broken the same way the server breaks them.
    if (at !== bt) return at < bt ? a : b;
    return a.id <= b.id ? a : b;
  });
}

/** Drive minutes, rounded up so a technician is never told a shorter trip than Google reported. */
export const driveMinutes = (durationS: number) => Math.max(1, Math.ceil(durationS / 60));

/** Google Maps directions from the office to the job. */
export function mapsDirectionsUrl(origin: string, destination: string) {
  const q = new URLSearchParams({ api: "1", origin, destination, travelmode: "driving" });
  return `https://www.google.com/maps/dir/?${q.toString()}`;
}
