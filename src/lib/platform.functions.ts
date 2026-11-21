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
    requireAal2(context.claims);
    const { data: cid, error } = await context.supabase.rpc("platform_create_company", { _name: data.name });
    if (error || !cid) throw new Error(error?.message ?? "Could not create company");
    try {
      await inviteOwner(cid as string, data.ownerName, data.ownerEmail, data.redirectTo, context.userId);
    } catch (e) {
      // Roll back the just-created, still-empty company so a failed invite leaves nothing behind.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.rpc("platform_discard_company", { _id: cid as string });
      throw new Error(`${(e as Error).message}. The company was not created.`);
    }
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
    requireAal2(context.claims);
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
  if (rErr) {
    await supabaseAdmin.auth.admin.deleteUser(uid);
    throw new Error(rErr.message);
  }
  await supabaseAdmin.from("platform_audit_log").insert({ actor, company_id: cid, action: "invite_owner", details: { email } });
}

const InviteInput = z.object({ companyId: z.string().uuid(), userId: z.string().uuid(), redirectTo: z.string().url().max(500) });

/** Pending invite = member of this company who was invited and has never signed in. */
async function pendingInvite(companyId: string, userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: u } = await supabaseAdmin.auth.admin.getUserById(userId);
  const user = u?.user;
  if (!user || !user.invited_at || user.last_sign_in_at) throw new Error("That invite was already accepted");
  const { data: inCompany } = await supabaseAdmin.from("profiles").select("id").eq("id", userId).eq("company_id", companyId).maybeSingle();
  const { data: roleRow } = await supabaseAdmin.from("user_roles").select("user_id").eq("user_id", userId).eq("company_id", companyId).maybeSingle();
  if (!inCompany && !roleRow) throw new Error("That person isn't in this company");
  return { supabaseAdmin, user };
}

/** Webmaster only: email the invite link again. */
export const platformResendInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InviteInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_platform_admin", { _user_id: context.userId });
    if (!isAdmin) throw new Error("Only the platform administrator can do this");
    requireAal2(context.claims);
    const { supabaseAdmin, user } = await pendingInvite(data.companyId, data.userId);
    const { error } = await supabaseAdmin.auth.admin.inviteUserByEmail(user.email!, { redirectTo: data.redirectTo });
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("platform_audit_log").insert({ actor: context.userId, company_id: data.companyId, action: "resend_invite", details: { email: user.email } });
    return { ok: true as const };
  });

/** Webmaster only: cancel an invite that was never accepted (removes the unused account). */
export const platformRevokeInvite = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InviteInput.omit({ redirectTo: true }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_platform_admin", { _user_id: context.userId });
    if (!isAdmin) throw new Error("Only the platform administrator can do this");
    requireAal2(context.claims);
    const { supabaseAdmin, user } = await pendingInvite(data.companyId, data.userId);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(user.id);
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("platform_audit_log").insert({ actor: context.userId, company_id: data.companyId, action: "revoke_invite", details: { email: user.email } });
    return { ok: true as const };
  });

/** Console actions need a session verified with two-step verification. */
function requireAal2(claims: unknown) {
  if ((claims as { aal?: string } | null)?.aal !== "aal2") throw new Error("Two-step verification is required for the console");
}
