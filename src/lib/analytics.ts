// Pure analytics math (tested in analytics.test.ts). Data is fetched in the analytics route.
export interface ALine { qty: number; unit_price: number; unit_cost: number; line_type: string; description: string; price_book_item_id: string | null }
export interface AJob {
  id: string;
  job_number: number;
  status: string;
  priority: string;
  created_at: string;
  scheduled_date: string | null;
  scheduled_start: string | null;
  completed_at: string | null;
  actual_start: string | null;
  actual_end: string | null;
  location_id: string;
  customer_id: string;
  customer_name: string;
  job_group: string;
  price_level: string;
  lead: string | null;
  techs: string[];
  equipment: string[];
  lines: ALine[];
}
export interface AInvoice { id: string; number: string | null; customer: string; total: number; amount_paid: number; issued_at: string | null; due_at: string | null; status: string }
export interface AClock { employee_id: string | null; started_at: string; ended_at: string | null }

const DAY = 86400000;
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const revenue = (j: AJob) => j.lines.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price), 0);
export const partCost = (j: AJob) => j.lines.filter((l) => l.line_type !== "labor").reduce((s, l) => s + Number(l.qty) * Number(l.unit_cost), 0);
export const onSiteMin = (j: AJob) => (j.actual_start && j.actual_end ? Math.max(0, (Date.parse(j.actual_end) - Date.parse(j.actual_start)) / 60000) : 0);
export const isDone = (j: AJob) => j.status === "completed" || j.status === "invoiced";

/** Profit = billed − part cost − (on-site hours × labor rate, only when a rate is set). */
export function profit(j: AJob, laborRate: number | null) {
  const labor = laborRate != null ? (onSiteMin(j) / 60) * laborRate * Math.max(1, j.techs.length) : 0;
  return revenue(j) - partCost(j) - labor;
}

/** Jobs that triggered a callback: another job at the same location or on the same equipment created within 30 days after completion. */
export function callbackIds(jobs: AJob[]): Set<string> {
  const out = new Set<string>();
  for (const a of jobs) {
    if (!a.completed_at) continue;
    const done = Date.parse(a.completed_at);
    for (const b of jobs) {
      if (b.id === a.id) continue;
      const t = Date.parse(b.created_at);
      if (t <= done || t - done > 30 * DAY) continue;
      if (b.location_id === a.location_id || b.equipment.some((e) => a.equipment.includes(e))) { out.add(a.id); break; }
    }
  }
  return out;
}

/** Minutes between consecutive jobs for the same tech on the same day (gap under 4h counts as driving). */
export function driveMinutes(jobs: AJob[], tech: string) {
  const mine = jobs.filter((j) => j.techs.includes(tech) && j.actual_start && j.actual_end).sort((a, b) => Date.parse(a.actual_start!) - Date.parse(b.actual_start!));
  let total = 0;
  for (let i = 1; i < mine.length; i++) {
    const prev = mine[i - 1]!, cur = mine[i]!;
    if (prev.actual_start!.slice(0, 10) !== cur.actual_start!.slice(0, 10)) continue;
    const gap = (Date.parse(cur.actual_start!) - Date.parse(prev.actual_end!)) / 60000;
    if (gap > 0 && gap < 240) total += gap;
  }
  return total;
}

export interface TechRow { id: string; name: string; jobs: number; revenue: number; profit: number; onSiteMin: number; avgOnSiteMin: number; driveMin: number; clockedMin: number; utilization: number | null; avgTicket: number; callbacks: number; callbackRate: number | null }
export function techStats(jobs: AJob[], clock: AClock[], techs: { id: string; name: string }[], laborRate: number | null, now = Date.now()): TechRow[] {
  const cb = callbackIds(jobs);
  return techs.map((t) => {
    const led = jobs.filter((j) => j.lead === t.id && isDone(j));
    const onsite = jobs.filter((j) => j.techs.includes(t.id) && isDone(j)).reduce((s, j) => s + onSiteMin(j), 0);
    const visited = jobs.filter((j) => j.techs.includes(t.id) && j.actual_end).length;
    const clocked = clock.filter((c) => c.employee_id === t.id).reduce((s, c) => s + Math.max(0, ((c.ended_at ? Date.parse(c.ended_at) : now) - Date.parse(c.started_at)) / 60000), 0);
    const rev = led.reduce((s, j) => s + revenue(j), 0);
    const callbacks = led.filter((j) => cb.has(j.id)).length;
    return {
      id: t.id, name: t.name, jobs: led.length, revenue: r2(rev), profit: r2(led.reduce((s, j) => s + profit(j, laborRate), 0)),
      onSiteMin: Math.round(onsite), avgOnSiteMin: visited ? Math.round(onsite / visited) : 0, driveMin: Math.round(driveMinutes(jobs, t.id)),
      clockedMin: Math.round(clocked), utilization: clocked > 0 ? Math.min(1, onsite / clocked) : null,
      avgTicket: led.length ? r2(rev / led.length) : 0, callbacks, callbackRate: led.length ? callbacks / led.length : null,
    };
  });
}

export function groupSum<T>(rows: T[], key: (r: T) => string, val: (r: T) => number) {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + val(r));
  return [...m.entries()].map(([k, v]) => ({ key: k, value: r2(v) })).sort((a, b) => b.value - a.value);
}

export type AgingBucket = "Current" | "1–30" | "31–60" | "61–90" | "90+";
export function agingBucket(inv: AInvoice, today: Date): AgingBucket {
  const ref = inv.due_at ?? inv.issued_at;
  if (!ref) return "Current";
  const days = Math.floor((today.getTime() - Date.parse(ref)) / DAY);
  if (days <= 0) return "Current";
  if (days <= 30) return "1–30";
  if (days <= 60) return "31–60";
  if (days <= 90) return "61–90";
  return "90+";
}
export const balance = (i: AInvoice) => r2(Number(i.total) - Number(i.amount_paid));

/** Hours between two timestamps, or null. */
export const hoursBetween = (a: string | null, b: string | null) => (a && b ? (Date.parse(b) - Date.parse(a)) / 3600000 : null);
export const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]!);
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}
