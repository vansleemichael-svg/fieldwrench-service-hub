import { useSyncExternalStore } from "react";
import { useMe } from "@/lib/auth";

/** Office "View as technician" state, kept per browser tab. Only honored for staff (admin/office). */
export interface TechPreview { employeeId: string | null; allowEdit: boolean }
const KEY = "fw-tech-preview";
const listeners = new Set<() => void>();
let cache: string | null | undefined;

function read(): string | null {
  if (typeof window === "undefined") return null;
  if (cache === undefined) cache = sessionStorage.getItem(KEY);
  return cache;
}
export function setTechPreview(p: TechPreview | null) {
  cache = p ? JSON.stringify(p) : null;
  if (p) sessionStorage.setItem(KEY, cache!); else sessionStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}
export function useTechPreview(): TechPreview | null {
  const raw = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, read, () => null);
  return raw ? (JSON.parse(raw) as TechPreview) : null;
}

/** Client-side route loaders read the same tab-scoped preview as the UI. */
export function getTechPreview(): TechPreview | null {
  const raw = read();
  return raw ? (JSON.parse(raw) as TechPreview) : null;
}

/** Whose schedule the tech app shows, and whether changes are blocked. */
export function useTechIdentity() {
  const { data: me } = useMe();
  const preview = useTechPreview();
  const previewing = !!me?.isStaff && (!!preview || !me.isTech);
  if (previewing) return { previewing: true, employeeId: preview?.employeeId ?? null, readOnly: !preview?.allowEdit, preview };
  return { previewing: false, employeeId: me?.employeeId ?? null, readOnly: false, preview: null };
}
