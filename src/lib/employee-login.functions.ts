import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { afterFailure, isLocked, LIMIT_PER_ID, LIMIT_PER_IP, slugFromHost, type Attempt } from "./loginGuard";

/**
 * Sign in with Employee ID / username + password, matched only inside one company.
 * The company comes from the web address (acme.fieldwrenchpro.com); only when the
 * address carries no company is the typed company name used. Locks after repeated failures.
 */
export const employeeSignIn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    code: z.string().trim().min(1).max(40),
    password: z.string().min(1).max(200),
    company: z.string().trim().max(40).optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const fail = { ok: false as const, error: "Company, ID or password is incorrect" };
    const locked = { ok: false as const, error: "Too many tries. Try again in 15 minutes." };
    const host = getRequestHeader("x-forwarded-host") ?? getRequestHeader("host");
    const slug = slugFromHost(host) ?? (data.company ? data.company.toLowerCase() : null);
    const ip = getRequestHeader("cf-connecting-ip") ?? getRequestHeader("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    const now = new Date();

    const { data: co } = slug ? await supabaseAdmin.rpc("company_by_slug", { _slug: slug }) : { data: null };
    const company = (co as { id: string }[] | null)?.[0] ?? null;
    const ipKey = `ip:${ip}`;
    const idKey = company ? `id:${company.id}:${data.code.toLowerCase()}` : null;
    const keys = idKey ? [ipKey, idKey] : [ipKey];
    const { data: rows } = await supabaseAdmin.from("login_attempts").select("key,failures,locked_until").in("key", keys);
    const byKey = new Map((rows ?? []).map((r) => [r.key, r as Attempt]));
    if (keys.some((k) => isLocked(byKey.get(k), now))) return locked;

    const recordFailure = async () => {
      const ups = keys.map((k) => ({ key: k, ...afterFailure(byKey.get(k), k === ipKey ? LIMIT_PER_IP : LIMIT_PER_ID, now), updated_at: now.toISOString() }));
      await supabaseAdmin.from("login_attempts").upsert(ups);
      return ups.some((u) => u.locked_until) ? locked : fail;
    };

    if (!company) return recordFailure();
    const { data: email } = await supabaseAdmin.rpc("employee_login_email", { _company: company.id, _code: data.code });
    if (!email) return recordFailure();
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
    const client = createClient(process.env["SUPABASE_URL"]!, key, {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });
    const { data: s, error } = await client.auth.signInWithPassword({ email: email as string, password: data.password });
    if (error || !s.session) return recordFailure();
    if (idKey) await supabaseAdmin.from("login_attempts").delete().eq("key", idKey);
    return { ok: true as const, access_token: s.session.access_token, refresh_token: s.session.refresh_token };
  });

/** Company shown on the sign-in page, resolved from the web address only. */
export const loginCompany = createServerFn({ method: "GET" }).handler(async () => {
  const slug = slugFromHost(getRequestHeader("x-forwarded-host") ?? getRequestHeader("host"));
  if (!slug) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.rpc("company_by_slug", { _slug: slug });
  const c = (data as { id: string; name: string }[] | null)?.[0];
  return c ? { name: c.name } : null;
});
