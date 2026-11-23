import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isLocked, LIMIT_PER_ID, LOCK_MINUTES, MIN_FAIL_MS, type Attempt } from "./loginGuard";

/**
 * Re-checks the signed-in user's current password without touching their session.
 * Only ever checks the caller's own account; wrong tries share the sign-in lockout.
 */
export const verifyOwnPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ current: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const started = Date.now();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: u, error: ue } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    const email = u?.user?.email;
    if (ue || !email) return { ok: false as const, error: "Couldn't check your password. Try again." };
    const lockKey = `pw:${context.userId}`;
    const { data: row } = await supabaseAdmin.from("login_attempts").select("failures,locked_until").eq("key", lockKey).maybeSingle();
    if (isLocked(row as Attempt | null, new Date())) return { ok: false as const, error: `Too many tries. Wait ${LOCK_MINUTES} minutes and try again.` };
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const client = createClient(process.env["SUPABASE_URL"]!, key, {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      global: { fetch: (input, init) => { const h = new Headers(init?.headers); if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization"); h.set("apikey", key); return fetch(input, { ...init, headers: h }); } },
    });
    const { data: s, error } = await client.auth.signInWithPassword({ email, password: data.current });
    if (error || !s.session) {
      await supabaseAdmin.rpc("login_attempt_fail", { _key: lockKey, _limit: LIMIT_PER_ID, _lock_minutes: LOCK_MINUTES });
      const wait = MIN_FAIL_MS - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      return { ok: false as const, error: "Current password is incorrect" };
    }
    // End only the throwaway check session; the user's real session is untouched.
    await client.auth.signOut({ scope: "local" });
    await supabaseAdmin.from("login_attempts").delete().eq("key", lockKey);
    return { ok: true as const };
  });
