export const EQUIPMENT_CATEGORIES = ["hvac", "exhaust", "refrigeration", "hot_side"] as const;
export type EquipmentCategory = (typeof EQUIPMENT_CATEGORIES)[number];
export type EquipmentFilter = EquipmentCategory | "all";
export const EQUIPMENT_CATEGORY_LABEL: Record<EquipmentCategory, string> = { hvac: "HVAC", exhaust: "Exhaust", refrigeration: "Refrigeration", hot_side: "Hot Side" };
export function isEquipmentCategory(value: unknown): value is EquipmentCategory {
  return EQUIPMENT_CATEGORIES.some((category) => category === value);
}
export function suggestEquipmentCategory(type: string, name = ""): { category: EquipmentCategory; review: boolean } {
  const infer = (text: string): EquipmentCategory | null => {
    if (/(hood|exhaust|make.?up air)/i.test(text)) return "exhaust";
    if (/(walk.?in|reach.?in|ice machine|refrigerat|freezer|cooler)/i.test(text)) return "refrigeration";
    if (/(fryer|oven|grill|toaster|griddle|warmer|cooking|heated equipment|hot side|steam table)/i.test(text)) return "hot_side";
    if (/(rtu|rooftop|split|furnace|heat pump|air handler|condenser|boiler|thermostat|hvac|air condition)/i.test(text)) return "hvac";
    return null;
  };
  const category = infer(type) ?? infer(name);
  return { category: category ?? "hvac", review: category === null };
}
export function filterEquipment<T extends { category: EquipmentCategory }>(items: readonly T[], category: EquipmentFilter): T[] {
  return items.filter((item) => category === "all" || item.category === category);
}
export function categorySearchFilter(term: string): string {
  const normalized = term.toLowerCase().replace(/[\s_-]/g, "");
  const matches = EQUIPMENT_CATEGORIES.filter((c) => c.replace(/_/g, "").includes(normalized));
  return matches.map((c) => `category.eq.${c}`).join(",");
}