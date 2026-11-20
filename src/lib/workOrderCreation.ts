export function creationSchedule(date: string, time: string, duration: number, lead: string, dispatch: boolean) {
  if (!Number.isFinite(duration) || duration < 15) throw new Error("Duration must be at least 15 minutes");
  if (dispatch && (!lead || !date || !time)) throw new Error("Choose a lead technician, date and start time to dispatch");
  const start = lead && date && time ? new Date(`${date}T${time}`) : null;
  if (start && Number.isNaN(start.getTime())) throw new Error("Choose a valid date and start time");
  return { scheduled_date: start ? date : null, scheduled_start: start?.toISOString() ?? null, scheduled_end: start ? new Date(start.getTime() + duration * 60000).toISOString() : null, status: dispatch ? "dispatched" as const : start ? "scheduled" as const : "unscheduled" as const, sort_order: 0 };
}