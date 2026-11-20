export type NotificationKind = "assigned" | "removed" | "rescheduled";
export function notificationKind(before: boolean, after: boolean, scheduleChanged: boolean, self: boolean): NotificationKind | null {
  if (self) return null;
  if (!before && after) return "assigned";
  if (before && !after) return "removed";
  return before && after && scheduleChanged ? "rescheduled" : null;
}
export function dropSafety(job: { status: string; actual_start?: string | null; actual_end?: string | null }): "blocked" | "confirm" | "allow" {
  if (["completed", "invoiced"].includes(job.status) || job.actual_end) return "blocked";
  return job.actual_start ? "confirm" : "allow";
}