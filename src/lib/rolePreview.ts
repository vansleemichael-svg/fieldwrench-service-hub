import { useSyncExternalStore } from "react";
import type { Permission } from "./permissions";

/**
 * Dev-only role preview. Lets a developer see the Workforce screens the way
 * another role would. It can only ever HIDE things: a previewed permission is
 * allowed only when the real signed-in user already has it. The database RLS
 * and RPCs are untouched, so nothing here can grant real access.
 */

export type PreviewRole = "admin_hr" | "dispatcher" | "technician";

export const PREVIEW_ROLES: Record<PreviewRole, { label: string; permissions: Permission[] }> = {
  admin_hr: {
    label: "Admin / HR",
    permissions: ["view_workers", "manage_workers", "view_compensation", "manage_compensation"],
  },
  dispatcher: {
    label: "Dispatcher / Manager",
    permissions: ["view_workers", "manage_workers"],
  },
  technician: {
    label: "Technician",
    permissions: ["view_workers"],
  },
};

const KEY = "fw-role-preview";
let current: PreviewRole | null = read();
const listeners = new Set<() => void>();

function read(): PreviewRole | null {
  try {
    const v = localStorage.getItem(KEY);
    return v && v in PREVIEW_ROLES ? (v as PreviewRole) : null;
  } catch {
    return null;
  }
}

export function getRolePreview(): PreviewRole | null {
  return current;
}

export function setRolePreview(role: PreviewRole | null) {
  current = role;
  try {
    if (role) localStorage.setItem(KEY, role);
    else localStorage.removeItem(KEY);
  } catch { /* storage unavailable; preview just won't persist */ }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** The active preview role, or null. Always null outside dev builds. */
export function useRolePreview(): PreviewRole | null {
  const role = useSyncExternalStore(subscribe, getRolePreview, () => null);
  return import.meta.env.DEV ? role : null;
}

/**
 * Preview-wrapped permission check. With no preview it is exactly `can`.
 * With a preview, a permission passes only when the preset lists it AND the
 * real user has it — preview can hide, never grant.
 */
export function previewCan(can: (p: Permission) => boolean, role: PreviewRole | null, p: Permission): boolean {
  if (!role) return can(p);
  return PREVIEW_ROLES[role].permissions.includes(p) && can(p);
}
