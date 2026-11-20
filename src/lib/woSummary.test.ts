import { describe, expect, it } from "vitest";
import { buildSummarySource, sanitizeSummary } from "./woSummary";

describe("work order summary rules", () => {
  it("stores nothing when there is too little information", () => {
    expect(buildSummarySource({ description: "fix" })).toBeNull();
    expect(buildSummarySource({ description: "  " , job_group: "PM" })).toBeNull();
  });
  it("builds a source from the request and equipment", () => {
    const s = buildSummarySource({ description: "Walk-in cooler not holding temp", equipment: [{ equipment_type: "Walk-in Cooler", manufacturer: "Kolpak" }] });
    expect(s).toContain("Walk-in cooler not holding temp");
    expect(s).toContain("Kolpak");
  });
  it("rejects advice, prices and NONE", () => {
    expect(sanitizeSummary("NONE")).toBeNull();
    expect(sanitizeSummary("Cooler warm; likely a bad compressor.")).toBeNull();
    expect(sanitizeSummary("Replace fan motor for $250.")).toBeNull();
    expect(sanitizeSummary("Walk-in cooler is not holding temperature.")).toBe("Walk-in cooler is not holding temperature.");
  });
});
