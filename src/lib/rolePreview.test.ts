import { describe, expect, it } from "vitest";
import { PREVIEW_ROLES, previewCan, setRolePreview, getRolePreview } from "./rolePreview";
import type { Permission } from "./permissions";

const all = () => true;
const none = () => false;

describe("role preview", () => {
  it("no preview is exactly the real check", () => {
    expect(previewCan(all, null, "view_compensation")).toBe(true);
    expect(previewCan(none, null, "view_workers")).toBe(false);
  });

  it("dispatcher sees workers but never pay", () => {
    expect(previewCan(all, "dispatcher", "view_workers")).toBe(true);
    expect(previewCan(all, "dispatcher", "manage_workers")).toBe(true);
    expect(previewCan(all, "dispatcher", "view_compensation")).toBe(false);
    expect(previewCan(all, "dispatcher", "manage_compensation")).toBe(false);
  });

  it("technician sees the directory only", () => {
    expect(previewCan(all, "technician", "view_workers")).toBe(true);
    expect(previewCan(all, "technician", "manage_workers")).toBe(false);
    expect(previewCan(all, "technician", "view_compensation")).toBe(false);
  });

  it("admin/HR keeps every workforce permission", () => {
    for (const p of ["view_workers", "manage_workers", "view_compensation", "manage_compensation"] as Permission[]) {
      expect(previewCan(all, "admin_hr", p)).toBe(true);
    }
  });

  it("preview can hide but never grant", () => {
    // Real user lacks view_compensation: even the admin_hr preset can't add it.
    expect(previewCan(none, "admin_hr", "view_compensation")).toBe(false);
    expect(previewCan(none, "dispatcher", "view_workers")).toBe(false);
  });

  it("every preset only lists real workforce permissions", () => {
    const valid: Permission[] = ["view_workers", "manage_workers", "view_compensation", "manage_compensation"];
    for (const role of Object.values(PREVIEW_ROLES)) {
      for (const p of role.permissions) expect(valid).toContain(p);
    }
  });

  it("set/get round-trips and clears", () => {
    setRolePreview("dispatcher");
    expect(getRolePreview()).toBe("dispatcher");
    setRolePreview(null);
    expect(getRolePreview()).toBeNull();
  });
});
