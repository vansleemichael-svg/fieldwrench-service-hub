export interface StopTiming { id: string; scheduled_start: string; duration_min: number; type: string; notes: string | null; checklist: unknown; ride_along_employee_id: string | null }
export function stopEnd(stop: Pick<StopTiming, "scheduled_start" | "duration_min">): string {
  return new Date(Date.parse(stop.scheduled_start) + stop.duration_min * 60_000).toISOString();
}
/** Material values only: acknowledging must not invalidate the route cache. */
export function stopFingerprint(stop: StopTiming | null): string {
  return stop ? JSON.stringify([stop.id, stop.scheduled_start, stop.duration_min, stop.type, stop.notes, stop.checklist, stop.ride_along_employee_id]) : "no-stop";
}
export function timeInZone(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(instant));
}
/** Resolve company-local time, checking the round-trip to reject DST gaps. */
export function stopInstant(date: string, time: string, timeZone: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new Error("Choose a valid date and time");
  const target = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(target)) throw new Error("Choose a valid date and time");
  const formatter = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  let candidate = target;
  for (let i = 0; i < 4; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(candidate)).map((p) => [p.type, p.value]));
    const local = `${parts["year"]}-${parts["month"]}-${parts["day"]}T${parts["hour"]}:${parts["minute"]}:00Z`;
    const delta = target - Date.parse(local);
    if (delta === 0) return new Date(candidate).toISOString();
    candidate += delta;
  }
  throw new Error("That time does not exist in the company time zone");
}