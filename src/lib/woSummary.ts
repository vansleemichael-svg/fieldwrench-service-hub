import { EQUIPMENT_CATEGORY_LABEL, isEquipmentCategory } from "./equipmentCategories";
// Pure helpers for the work-order AI summary (shared by server fn and tests).
export type SummarySourceInput = {
  title?: string | null | undefined;
  description?: string | null | undefined;
  tech_instructions?: string | null | undefined;
  customer_notes?: string | null | undefined;
  job_group?: string | null | undefined;
  doc_type?: string | null | undefined;
  equipment?: { category?: string | null | undefined; equipment_type?: string | null | undefined; name?: string | null | undefined; manufacturer?: string | null | undefined; model?: string | null }[];
  line_items?: string[] | undefined;
};

const clean = (s?: string | null) => (s ?? "").replace(/\s+/g, " ").trim();

/** Builds the facts-only source text; returns null when there is too little to summarize. */
export function buildSummarySource(i: SummarySourceInput): string | null {
  const parts: string[] = [];
  const core = [clean(i.title), clean(i.description)].filter(Boolean).join(" — ");
  const lines = (i.line_items ?? []).map(clean).filter(Boolean);
  // Need a real problem/request statement (or line items) to restate.
  if (core.replace(/[^a-z0-9]/gi, "").length < 12 && lines.length === 0) return null;
  if (clean(i.job_group)) parts.push(`Job type: ${clean(i.job_group)}`);
  if (core) parts.push(`Request: ${core.slice(0, 3000)}`);
  if (clean(i.tech_instructions)) parts.push(`Instructions: ${clean(i.tech_instructions).slice(0, 1000)}`);
  if (clean(i.customer_notes)) parts.push(`Customer notes: ${clean(i.customer_notes).slice(0, 800)}`);
  const eq = (i.equipment ?? []).map((e) => [isEquipmentCategory(e.category) ? EQUIPMENT_CATEGORY_LABEL[e.category] : null, e.name, e.equipment_type, e.manufacturer, e.model].map(clean).filter(Boolean).join(" ")).filter(Boolean);
  if (eq.length) parts.push(`Equipment: ${eq.join("; ")}`);
  if (lines.length) parts.push(`Line items: ${lines.slice(0, 20).join("; ")}`);
  return parts.join("\n");
}

/** Normalizes model output; returns null for empty/NONE or anything that looks like advice or a price. */
export function sanitizeSummary(raw: string | null | undefined): string | null {
  let s = clean(raw).replace(/^["'“]|["'”]$/g, "");
  if (!s || /^none\.?$/i.test(s)) return null;
  if (/\$\s?\d/.test(s)) return null;
  if (/\b(likely|probably|recommend|suggest|should|bring|may be caused|possible cause|diagnos)/i.test(s)) return null;
  if (s.length > 220) s = s.slice(0, 217).replace(/\s+\S*$/, "") + "…";
  return s;
}

export async function hashSource(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const SUMMARY_INSTRUCTIONS =
  "You restate HVAC, exhaust, refrigeration and cooking-equipment work orders for a technician's schedule tile. Write ONE plain sentence (max 25 words) " +
  "restating what the job is, using only the facts given. Do NOT add suggestions, likely causes, diagnoses, fixes, parts to bring, or advice. " +
  "Do NOT invent facts. Do NOT include people's names, phone numbers, or prices. If the facts don't describe a job, reply exactly NONE.";
