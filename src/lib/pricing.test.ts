import { describe, expect, it } from "vitest";
import { amountDue, jobNo, priceAtLevel, rangeFor, resolveLevelId, stampPrefix } from "./pricing";

const SUB = "lvl-sub", STD = "lvl-std";
const prices = [
  { item_id: "LBRRSN", level_id: SUB, price: 80 },
  { item_id: "LBRSTD", level_id: STD, price: 115 },
  { item_id: "LBRSTD", level_id: SUB, price: 92 },
];

describe("price levels", () => {
  it("work order level overrides customer level", () => expect(resolveLevelId("wo", "cust", "def")).toBe("wo"));
  it("customer level used when work order has none", () => expect(resolveLevelId(null, "cust", "def")).toBe("cust"));
  it("default level used when neither is set", () => expect(resolveLevelId(null, null, "def")).toBe("def"));
  it("subscriber pays subscriber price", () => expect(priceAtLevel({ id: "LBRSTD", price: 115 }, SUB, prices)).toBe(92));
  it("falls back to base price when level has no price", () => expect(priceAtLevel({ id: "X", price: 42 }, SUB, prices)).toBe(42));
});

describe("payments", () => {
  it("amount due subtracts payments", () => expect(amountDue(196.71, [{ amount: 100 }])).toBe(96.71));
  it("amount due never negative", () => expect(amountDue(50, [{ amount: 80 }])).toBe(0));
});

describe("formats", () => {
  it("job number is customer-job", () => expect(jobNo(1394, 47475)).toBe("1394-47475"));
  it("stamp prefix", () => expect(stampPrefix(new Date(2026, 9, 27, 13, 5), "mr")).toBe("> 10/27/2026 TUE 1:05 PM> MR:"));
  it("next 7 days range", () => expect(rangeFor("next7", new Date(2026, 9, 27))).toEqual({ from: "2026-10-27", to: "2026-11-03" }));
});
