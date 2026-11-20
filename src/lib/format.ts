import { format } from "date-fns";
import type { Database } from "@/integrations/supabase/types";

export type WoStatus = Database["public"]["Enums"]["wo_status"];
export type WoPriority = Database["public"]["Enums"]["wo_priority"];
export type LineType = Database["public"]["Enums"]["line_type"];
export type PbCategory = Database["public"]["Enums"]["pb_category"];

export const STATUSES: WoStatus[] = [
  "unscheduled",
  "scheduled",
  "dispatched",
  "en_route",
  "in_progress",
  "on_hold",
  "completed",
  "invoiced",
  "cancelled",
];

export const STATUS_LABEL: Record<WoStatus, string> = {
  unscheduled: "Unscheduled",
  scheduled: "Scheduled",
  dispatched: "Dispatched",
  en_route: "En route",
  in_progress: "In progress",
  on_hold: "On hold",
  completed: "Completed",
  invoiced: "Invoiced",
  cancelled: "Cancelled",
};

/** Tailwind classes per status — literal strings so the compiler keeps them. */
export const STATUS_DOT: Record<WoStatus, string> = {
  unscheduled: "bg-st-unscheduled",
  scheduled: "bg-st-scheduled",
  dispatched: "bg-st-dispatched",
  en_route: "bg-st-en_route",
  in_progress: "bg-st-in_progress",
  on_hold: "bg-st-on_hold",
  completed: "bg-st-completed",
  invoiced: "bg-st-invoiced",
  cancelled: "bg-st-cancelled",
};
export const STATUS_BORDER: Record<WoStatus, string> = {
  unscheduled: "border-l-st-unscheduled",
  scheduled: "border-l-st-scheduled",
  dispatched: "border-l-st-dispatched",
  en_route: "border-l-st-en_route",
  in_progress: "border-l-st-in_progress",
  on_hold: "border-l-st-on_hold",
  completed: "border-l-st-completed",
  invoiced: "border-l-st-invoiced",
  cancelled: "border-l-st-cancelled",
};

export const PRIORITIES: WoPriority[] = ["low", "normal", "high", "emergency"];
export const CATEGORY_LABEL: Record<PbCategory, string> = {
  labor: "Labor",
  service_call: "Service Calls",
  material: "Materials / Parts",
  motor: "Motors",
  other: "Other",
};
export const LINE_TYPE_LABEL: Record<LineType, string> = {
  labor: "Labor",
  material: "Material",
  service_call: "Service call",
  other: "Other",
};
export function categoryToLineType(c: PbCategory): LineType {
  if (c === "labor") return "labor";
  if (c === "service_call") return "service_call";
  if (c === "material" || c === "motor") return "material";
  return "other";
}

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const fmtMoney = (n: number | null | undefined) => money.format(Number(n ?? 0));
export const fmtTime = (iso: string | null | undefined) => (iso ? format(new Date(iso), "h:mm a") : "—");
export const fmtDate = (iso: string | null | undefined) =>
  iso ? format(new Date(iso.length === 10 ? iso + "T12:00:00" : iso), "MMM d, yyyy") : "—";
export const fmtDateTime = (iso: string | null | undefined) => (iso ? format(new Date(iso), "MMM d, h:mm a") : "—");
export const toDateKey = (d: Date) => format(d, "yyyy-MM-dd");

export function fullAddress(l: { address: string; city?: string | null; state?: string | null; zip?: string | null }) {
  return [l.address, [l.city, l.state].filter(Boolean).join(", "), l.zip].filter(Boolean).join(" ");
}
export const mapsUrl = (addr: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr)}`;

export function lineTotals(
  lines: { qty: number; unit_price: number; taxable: boolean }[],
  taxRate: number,
) {
  const subtotal = lines.reduce((s, l) => s + Number(l.qty) * Number(l.unit_price), 0);
  const taxable = lines.filter((l) => l.taxable).reduce((s, l) => s + Number(l.qty) * Number(l.unit_price), 0);
  const tax = Math.round(taxable * taxRate * 100) / 100;
  return { subtotal: round2(subtotal), tax, total: round2(subtotal + tax) };
}
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Price for a price-book item at a given tier (1-4). Falls back to base price. */
export function tierPrice(item: { price: number; tier_prices: number[] | null }, tier: number) {
  const t = item.tier_prices?.[tier - 1];
  return t != null ? Number(t) : Number(item.price);
}
