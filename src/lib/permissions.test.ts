import { describe, expect, it } from "vitest";
import { canAssignGroup, PERMISSIONS, resolvePermission } from "./permissions";

const presets = [
  { group_key: "office", permission: "view_profit", allowed: false },
  { group_key: "supervisor", permission: "view_profit", allowed: true },
  { group_key: "admin", permission: "manage_users", allowed: true },
];

describe("permissions", () => {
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
});
