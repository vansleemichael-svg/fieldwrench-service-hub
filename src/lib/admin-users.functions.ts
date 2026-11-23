import { provisionOrRollback } from "./accountRollback";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { canAssignGroup, type Group } from "@/lib/permissions";

const GROUP = z.enum(["owner", "admin", "supervisor", "parts", "office", "technician"]);
type Ctx = { supabase: { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown }> }; userId: string };

/** Caller must hold manage_users; Owner/Admin targets (new or current) are Owner-only. */
async function authorize(context: Ctx, target: Group, targetUserId?: string) {
  const { data: ok } = await context.supabase.rpc("has_permission", { _user_id: context.userId, _permission: "manage_users" });
  if (!ok) throw new Error("You don't have permission to manage users");
  const { data: actor } = await context.supabase.rpc("user_group", { _user_id: context.userId });
  let current: Group | null = null;
  if (targetUserId) {
    // Company-scoped RLS on profiles hides accounts from other workspaces.
    const { data: visible } = await (context.supabase as unknown as { from: (t: string) => { select: (c: string) => { eq: (k: string, v: string) => { maybeSingle: () => PromiseLike<{ data: unknown }> } } } })
      .from("profiles").select("id").eq("id", targetUserId).maybeSingle();
    if (!visible) throw new Error("That account isn't in this workspace");
  }
  if (targetUserId) current = ((await context.supabase.rpc("user_group", { _user_id: targetUserId })).data as Group | null) ?? null;
  if (!canAssignGroup(actor as Group, target, current)) throw new Error("Only an Owner can create or change Owner and Admin accounts");
}

/** The workspace the caller is working in (their own company, or the one the webmaster entered). */
async function callerCompany(context: Ctx): Promise<string> {
  const { data } = await context.supabase.rpc("current_company_id", {});
  if (!data) throw new Error("No active workspace");
  return data as string;
}

async function writeRole(uid: string, group: Group, actor: string, cid: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const role = group === "supervisor" || group === "parts" ? "office" : group;
  const preset = group === "supervisor" || group === "parts" ? group : null;
  // Insert the new role first so the "at least one Owner" rule never sees an empty moment.
  const { error } = await supabaseAdmin.from("user_roles").upsert({ user_id: uid, role, preset, company_id: cid }, { onConflict: "user_id,role" });
  if (error) throw new Error(error.message);
  const { error: dErr } = await supabaseAdmin.from("user_roles").delete().eq("user_id", uid).neq("role", role);
  if (dErr) throw new Error(dErr.message.includes("Owner") ? "There must always be at least one Owner" : dErr.message);
  await supabaseAdmin.from("profiles").update({ company_id: cid }).eq("id", uid);
  await supabaseAdmin.from("audit_log").insert({ actor, company_id: cid, action: "set_group", entity: "user", entity_id: uid, details: { group } });
}

/** Optional technician-profile details. When present (or the group is Field Technician), a technician profile is auto-created and linked to the account. */
const TECH = z.object({
  name: z.string().trim().max(100).optional(),
  initials: z.string().trim().max(8).optional(),
  phone: z.string().trim().max(40).optional(),
  color: z.string().trim().max(20).optional(),
}).optional();

type AdminClient = Awaited<ReturnType<typeof getAdmin>>;
async function getAdmin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Auto-create and link a technician profile for an account. No-op when the account already has one. */
async function ensureTechnician(admin: AdminClient, cid: string, uid: string, group: Group, tech: z.infer<typeof TECH>, fallbackName: string, email: string | null, employeeCode?: string) {
  if (group !== "technician" && !tech) return;
  const { data: existing } = await admin.from("employees").select("id").eq("user_id", uid).maybeSingle();
  if (existing) return;
  const { error } = await admin.from("employees").insert({
    company_id: cid,
    user_id: uid,
    full_name: tech?.name || fallbackName,
    initials: tech?.initials || null,
    phone: tech?.phone || null,
    email,
    employee_code: employeeCode || null,
    color: tech?.color || "#2563EB",
  });
  if (error) throw new Error(error.message);
}

/** Every new account gets a linked HR worker row (workers is the HR source of truth); the creating admin is recorded in the HR log. No-op if one exists. */
async function ensureWorker(admin: AdminClient, cid: string, uid: string, group: Group, fullName: string, email: string | null, actor: string) {
  const { error } = await admin.rpc("service_ensure_worker", {
    _company: cid, _user: uid, _name: fullName, _email: email ?? "", _type: group === "technician" ? "w2_technician" : "dispatch_office", _actor: actor,
  });
  if (error) throw new Error(error.message);
}

/** Undo a half-created account: remove its dispatch employee and worker rows (if any) and the login itself. */
async function rollbackAccount(admin: AdminClient, cid: string, uid: string) {
  await admin.from("employees").delete().eq("company_id", cid).eq("user_id", uid);
  await admin.from("user_roles").delete().eq("user_id", uid);
  await admin.auth.admin.deleteUser(uid);
}

