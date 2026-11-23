import { describe, expect, it } from "vitest";
import { itemTotal, reorderList, stockState, toCsv } from "./inventoryRules";

describe("inventory rules", () => {
  it("negative stock is flagged before low", () => expect(stockState(-1, 5)).toBe("negative"));
  it("at the reorder point counts as low", () => expect(stockState(2, 2)).toBe("low"));
  it("above the reorder point is ok", () => expect(stockState(3, 2)).toBe("ok"));
  it("no reorder point is never low", () => expect(stockState(0, null)).toBe("ok"));
  it("reorder list suggests enough to clear the minimum", () => {
    const r = reorderList([
      { item_id: "a", location_id: "w", qty: 1, min_qty: 4 },
      { item_id: "b", location_id: "w", qty: 9, min_qty: 4 },
      { item_id: "c", location_id: "w", qty: -2, min_qty: 0 },
      { item_id: "d", location_id: "w", qty: 0, min_qty: null },
    ]);
    expect(r.map((x) => [x.item_id, x.suggested])).toEqual([["a", 4], ["c", 3]]);
  });
  it("item total sums every location", () => expect(itemTotal([{ item_id: "a", location_id: "1", qty: 3, min_qty: null }, { item_id: "a", location_id: "2", qty: -1, min_qty: null }, { item_id: "b", location_id: "1", qty: 9, min_qty: null }], "a")).toBe(2));
  it("csv escapes commas and quotes", () => expect(toCsv(["a", "b"], [["x,y", 'say "hi"']])).toBe('a,b\n"x,y","say ""hi"""'));
});
