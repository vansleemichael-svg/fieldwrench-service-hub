import { z } from "zod";

export const WORKER_TYPES = ["w2_technician", "apprentice_helper", "sub_1099", "dispatch_office"] as const;
export const WORKER_STATUSES = ["active", "onboarding", "on_leave", "inactive"] as const;
export const TRADES = ["hvac", "plumbing", "electrical", "solar"] as const;
export const PAY_TYPES = ["hourly", "flat_rate", "salary", "blended"] as const;
export type WorkerType = (typeof WORKER_TYPES)[number];
export type WorkerStatus = (typeof WORKER_STATUSES)[number];

export const TYPE_LABEL: Record<WorkerType, string> = { w2_technician: "W-2 technician", apprentice_helper: "Apprentice / helper", sub_1099: "1099 subcontractor", dispatch_office: "Dispatch / office" };
export const STATUS_LABEL: Record<WorkerStatus, string> = { active: "Active", onboarding: "Onboarding", on_leave: "On leave", inactive: "Inactive" };
export const TRADE_LABEL: Record<(typeof TRADES)[number], string> = { hvac: "HVAC", plumbing: "Plumbing", electrical: "Electrical", solar: "Solar" };
export const PAY_LABEL: Record<(typeof PAY_TYPES)[number], string> = { hourly: "Hourly", flat_rate: "Flat rate", salary: "Salary", blended: "Blended" };

/** Semantic tone for the status badge. */
export function statusTone(s: WorkerStatus): "ok" | "info" | "warn" | "muted" {
  return s === "active" ? "ok" : s === "onboarding" ? "info" : s === "on_leave" ? "warn" : "muted";
}

export type WorkerRow = { id: string; full_name: string; worker_type: WorkerType; status: WorkerStatus; home_shop: string | null; trades: string[]; employee_id: string | null; archived_at: string | null; email?: string | null; phone?: string | null };

/** Field techs and apprentices should be linked to a dispatch employee so they can be scheduled. */
export const needsDispatchLink = (w: Pick<WorkerRow, "worker_type" | "employee_id">) =>
  (w.worker_type === "w2_technician" || w.worker_type === "apprentice_helper") && !w.employee_id;

export type WorkerFilter = { q?: string; type?: WorkerType | ""; status?: WorkerStatus | ""; shop?: string; archived?: boolean };
export function filterWorkers<T extends WorkerRow>(rows: T[], f: WorkerFilter): T[] {
  const q = (f.q ?? "").trim().toLowerCase();
  return rows.filter((w) =>
    (f.archived ? true : !w.archived_at) &&
    (!f.type || w.worker_type === f.type) &&
    (!f.status || w.status === f.status) &&
    (!f.shop || (w.home_shop ?? "") === f.shop) &&
    (!q || [w.full_name, w.home_shop, w.email, w.phone].some((v) => (v ?? "").toLowerCase().includes(q))),
  ).sort((a, b) => a.full_name.localeCompare(b.full_name));
}

/** Current pay = latest effective_date on or before today (ties: newest entry). */
export function currentPay<T extends { effective_date: string; created_at: string }>(rows: T[], today: string): T | null {
  return rows.filter((r) => r.effective_date <= today)
    .sort((a, b) => b.effective_date.localeCompare(a.effective_date) || b.created_at.localeCompare(a.created_at))[0] ?? null;
}

const opt = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const date = z.string().trim().transform((v) => v || null).refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use a valid date");
export const workerSchema = z.object({
  full_name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().max(255).refine((v) => !v || z.string().email().safeParse(v).success, "Enter a valid email").transform((v) => v || null),
  phone: z.string().trim().max(40).refine((v) => !v || /^[0-9+().\-\s]{7,40}$/.test(v), "Enter a valid phone").transform((v) => v || null),
  worker_type: z.enum(WORKER_TYPES),
  status: z.enum(WORKER_STATUSES),
  trades: z.array(z.enum(TRADES)),
  hire_date: date,
  termination_date: date,
  home_shop: opt(100),
  supervisor_id: z.string().uuid().nullable(),
  employee_id: z.string().uuid().nullable(),
  emergency_contact_name: opt(100),
  emergency_contact_phone: opt(40),
  payroll_ref: opt(100),
}).superRefine((v, ctx) => {
  if (v.status === "inactive" && !v.termination_date) ctx.addIssue({ code: "custom", path: ["termination_date"], message: "End date is required when inactive" });
  if (v.hire_date && v.termination_date && v.termination_date < v.hire_date) ctx.addIssue({ code: "custom", path: ["termination_date"], message: "End date can't be before hire date" });
});
export type WorkerInput = z.input<typeof workerSchema>;

export const paySchema = z.object({
  pay_type: z.enum(PAY_TYPES),
  base_rate: z.coerce.number().min(0, "Rate can't be negative").max(9_999_999),
  effective_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date"),
  reason: z.string().trim().min(1, "Reason is required").max(500),
  pay_notes: z.string().trim().max(500).transform((v) => v || null),
});
