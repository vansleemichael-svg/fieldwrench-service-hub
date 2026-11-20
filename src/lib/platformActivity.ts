/** Pure helpers that turn console audit rows into readable timeline entries. */
export type ActivityRow = {
  created_at: string; company_name: string | null; actor_name: string | null;
  source: string; action: string; entity: string | null; details: unknown; n: number;
};
export type EventKind = "company" | "access" | "invite" | "pause" | "danger" | "change";

const det = (d: unknown, k: string): string | null => {
  if (d && typeof d === "object" && k in d) { const v = (d as Record<string, unknown>)[k]; return v == null ? null : String(v); }
  return null;
};

const ENTITY_LABEL: Record<string, string> = {
  role_permissions: "permission row", user_roles: "role", work_orders: "job", customers: "customer",
  equipment: "equipment record", user_permission_overrides: "permission override", profiles: "profile",
};
const plural = (w: string, n: number) => (n === 1 ? w : w.endsWith("y") ? `${w.slice(0, -1)}ies` : `${w}s`);

export function eventKind(action: string): EventKind {
  if (action === "create_company" || action === "update_company") return "company";
  if (action === "enter_workspace" || action === "exit_workspace") return "access";
  if (action.startsWith("invite") || action.includes("revoke")) return "invite";
  if (action === "suspend_company" || action === "reactivate_company") return "pause";
  if (action === "archive_company" || action.startsWith("delete")) return "danger";
  return "change";
}

/** "Mike invited jane@x.com as Owner at Acme HVAC"; repeated rows collapse to "66 permission rows added". */
export function describeEvent(r: ActivityRow): string {
  const who = r.actor_name ?? "System";
  const at = r.company_name ? ` at ${r.company_name}` : "";
  const reason = det(r.details, "reason");
  const why = reason ? ` — “${reason}”` : "";
  switch (r.action) {
    case "create_company": return `${who} created ${r.company_name ?? det(r.details, "name") ?? "a company"}`;
    case "update_company": return `${who} updated company details${at}`;
    case "invite_owner": return `${who} invited ${det(r.details, "email") ?? "someone"} as Owner${at}`;
    case "resend_invite": return `${who} resent the invite to ${det(r.details, "email") ?? "someone"}${at}`;
    case "revoke_invite": return `${who} revoked the invite for ${det(r.details, "email") ?? "someone"}${at}`;
    case "enter_workspace": return `${who} entered${at || " a workspace"}${why}`;
    case "exit_workspace": return `${who} left${at || " a workspace"}`;
    case "suspend_company": return `${who} paused${at.replace(" at", "") || " a company"}${why}`;
    case "reactivate_company": return `${who} reactivated${at.replace(" at", "") || " a company"}${why}`;
    case "archive_company": return `${who} archived${at.replace(" at", "") || " a company"}${why}`;
  }
  const verb = r.action.toLowerCase().startsWith("insert") ? "added" : r.action.toLowerCase().startsWith("delete") ? "removed" : r.action.toLowerCase().startsWith("update") ? "changed" : r.action.replaceAll("_", " ");
  const thing = r.entity ? (ENTITY_LABEL[r.entity] ?? r.entity.replaceAll("_", " ")) : "record";
  if (r.n > 1) return `${r.n} ${plural(thing, r.n)} ${verb}${at}${r.actor_name ? ` by ${r.actor_name}` : ""}`;
  return `${who} ${verb} a ${thing}${at}`;
}

/** "just now", "5m ago", "2h ago", "3d ago", else a date. */
export function relativeTime(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "—";
  const s = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function groupByDay<T extends { created_at: string }>(rows: T[]): { day: string; rows: T[] }[] {
  const out: { day: string; rows: T[] }[] = [];
  for (const r of rows) {
    const day = new Date(r.created_at).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric", year: "numeric" });
    const last = out[out.length - 1];
    if (last && last.day === day) last.rows.push(r); else out.push({ day, rows: [r] });
  }
  return out;
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";

/** Minutes:seconds left in an act-as session; null when expired. */
export function timeLeft(expiresAt: string | null, now: Date = new Date()): { ms: number; label: string } | null {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (ms <= 0) return null;
  const m = Math.floor(ms / 60000), s = Math.floor((ms % 60000) / 1000);
  return { ms, label: `${m}:${String(s).padStart(2, "0")}` };
}
