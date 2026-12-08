import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { isLocked, LIMIT_PER_ID, LIMIT_PER_IP, LOCK_MINUTES, MIN_FAIL_MS, slugFromHost, companySlugForHost, DUMMY_EMAIL, type Attempt } from "./loginGuard";

/**
 * Sign in with Employee ID / username + password, matched only inside one company.
 * The company comes from the web address (acme.fieldwrenchpro.com); only when the
 * address carries no company is a typed company name used, else the default (Demo) company. Locks after repeated failures.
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
    const slug = slugFromHost(host) ?? (data.company ? data.company.toLowerCase() : companySlugForHost(null));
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

    const started = Date.now();
    const recordFailure = async () => {
      const res = await Promise.all(keys.map((k) => supabaseAdmin.rpc("login_attempt_fail", { _key: k, _limit: k === ipKey ? LIMIT_PER_IP : LIMIT_PER_ID, _lock_minutes: LOCK_MINUTES })));
      const wait = MIN_FAIL_MS - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      return res.some((r) => r.data === true) ? locked : fail;
    };

    const { data: email } = company ? await supabaseAdmin.rpc("employee_login_email", { _company: company.id, _code: data.code }) : { data: null };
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
    // Unknown IDs still run a real password check against a dummy address so both failures cost the same.
    const { data: s, error } = await client.auth.signInWithPassword({ email: (email as string | null) ?? DUMMY_EMAIL, password: data.password });
    if (!email) return recordFailure();
    if (error || !s.session) return recordFailure();
    if (idKey) await supabaseAdmin.from("login_attempts").delete().eq("key", idKey);
    return { ok: true as const, access_token: s.session.access_token, refresh_token: s.session.refresh_token };
  });

/** Company shown on the sign-in page: from the web address, or the default company when it carries none. */
export const loginCompany = createServerFn({ method: "GET" }).handler(async () => {
  const slug = companySlugForHost(getRequestHeader("x-forwarded-host") ?? getRequestHeader("host"));
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.rpc("company_by_slug", { _slug: slug });
  const c = (data as { id: string; name: string }[] | null)?.[0];
  return c ? { name: c.name } : null;
});
