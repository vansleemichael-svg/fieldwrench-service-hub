/** Pure stock helpers shared by the office Inventory page and the technician "My truck" list. */
export type StockRow = { item_id: string; location_id: string; qty: number; min_qty: number | null };

export type StockState = "negative" | "low" | "ok";
/** Negative stock beats low; "low" means at or below the reorder point. */
export function stockState(qty: number, min: number | null | undefined): StockState {
  if (qty < 0) return "negative";
  if (min != null && qty <= min) return "low";
  return "ok";
}

export type ReorderLine = { item_id: string; location_id: string; qty: number; min_qty: number; suggested: number };
/** Rows at or below their reorder point; suggest enough to get back above the minimum (at least 1). */
export function reorderList(rows: StockRow[]): ReorderLine[] {
  return rows
    .filter((r) => r.min_qty != null && r.qty <= r.min_qty)
    .map((r) => ({ item_id: r.item_id, location_id: r.location_id, qty: r.qty, min_qty: r.min_qty as number, suggested: Math.max(1, (r.min_qty as number) - r.qty + 1) }));
}

/** Item total across locations (matches price_book_items.on_hand kept by the database). */
export const itemTotal = (rows: StockRow[], itemId: string) => rows.reduce((s, r) => (r.item_id === itemId ? s + r.qty : s), 0);

const cell = (v: string | number) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
export function toCsv(header: string[], rows: (string | number)[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(",")).join("\n");
}

export const MOVEMENT_LABEL: Record<string, string> = {
  opening: "Opening balance", adjustment: "Adjustment", transfer_in: "Transfer in", transfer_out: "Transfer out",
  job_use: "Used on job", job_return: "Returned from job", count: "Count",
};
