import { describe, expect, it } from "vitest";
import { canAssignGroup, resolvePermission } from "./permissions";

const presets = [
  { group_key: "office", permission: "view_profit", allowed: false },
  { group_key: "supervisor", permission: "view_profit", allowed: true },
  { group_key: "admin", permission: "manage_users", allowed: true },
];

describe("permissions", () => {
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
