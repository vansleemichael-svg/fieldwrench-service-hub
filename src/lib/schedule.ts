/**
 * Dispatch scheduling math. Jobs in one technician column are packed back to back
 * starting at the day start, in their display order, using each job's duration.
 */
export interface SchedJob {
  id: string;
  duration_min: number;
}
export interface Slot {
  id: string;
  sort_order: number;
  start: Date;
  end: Date;
}

export function packColumn(jobs: SchedJob[], dateKey: string, dayStart: string): Slot[] {
  const [h = 8, m = 0] = dayStart.split(":").map(Number);
  const [y = 1970, mo = 1, d = 1] = dateKey.split("-").map(Number);
  let cursor = new Date(y, mo - 1, d, h, m || 0, 0, 0);
  return jobs.map((j, i) => {
    const start = new Date(cursor);
    const end = new Date(start.getTime() + Math.max(15, j.duration_min) * 60_000);
    cursor = end;
    return { id: j.id, sort_order: i, start, end };
  });
}

/** Move an item between/within ordered lists. Returns new lists (immutable). */
export function moveItem<T extends { id: string }>(
  lists: Record<string, T[]>,
  fromKey: string,
  toKey: string,
  id: string,
  toIndex: number,
): Record<string, T[]> {
  const next: Record<string, T[]> = { ...lists };
  const from = [...(next[fromKey] ?? [])];
  const idx = from.findIndex((x) => x.id === id);
  if (idx < 0) return lists;
  const item = from.splice(idx, 1)[0];
  if (!item) return lists;
  next[fromKey] = from;
  const to = fromKey === toKey ? from : [...(next[toKey] ?? [])];
  const clamped = Math.max(0, Math.min(toIndex, to.length));
  to.splice(clamped, 0, item);
  next[toKey] = to;
  return next;
}

/** Reassignment replaces only the source technician; an existing destination is merged. */
export function reassignTechnician<T extends { employee_id: string; is_lead: boolean }>(assignments: T[], from: string | null, to: string): T[] {
  const source = assignments.find((a) => a.employee_id === from);
  const destination = assignments.find((a) => a.employee_id === to);
  const remaining = assignments.filter((a) => a.employee_id !== from && a.employee_id !== to);
  if (destination) return [...remaining, { ...destination, is_lead: destination.is_lead || !!source?.is_lead }];
  if (source) return [...remaining, { ...source, employee_id: to }];
  return [...remaining, { employee_id: to, is_lead: assignments.length === 0 } as T];
}

export function unassignedSchedule() {
  return { scheduled_date: null, scheduled_start: null, scheduled_end: null, sort_order: 0, status: "unscheduled" as const, work_order_assignments: [] };
}
