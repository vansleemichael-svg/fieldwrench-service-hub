import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/** Shares the sign-in with docs.fieldwrenchpro.com via the fw_docs cookie. Never log the value. */
const BASE = "Domain=.fieldwrenchpro.com; Path=/; Secure; SameSite=Lax";

export function isFieldWrenchHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "fieldwrenchpro.com" || h.endsWith(".fieldwrenchpro.com");
}

export function docsCookieString(token: string | null, expiresAt: number | null, nowSec: number): string {
  const maxAge = token && expiresAt ? Math.floor(expiresAt - nowSec) : 0;
  if (!token || maxAge <= 0) return `fw_docs=; ${BASE}; Max-Age=0`;
  return `fw_docs=${encodeURIComponent(token)}; ${BASE}; Max-Age=${maxAge}`;
}

/** Cookie is allowed only for aal2 sessions or users without a verified factor. */
export function docsAllowed(currentLevel: string | null | undefined, nextLevel: string | null | undefined): boolean {
  return currentLevel === "aal2" || nextLevel !== "aal2";
}

export async function syncDocsCookie(session: Session | null): Promise<void> {
  if (typeof window === "undefined" || !isFieldWrenchHost(window.location.hostname)) return;
  const now = Math.floor(Date.now() / 1000);
  if (!session) { document.cookie = docsCookieString(null, null, now); return; }
  const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const ok = !error && !!data && docsAllowed(data.currentLevel, data.nextLevel);
  document.cookie = ok ? docsCookieString(session.access_token, session.expires_at ?? null, now) : docsCookieString(null, null, now);
}

/** After sign-in: set the cookie, then leave for the docs page. Returns false if not applicable. */
export async function goToDocs(url: string | null): Promise<boolean> {
  if (!url) return false;
  const { data } = await supabase.auth.getSession();
  await syncDocsCookie(data.session);
  window.location.replace(url);
  return true;
}
