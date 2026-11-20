/** Price-level resolution — pure, tested in pricing.test.ts. */

export interface LevelPrice { item_id: string; level_id: string; price: number }

/** Work order level wins, then the customer's level, then the default level. */
export function resolveLevelId(woLevel: string | null | undefined, customerLevel: string | null | undefined, defaultLevel: string | null | undefined): string | null {
  return woLevel || customerLevel || defaultLevel || null;
}

/** Price for an item at a level; falls back to the item's base price when the level has no price. */
export function priceAtLevel(item: { id: string; price: number }, levelId: string | null, prices: LevelPrice[]): number {
  if (levelId) {
    const hit = prices.find((p) => p.item_id === item.id && p.level_id === levelId);
    if (hit) return Number(hit.price);
  }
  return Number(item.price);
}

/** Amount due = invoice/line total minus payments, never below zero. */
export function amountDue(total: number, payments: { amount: number }[]): number {
  const paid = payments.reduce((s, p) => s + Number(p.amount), 0);
  return Math.max(0, Math.round((total - paid) * 100) / 100);
}

/** Wintac-style job number: <customerNumber>-<jobNumber>. */
export function jobNo(customerNumber: number | null | undefined, jobNumber: number | null | undefined): string {
  return `${customerNumber ?? "—"}-${jobNumber ?? "—"}`;
}

/** Wintac-style note prefix: "> 10/27/2026 TUE 9:05 AM> MR:" */
export function stampPrefix(d: Date, initials: string): string {
  const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  let h = d.getHours();
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `> ${mm}/${dd}/${d.getFullYear()} ${days[d.getDay()]} ${h}:${mi} ${ap}> ${initials.toUpperCase()}:`;
}

/** Combined readable description from structured equipment fields. */
export function equipmentLine(e: { equipment_type: string; manufacturer?: string | null; model?: string | null; serial?: string | null }): string {
  return `UNIT SERVICED: ${e.equipment_type.toUpperCase()} / MANUFACTURER: ${(e.manufacturer ?? "—").toUpperCase()} / MODEL: ${e.model ?? "—"} / SERIAL: ${e.serial ?? "—"}`;
}

export type RangeKey = "today" | "tomorrow" | "next7" | "next30" | "last7" | "last30" | "last90" | "lastYear" | "all";
export const RANGE_LABEL: Record<RangeKey, string> = {
  today: "Show Today", tomorrow: "Tomorrow", next7: "Next 7 Days", next30: "Next 30 Days", last7: "Last 7 Days", last30: "Last 30 Days", last90: "Last 90 Days", lastYear: "Last Year", all: "All",
};
const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const plus = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
/** Inclusive [from, to] date keys for a schedule filter; null = unbounded. */
export function rangeFor(r: RangeKey, now: Date): { from: string | null; to: string | null } {
  switch (r) {
    case "today": return { from: key(now), to: key(now) };
    case "tomorrow": return { from: key(plus(now, 1)), to: key(plus(now, 1)) };
    case "next7": return { from: key(now), to: key(plus(now, 7)) };
    case "next30": return { from: key(now), to: key(plus(now, 30)) };
    case "last7": return { from: key(plus(now, -7)), to: key(now) };
    case "last30": return { from: key(plus(now, -30)), to: key(now) };
    case "last90": return { from: key(plus(now, -90)), to: key(now) };
    case "lastYear": return { from: key(plus(now, -365)), to: key(now) };
    default: return { from: null, to: null };
  }
}
