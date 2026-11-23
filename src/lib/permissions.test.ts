import { describe, expect, it } from "vitest";
import { canAssignGroup, groupFromRoles, OWNER_ONLY, PERMISSIONS, resolvePermission } from "./permissions";
import { loginDestination } from "./loginDestination";

const presets = [
  { group_key: "office", permission: "view_profit", allowed: false },
  { group_key: "supervisor", permission: "view_profit", allowed: true },
  { group_key: "admin", permission: "manage_users", allowed: true },
];

describe("permissions", () => {
  it("billing is Owner-only", () => expect(OWNER_ONLY).toEqual(["view_billing"]));
  it("includes the Shop Stop permission key", () => expect(PERMISSIONS.some(([key]) => key === "manage_shop_stops")).toBe(true));
  it.each(["owner", "admin", "supervisor", "office", "technician"] as const)("shop-stop default for %s", (group) => {
    const shop = ["admin", "supervisor", "office", "technician"].map((group_key) => ({ group_key, permission: "manage_shop_stops", allowed: group_key !== "technician" }));
    expect(resolvePermission(group, "manage_shop_stops", shop, [])).toBe(group !== "technician");
  });
  it("shop-stop override denies office management", () => expect(resolvePermission("office", "manage_shop_stops", [{ group_key: "office", permission: "manage_shop_stops", allowed: true }], [{ permission: "manage_shop_stops", allowed: false }])).toBe(false));
  it("owner has every permission", () => expect(resolvePermission("owner", "delete_records", [], [])).toBe(true));
  it("regular office cannot see profit", () => expect(resolvePermission("office", "view_profit", presets, [])).toBe(false));
  it("supervisor sees profit", () => expect(resolvePermission("supervisor", "view_profit", presets, [])).toBe(true));
  it("per-user override wins over preset", () => expect(resolvePermission("office", "view_profit", presets, [{ permission: "view_profit", allowed: true }])).toBe(true));
  it("technician gets nothing unlisted", () => expect(resolvePermission("technician", "view_analytics", presets, [])).toBe(false));
  it("only owners assign Owner or Admin", () => {
    expect(canAssignGroup("admin", "admin")).toBe(false);
    expect(canAssignGroup("admin", "office", "admin")).toBe(false);
    expect(canAssignGroup("admin", "supervisor", "office")).toBe(true);
    expect(canAssignGroup("owner", "owner")).toBe(true);
    expect(canAssignGroup("office", "technician")).toBe(false);
  });

  it("includes a separate manage_inventory key", () => expect(PERMISSIONS.some(([key]) => key === "manage_inventory")).toBe(true));
  const inv = ["admin", "supervisor", "parts", "office", "technician"].map((group_key) => ({ group_key, permission: "manage_inventory", allowed: group_key === "admin" || group_key === "parts" }));
  it.each([["owner", true], ["admin", true], ["parts", true], ["supervisor", false], ["office", false], ["technician", false]] as const)("manage_inventory default for %s", (group, want) => expect(resolvePermission(group, "manage_inventory", inv, [])).toBe(want));
  it("parts preset cannot change prices, see profit or wages", () => {
    const parts = ["edit_price_book", "view_profit", "view_wages"].map((permission) => ({ group_key: "parts", permission, allowed: false }));
    for (const p of ["edit_price_book", "view_profit", "view_wages"]) expect(resolvePermission("parts", p, parts, [])).toBe(false);
  });
  it("office role with parts preset resolves to Parts and opens the office app", () => {
    expect(groupFromRoles([{ role: "office", preset: "parts" }])).toBe("parts");
    expect(groupFromRoles([{ role: "office", preset: "supervisor" }])).toBe("supervisor");
    expect(loginDestination("parts")).toBe("/dispatch");
  });
  it("includes the four Workforce keys", () => {
    for (const k of ["view_workers", "manage_workers", "view_compensation", "manage_compensation"]) expect(PERMISSIONS.some(([key]) => key === k)).toBe(true);
  });
  it.each([["owner", true], ["admin", true], ["supervisor", false], ["office", false], ["technician", false]] as const)("view_compensation default for %s", (group, want) =>
    expect(resolvePermission(group, "view_compensation", ["admin", "supervisor", "office", "technician"].map((group_key) => ({ group_key, permission: "view_compensation", allowed: group_key === "admin" })), [])).toBe(want));
});