const input = z.object({
  email: z.string().trim().email().max(255),
  redirectTo: z.string().url().max(500),
  fullName: z.string().trim().min(1).max(100),
  group: GROUP,
  employeeCode: z.string().trim().max(40).optional(),
  tech: TECH,
});

/** Admin-only: send an activation (invite) email and put the new account in exactly one group. */
export const adminCreateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ data, context }) => {
    await authorize(context as unknown as Ctx, data.group);
    const cid = await callerCompany(context as unknown as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(data.email, {
      redirectTo: data.redirectTo,
      data: { full_name: data.fullName },
    });
    if (error || !created.user) throw new Error(error?.message ?? "Could not create user");
    const uid = created.user.id;
    await provisionOrRollback([
      () => writeRole(uid, data.group, context.userId, cid),
      () => ensureTechnician(supabaseAdmin, cid, uid, data.group, data.tech, data.fullName, data.email, data.employeeCode),
      () => ensureWorker(supabaseAdmin, cid, uid, data.group, data.fullName, data.email, context.userId),
    ], () => rollbackAccount(supabaseAdmin, cid, uid));
    return { ok: true as const, userId: uid };
  });

/** Move a user to a single group (Owner/Admin changes are Owner-only; at least one Owner must remain). Switching to Field Technician auto-creates a technician profile. */
export const adminSetGroup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid(), group: GROUP }).parse(d))
  .handler(async ({ data, context }) => {
    await authorize(context as unknown as Ctx, data.group, data.userId);
    if (data.userId === context.userId) throw new Error("You can't change your own group");
    const cid = await callerCompany(context as unknown as Ctx);
    await writeRole(data.userId, data.group, context.userId, cid);
    if (data.group === "technician") {
      const supabaseAdmin = await getAdmin();
      const { data: profile } = await supabaseAdmin.from("profiles").select("full_name,email").eq("id", data.userId).maybeSingle();
      await ensureTechnician(supabaseAdmin, cid, data.userId, "technician", undefined, profile?.full_name ?? "Technician", profile?.email ?? null);
      const { error: wErr } = await supabaseAdmin.rpc("service_promote_worker_to_tech", { _company: cid, _user: data.userId, _actor: context.userId });
      if (wErr) throw new Error(wErr.message);
    }
    return { ok: true as const };
  });

/** Admin-only: deactivate or reactivate an account. Deactivation also deactivates the linked technician profile (job history is kept). */
export const adminSetUserActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid(), active: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: targetGroup } = await context.supabase.rpc("user_group", { _user_id: data.userId });
    await authorize(context as unknown as Ctx, (targetGroup as Group | null) ?? "office", data.userId);
    if (data.userId === context.userId) throw new Error("You can't deactivate your own account");
    const supabaseAdmin = await getAdmin();
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, { ban_duration: data.active ? "none" : "876000h" });
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("profiles").update({ deactivated_at: data.active ? null : new Date().toISOString() }).eq("id", data.userId);
    await supabaseAdmin.from("employees").update({ active: data.active }).eq("user_id", data.userId);
    await supabaseAdmin.from("audit_log").insert({ actor: context.userId, company_id: await callerCompany(context as unknown as Ctx), action: data.active ? "reactivate_user" : "deactivate_user", entity: "user", entity_id: data.userId, details: {} });
    return { ok: true as const };
  });

/** Admin-only: merge/re-link an existing (legacy) technician profile to an account, or unlink (null). */
export const adminRelinkTechnician = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid(), employeeId: z.string().uuid().nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: targetGroup } = await context.supabase.rpc("user_group", { _user_id: data.userId });
    await authorize(context as unknown as Ctx, (targetGroup as Group | null) ?? "office", data.userId);
    const supabaseAdmin = await getAdmin();
    if (data.employeeId) {
      const { data: emp } = await supabaseAdmin.from("employees").select("id,user_id").eq("id", data.employeeId).maybeSingle();
      if (!emp) throw new Error("Technician profile not found");
      if (emp.user_id && emp.user_id !== data.userId) throw new Error("That technician profile is already linked to another account");
    }
    await supabaseAdmin.from("employees").update({ user_id: null }).eq("user_id", data.userId);
    if (data.employeeId) {
      const { error } = await supabaseAdmin.from("employees").update({ user_id: data.userId }).eq("id", data.employeeId);
      if (error) throw new Error(error.message);
    }
    await supabaseAdmin.from("audit_log").insert({ actor: context.userId, company_id: await callerCompany(context as unknown as Ctx), action: "relink_technician", entity: "user", entity_id: data.userId, details: { employee_id: data.employeeId } });
    return { ok: true as const };
  });

