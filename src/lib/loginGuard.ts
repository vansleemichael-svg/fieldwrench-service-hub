/** Pure helpers for company-scoped sign-in: company from web address, and failed-attempt lockout. */
export const ROOT_DOMAIN = "fieldwrenchpro.com";
const RESERVED = new Set(["www", "app", "admin", "api", "platform", "mail"]);

/** "acme.fieldwrenchpro.com" -> "acme"; anything else (preview, bare domain, www) -> null. */
export function slugFromHost(host: string | null | undefined): string | null {
  if (!host) return null;
  const h = host.toLowerCase().split(":")[0] ?? "";
  if (!h.endsWith(`.${ROOT_DOMAIN}`)) return null;
  const sub = h.slice(0, -(ROOT_DOMAIN.length + 1));
  if (!sub || sub.includes(".") || RESERVED.has(sub)) return null;
  return /^[a-z0-9][a-z0-9-]{1,30}$/.test(sub) ? sub : null;
}

/** Company used when the web address carries none (preview, bare domain): the Demo/TEST company. */
export const DEFAULT_COMPANY_SLUG = "demo";

/** Company subdomain when present, otherwise the default company. */
export function companySlugForHost(host: string | null | undefined): string {
  return slugFromHost(host) ?? DEFAULT_COMPANY_SLUG;
}

export const LOCK_MINUTES = 15;
export const LIMIT_PER_ID = 5;
export const LIMIT_PER_IP = 20;
/** Every failed sign-in takes at least this long, so unknown IDs and wrong passwords look alike. */
export const MIN_FAIL_MS = 700;
export const DUMMY_EMAIL = "no-such-user@login.invalid";

export type Attempt = { failures: number; locked_until: string | null };

export function isLocked(a: Attempt | null | undefined, now: Date): boolean {
  return !!a?.locked_until && new Date(a.locked_until).getTime() > now.getTime();
}

/** State after one more failure. Reaching the limit locks for LOCK_MINUTES and resets the count. */
export function afterFailure(a: Attempt | null | undefined, limit: number, now: Date): Attempt {
  const base = a && !isLocked(a, now) ? a.failures : 0;
  const failures = base + 1;
  if (failures >= limit) return { failures: 0, locked_until: new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString() };
  return { failures, locked_until: null };
}
