/** Permission catalogue and group presets (the database holds the editable copy in role_permissions). */
export const PERMISSIONS = [
  ["view_analytics", "View analytics"],
  ["view_profit", "See profit, cost & margin"],
  ["view_wages", "See wage / labor cost figures"],
  ["view_full_dispatch", "See the full dispatch board"],
  ["manage_shop_stops", "Manage technician shop stops"],
  ["approve_discounts", "Approve discounts & invoice reductions"],
  ["approve_refunds", "Approve refunds"],
  ["edit_time_entries", "Correct check-in / check-out times"],
  ["edit_price_book", "Edit price book & prices"],
  ["manage_inventory", "Manage inventory & stock"],
  ["view_workers", "View workforce directory"],
  ["manage_workers", "Add & edit workers"],
  ["view_compensation", "See worker pay"],
  ["manage_compensation", "Change worker pay"],
  ["manage_settings", "Manage settings, job groups & lists"],
  ["manage_users", "Manage user accounts"],
  ["manage_roles", "Edit roles & permissions"],
  ["import_data", "Import data"],
  ["export_data", "Export data (CSV)"],
  ["delete_records", "Delete records"],
  ["delete_financials", "Delete payments, time entries & parts lines"],
  ["view_billing", "See billing & subscription"],
  ["view_as_technician", "Use “View as technician”"],
] as const;
export type Permission = (typeof PERMISSIONS)[number][0];
/** Never grantable to presets or individual users (database trigger enforces the same); Owners have them implicitly. */
export const OWNER_ONLY: readonly Permission[] = ["view_billing"];

export type Group = "owner" | "admin" | "supervisor" | "parts" | "office" | "technician";
export const GROUP_LABEL: Record<Group, string> = { owner: "Owner", admin: "Admin", supervisor: "Office — Supervisor", parts: "Office — Parts", office: "Office", technician: "Field Technician" };
export const EDITABLE_GROUPS: Exclude<Group, "owner">[] = ["admin", "supervisor", "parts", "office", "technician"];
/** Office presets stored in user_roles.preset. */
export const OFFICE_PRESETS = ["supervisor", "parts"] as const;
export const isOfficeGroup = (g: Group | null | undefined) => g === "office" || g === "supervisor" || g === "parts";

/** Group from a user's role rows (mirrors user_group() in the database). */
export function groupFromRoles(rr: { role: string; preset: string | null }[]): Group | null {
  if (rr.some((r) => r.role === "owner")) return "owner";
  if (rr.some((r) => r.role === "admin")) return "admin";
  if (rr.some((r) => r.role === "office" && r.preset === "supervisor")) return "supervisor";
  if (rr.some((r) => r.role === "office" && r.preset === "parts")) return "parts";
  if (rr.some((r) => r.role === "office")) return "office";
  if (rr.some((r) => r.role === "technician")) return "technician";
  return null;
}

/** Owner and Admin accounts can only be created, changed or removed by an Owner. */
export const isPrivileged = (g: Group | null | undefined) => g === "owner" || g === "admin";
export function canAssignGroup(actor: Group | null | undefined, target: Group, current?: Group | null): boolean {
  if (actor === "owner") return true;
  if (actor !== "admin") return false;
  return !isPrivileged(target) && !isPrivileged(current ?? null);
}

/** Effective permission: owners always; else per-user override, else group preset. */
export function resolvePermission(
  group: Group | null,
  perm: string,
  presets: { group_key: string; permission: string; allowed: boolean }[],
  overrides: { permission: string; allowed: boolean }[],
): boolean {
  if (group === "owner") return true;
  if (!group) return false;
  const o = overrides.find((x) => x.permission === perm);
  if (o) return o.allowed;
  return presets.find((x) => x.group_key === group && x.permission === perm)?.allowed ?? false;
}
