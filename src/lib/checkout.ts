// Rules for when a technician may check out of a job.
export const REQUIRED_FIELD_OPTIONS = [
  { key: "description", label: "Work description" },
  { key: "completion_notes", label: "Work performed notes" },
  { key: "status_code", label: "Job status" },
  { key: "equipment", label: "Equipment serviced" },
  { key: "line_items", label: "Time & material" },
  { key: "photo", label: "At least one photo" },
] as const;
export type RequiredKey = (typeof REQUIRED_FIELD_OPTIONS)[number]["key"];
export const DEFAULT_REQUIRED: RequiredKey[] = ["completion_notes"];

export interface CheckoutInput {
  description: string | null;
  completion_notes: string | null;
  status_code_id: string | null;
  equipmentCount: number;
  lineCount: number;
  checklist: { done: boolean }[];
  photoCount: number;
  signature_path: string | null;
}

/** Labels of required items still missing; empty array = ready to check out. */
export function missingForCheckout(wo: CheckoutInput, required: readonly string[] | null | undefined): string[] {
  return missingCheckoutFields(wo, required).map((o) => o.label);
}

export function missingCheckoutFields(wo: CheckoutInput, required: readonly string[] | null | undefined) {
  const req = required ?? DEFAULT_REQUIRED;
  const ok: Record<RequiredKey, boolean> = {
    description: !!wo.description?.trim(),
    completion_notes: !!wo.completion_notes?.trim(),
    status_code: !!wo.status_code_id,
    equipment: wo.equipmentCount > 0,
    line_items: wo.lineCount > 0,
    photo: wo.photoCount > 0,
  };
  return REQUIRED_FIELD_OPTIONS.filter((o) => req.includes(o.key) && !ok[o.key]);
}

export const minutesBetween = (a: string | null, b: string | null) =>
  a && b ? Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000)) : null;
