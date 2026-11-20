import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Webmaster only: create a company and invite its first Owner (they set their own password). */
export const platformCreateCompany = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      name: z.string().trim().min(1).max(120),
      ownerName: z.string().trim().min(1).max(100),
      ownerEmail: z.string().trim().email().max(255),
      redirectTo: z.string().url().max(500),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_platform_admin", { _user_id: context.userId });
    if (!isAdmin) throw new Error("Only the platform administrator can create companies");
    const { data: cid, error } = await context.supabase.rpc("platform_create_company", { _name: data.name });
    if (error || !cid) throw new Error(error?.message ?? "Could not create company");
    await inviteOwner(cid as string, data.ownerName, data.ownerEmail, data.redirectTo, context.userId);
    return { ok: true as const, companyId: cid as string };
  });

/** Webmaster only: invite another Owner into an existing company. */
export const platformInviteOwner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      companyId: z.string().uuid(),
      ownerName: z.string().trim().min(1).max(100),
      ownerEmail: z.string().trim().email().max(255),
      redirectTo: z.string().url().max(500),
    }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_platform_admin", { _user_id: context.userId });
    if (!isAdmin) throw new Error("Only the platform administrator can invite company Owners");
    await inviteOwner(data.companyId, data.ownerName, data.ownerEmail, data.redirectTo, context.userId);
    return { ok: true as const };
  });

async function inviteOwner(cid: string, name: string, email: string, redirectTo: string, actor: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: company } = await supabaseAdmin.from("companies").select("id").eq("id", cid).maybeSingle();
  if (!company) throw new Error("Company not found");
  const { data: created, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(email, { redirectTo, data: { full_name: name } });
  if (error || !created.user) throw new Error(error?.message?.includes("already") ? "An account with that email already exists" : error?.message ?? "Could not send the invite");
  const uid = created.user.id;
  await supabaseAdmin.auth.admin.updateUserById(uid, { app_metadata: { company_id: cid } });
  await supabaseAdmin.from("profiles").update({ company_id: cid, full_name: name }).eq("id", uid);
  const { error: rErr } = await supabaseAdmin.from("user_roles").insert({ user_id: uid, role: "owner", company_id: cid });
  if (rErr) throw new Error(rErr.message);
  await supabaseAdmin.from("platform_audit_log").insert({ actor, company_id: cid, action: "invite_owner", details: { email } });
}