/** Admin-only: resend an activation / password-setup email to an existing user. */
export const adminResendActivation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ email: z.string().trim().email().max(255), redirectTo: z.string().url().max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_permission", { _user_id: context.userId, _permission: "manage_users" });
    if (!ok) throw new Error("You don't have permission to manage users");
    const { error } = await context.supabase.auth.resetPasswordForEmail(data.email, { redirectTo: data.redirectTo });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,40}$/;
/** Admin-only: create a ready-to-use account with a username (or email) and password. */
export const adminCreateAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      fullName: z.string().trim().min(1).max(100),
      username: z.string().trim().min(3).max(255).refine((v) => v.includes("@") ? z.string().email().safeParse(v).success : USERNAME_RE.test(v), "Use an email, or a username of 3–40 letters, numbers, dots, dashes or underscores"),
      password: z.string().min(8, "Password must be at least 8 characters").max(200),
      group: GROUP,
      tech: TECH,
    }).parse(d))
  .handler(async ({ data, context }) => {
    await authorize(context as unknown as Ctx, data.group);
    const cid = await callerCompany(context as unknown as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const isEmail = data.username.includes("@");
    const username = isEmail ? null : data.username.toLowerCase();
    if (username) {
      const { data: taken } = await supabaseAdmin.rpc("employee_login_email", { _company: cid, _code: username });
      if (taken) throw new Error("That username is already in use");
    }
    const email = isEmail ? data.username.toLowerCase() : `${username}@users.fieldwrenchpro.invalid`;
    // generateLink('invite') creates the user as admin-invited without sending any email;
    // then we set the chosen password and confirm the account.
    const { data: created, error } = await supabaseAdmin.auth.admin.generateLink({
      type: "invite",
      email,
      options: { data: { full_name: data.fullName } },
    });
    if (error || !created.user) throw new Error(error?.message?.includes("already") ? "An account with that username or email already exists" : error?.message ?? "Could not create account");
    const { error: pErr } = await supabaseAdmin.auth.admin.updateUserById(created.user.id, { password: data.password, email_confirm: true });
    if (pErr) { await supabaseAdmin.auth.admin.deleteUser(created.user.id); throw new Error(pErr.message); }
    const uid = created.user.id;
    await provisionOrRollback([
      async () => { if (username) { const { error: uErr } = await supabaseAdmin.from("profiles").update({ username }).eq("id", uid); if (uErr) throw new Error(uErr.message); } },
      () => writeRole(uid, data.group, context.userId, cid),
      () => ensureTechnician(supabaseAdmin, cid, uid, data.group, data.tech, data.fullName, isEmail ? email : null, username ?? undefined),
      () => ensureWorker(supabaseAdmin, cid, uid, data.group, data.tech?.name || data.fullName, isEmail ? email : null, context.userId),
    ], () => rollbackAccount(supabaseAdmin, cid, uid));
    return { ok: true as const, userId: uid };
  });

/** Owner/Admin: permanently delete an account. Login and roles are removed; work orders, time entries and audit history are kept, and a linked technician profile is deactivated and unlinked rather than deleted. */
export const adminDeleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: targetGroup } = await context.supabase.rpc("user_group", { _user_id: data.userId });
    await authorize(context as unknown as Ctx, (targetGroup as Group | null) ?? "office", data.userId);
    if (data.userId === context.userId) throw new Error("You can't delete your own account");
    const supabaseAdmin = await getAdmin();
    if (targetGroup === "owner") {
      const { count } = await supabaseAdmin.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "owner").eq("company_id", await callerCompany(context as unknown as Ctx));
      if ((count ?? 0) <= 1) throw new Error("There must always be at least one Owner");
    }
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(error.message.includes("Owner") ? "There must always be at least one Owner" : error.message);
    // Deactivate and unlink the technician profile so job history stays intact.
    await supabaseAdmin.from("employees").update({ user_id: null, active: false }).eq("user_id", data.userId);
    await supabaseAdmin.from("audit_log").insert({ actor: context.userId, company_id: await callerCompany(context as unknown as Ctx), action: "delete_user", entity: "user", entity_id: data.userId, details: { group: targetGroup } });
    return { ok: true as const };
  });

/** Owner-only: set a new password for another user. Takes effect immediately; the password is never stored, returned, or written to any log. */
export const adminSetPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ userId: z.string().uuid(), password: z.string().min(8, "Password must be at least 8 characters").max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: actor } = await context.supabase.rpc("user_group", { _user_id: context.userId });
    if (actor !== "owner") throw new Error("Only an Owner can set passwords");
    if (data.userId === context.userId) throw new Error("Change your own password from your account settings instead");
    const { data: visible } = await context.supabase.from("profiles").select("id").eq("id", data.userId).maybeSingle();
    if (!visible) throw new Error("That account isn't in this workspace");
    const supabaseAdmin = await getAdmin();
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, { password: data.password });
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("audit_log").insert({ actor: context.userId, company_id: await callerCompany(context as unknown as Ctx), action: "set_password", entity: "user", entity_id: data.userId, details: {} });
    return { ok: true as const };
  });
