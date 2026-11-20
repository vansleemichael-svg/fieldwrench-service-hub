import { supabase } from "@/integrations/supabase/client";

/** True when the user has a verified authenticator app but this session hasn't passed the code step yet (the DB enforces the same via mfa_ok()). */
export async function needsMfa(): Promise<boolean> {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return !!data && data.nextLevel === "aal2" && data.currentLevel !== "aal2";
}

/** Only allow same-app paths as post-verification destinations. */
export function safeNext(next: unknown): string {
  return typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
