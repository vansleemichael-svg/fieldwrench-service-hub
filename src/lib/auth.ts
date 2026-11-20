import { useQuery, queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

import { type Group, type Permission } from "@/lib/permissions";
import { loginDestination } from "./loginDestination";
import { needsMfa } from "./mfa";

export type Role = "owner" | "admin" | "office" | "technician";

export interface Me {
  userId: string;
  email: string;
  name: string;
  roles: Role[];
  group: Group | null;
  can: (p: Permission) => boolean;
  /** Owner or Admin */
  isAdmin: boolean;
  isStaff: boolean;
  isTech: boolean;
  employeeId: string | null;
  initials: string;
  /** Workspace (company) the user is working in; null when outside any workspace. */
  companyId: string | null;
  companyName: string | null;
  /** Webmaster currently acting inside a workspace. */
  acting: boolean;
  /** When the webmaster's act-as session ends (ISO), if acting. */
  actingExpiresAt: string | null;
  platformAdmin: boolean;
  /** The user's own company is suspended. */
  suspended: boolean;
}

export async function fetchMe(): Promise<Me | null> {
  // The local session is only identity input. login_context validates the bearer
  // and reads roles server-side; no browser-cached permission authorizes a write.
  const { data: u, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  const user = u.session?.user;
  if (!user) return null;
  const { data, error } = await supabase.rpc("login_context");
  if (error) throw error;
  const identity = data as unknown as {
    user_id: string; group: Group | null; roles: Role[]; name: string | null;
    employee_id: string | null; initials: string | null; permissions: Record<string, boolean>;
    company_id: string | null; company_name: string | null; acting: boolean; acting_expires_at: string | null; platform_admin: boolean; company_suspended: boolean;
  };
  if (!identity || identity.user_id !== user.id) throw new Error("Couldn't load your account. Please try again.");
  const group = identity.group;
  const can = (p: Permission) => group === "owner" || identity.permissions[p] === true;
  return {
    userId: user.id,
    email: user.email ?? "",
    name: identity.name ?? user.email ?? "",
    roles: identity.roles,
    group,
    can,
    isAdmin: group === "owner" || group === "admin",
    isStaff: group === "owner" || group === "admin" || group === "supervisor" || group === "office",
    isTech: identity.roles.includes("technician"),
    employeeId: identity.employee_id,
    companyId: identity.company_id ?? null,
    companyName: identity.company_name ?? null,
    acting: identity.acting === true,
    actingExpiresAt: identity.acting_expires_at ?? null,
    platformAdmin: identity.platform_admin === true,
    suspended: identity.company_suspended === true,
    initials: identity.initials || (identity.name ?? user.email ?? "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase(),
  };
}

export const meQuery = queryOptions({ queryKey: ["me"], queryFn: fetchMe, staleTime: 5 * 60_000 });
export const useMe = () => useQuery(meQuery);

/** Seed the destination's guard cache before the single navigation. */
export async function prepareLogin(queryClient: import("@tanstack/react-query").QueryClient) {
  if (await needsMfa()) return "/mfa" as const;
  await queryClient.invalidateQueries({ queryKey: ["me"], refetchType: "none" });
  const me = await queryClient.fetchQuery(meQuery);
  if (!me) throw new Error("Your session wasn't ready. Please try signing in again.");
  return loginDestination(me.group, me.platformAdmin);
}

/** The company the signed-in user is working in (their own, or the one a webmaster entered). */
export async function currentCompanyId(): Promise<string> {
  const { data, error } = await supabase.rpc("current_company_id");
  if (error || !data) throw new Error("No active company");
  return data as string;
}

export const settingsQuery = queryOptions({
  queryKey: ["settings"],
  queryFn: async () => {
    const { data, error } = await supabase.from("app_settings").select("*").eq("company_id", await currentCompanyId()).single();
    if (error) throw error;
    return data;
  },
  staleTime: 5 * 60_000,
});
export const useSettings = () => useQuery(settingsQuery);

export async function signOut() {
  await supabase.auth.signOut();
}

type Ctx = { context: { queryClient: import("@tanstack/react-query").QueryClient } };
/** Route guard: the signed-in user needs at least one of these permissions (DB enforces the same rules). */
export const requirePermission = (...perms: Permission[]) => async ({ context }: Ctx) => {
  const { redirect } = await import("@tanstack/react-router");
  const me = await context.queryClient.ensureQueryData(meQuery);
  if (!me || !perms.some((p) => me.can(p))) throw redirect({ to: me?.isStaff ? "/dispatch" : "/tech" });
};
