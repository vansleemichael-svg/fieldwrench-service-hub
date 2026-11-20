import { describe, expect, it } from "vitest";
import { filterEquipment, suggestEquipmentCategory, categorySearchFilter } from "./equipmentCategories";

describe("equipment category rules", () => {
  it.each(["Walk-in Cooler", "Walk-in Freezer", "Reach-in", "Ice Machine"])("classifies %s as refrigeration", (type) => expect(suggestEquipmentCategory(type)).toEqual({ category: "refrigeration", review: false }));
  it.each(["RTU", "Split System", "Furnace", "Mini Split"])("classifies %s as HVAC", (type) => expect(suggestEquipmentCategory(type)).toEqual({ category: "hvac", review: false }));
  it.each(["Hood", "Exhaust Fan", "Make-up Air"])("classifies %s as exhaust", (type) => expect(suggestEquipmentCategory(type)).toEqual({ category: "exhaust", review: false }));
  it.each(["Fryer", "Oven", "Grill", "Toaster", "Griddle", "Warmer"])("classifies %s as Hot Side", (type) => expect(suggestEquipmentCategory(type)).toEqual({ category: "hot_side", review: false }));
  it("flags unclear equipment as HVAC for office review", () => expect(suggestEquipmentCategory("Other", "Unknown unit")).toEqual({ category: "hvac", review: true }));
  it("uses a recognizable name if the type is unclear", () => expect(suggestEquipmentCategory("Other", "TEST fryer").category).toBe("hot_side"));
  it("filters units without changing the underlying list", () => { const items = [{ category: "hvac" as const }, { category: "hot_side" as const }]; expect(filterEquipment(items, "hot_side")).toEqual([items[1]]); expect(filterEquipment(items, "all")).toHaveLength(2); });
  it("searches the Hot Side category using its display name", () => expect(categorySearchFilter("Hot Side")).toBe("category.eq.hot_side"));
});