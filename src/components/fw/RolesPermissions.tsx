import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Lock } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Section, Loading } from "@/components/fw/common";
import { useMe } from "@/lib/auth";
import { EDITABLE_GROUPS, GROUP_LABEL, PERMISSIONS, type Group } from "@/lib/permissions";
import { fmtDateTime } from "@/lib/format";

/** Settings > Roles & permissions: group preset matrix, per-user overrides, recent audit log. */
export function RolesPermissions() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const canEdit = !!me?.can("manage_roles");
  const isOwner = me?.group === "owner";
  const presets = useQuery({
    queryKey: ["role-permissions"],
    queryFn: async () => (await supabase.from("role_permissions").select("group_key,permission,allowed")).data ?? [],
  });
  const toggle = async (g: string, p: string, allowed: boolean) => {
    qc.setQueryData(["role-permissions"], (old: { group_key: string; permission: string; allowed: boolean }[] | undefined) =>
      (old ?? []).map((r) => (r.group_key === g && r.permission === p ? { ...r, allowed } : r)));
    const { error } = await supabase.from("role_permissions").update({ allowed, updated_at: new Date().toISOString() }).eq("group_key", g).eq("permission", p);
    if (error) toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["role-permissions"] });
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["audit-log"] });
  };
  if (presets.isLoading) return <Loading />;
  const val = (g: string, p: string) => presets.data?.find((r) => r.group_key === g && r.permission === p)?.allowed ?? false;
  return (
    <div className="mt-2 space-y-4">
      <Section title="Group permissions">
        <p className="mb-2 text-xs text-muted-foreground">Owners always have every permission. Only an Owner can change the Admin column. Changes apply right away.</p>
        <div className="md:overflow-x-auto">
          <table className="stack-table w-full text-sm md:min-w-[640px]">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-2 font-medium">Permission</th>
                <th className="px-2 py-2 text-center font-medium">Owner</th>
                {EDITABLE_GROUPS.map((g) => <th key={g} className="px-2 py-2 text-center font-medium">{GROUP_LABEL[g].replace("Office — ", "")}</th>)}
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS.map(([key, label]) => (
                <tr key={key} className="border-t">
                  <td className="py-1.5 font-medium md:font-normal">{label}</td>
                  <td className="stack-inline px-2 text-center" data-label="Owner"><Lock className="h-3.5 w-3.5 md:mx-auto text-muted-foreground" aria-label="Always allowed" /></td>
                  {EDITABLE_GROUPS.map((g) => {
                    const locked = !canEdit || (g === "admin" && !isOwner);
                    return (
                      <td key={g} className="stack-inline px-2 text-center" data-label={GROUP_LABEL[g]}>
                        <input
                          type="checkbox"
                          className="h-4 w-4 align-middle"
                          aria-label={`${GROUP_LABEL[g]}: ${label}`}
                          checked={val(g, key)}
                          disabled={locked}
                          onChange={(e) => toggle(g, key, e.target.checked)}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <UserOverrides canEdit={canEdit} isOwner={isOwner} />
      {me?.can("manage_users") && <AuditLog />}
    </div>
  );
}

function UserOverrides({ canEdit, isOwner }: { canEdit: boolean; isOwner: boolean }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [uid, setUid] = useState("");
  const users = useQuery({
    queryKey: ["override-users"],
    queryFn: async () => {
      const [{ data: p }, { data: r }] = await Promise.all([supabase.from("profiles").select("id,full_name,email,username").order("full_name"), supabase.from("user_roles").select("user_id,role,preset")]);
      return (p ?? []).map((x) => {
        const rr = (r ?? []).filter((y) => y.user_id === x.id);
        const g: Group | null = rr.some((y) => y.role === "owner") ? "owner" : rr.some((y) => y.role === "admin") ? "admin" : rr.some((y) => y.role === "office") ? (rr.some((y) => y.preset === "supervisor") ? "supervisor" : "office") : rr.some((y) => y.role === "technician") ? "technician" : null;
        return { ...x, group: g };
      });
    },
  });
  const ov = useQuery({
    queryKey: ["overrides", uid],
    enabled: !!uid,
    queryFn: async () => (await supabase.from("user_permission_overrides").select("permission,allowed").eq("user_id", uid)).data ?? [],
  });
  const target = users.data?.find((u) => u.id === uid);
  const locked = !canEdit || !target || target.group === "owner" || uid === me?.userId || (target.group === "admin" && !isOwner);
  const set = async (perm: string, v: string) => {
    const { error } = v === ""
      ? await supabase.from("user_permission_overrides").delete().eq("user_id", uid).eq("permission", perm)
      : await supabase.from("user_permission_overrides").upsert({ user_id: uid, permission: perm, allowed: v === "allow", updated_at: new Date().toISOString() });
    if (error) toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["overrides", uid] });
    qc.invalidateQueries({ queryKey: ["audit-log"] });
  };
  const sel = "h-8 rounded-md border bg-background px-2 text-sm";
  return (
    <Section title="Per-user overrides">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label htmlFor="ov-user" className="text-sm">User</label>
        <select id="ov-user" className={`${sel} min-w-0 flex-1 sm:max-w-xs`} value={uid} onChange={(e) => setUid(e.target.value)}>
          <option value="">Choose a user…</option>
          {users.data?.map((u) => <option key={u.id} value={u.id}>{u.full_name ?? u.email} {u.group ? `· ${GROUP_LABEL[u.group]}` : ""}</option>)}
        </select>
      </div>
      {target && (
        target.group === "owner" ? <p className="text-sm text-muted-foreground">Owners always have every permission.</p> : (
          <>
            {locked && <p className="mb-2 text-xs text-muted-foreground">{uid === me?.userId ? "You can't change your own permissions." : "Only an Owner can change this user's permissions."}</p>}
            <ul className="divide-y text-sm">
              {PERMISSIONS.map(([key, label]) => {
                const o = ov.data?.find((x) => x.permission === key);
                return (
                  <li key={key} className="grid gap-1 py-2 sm:flex sm:min-h-10 sm:items-center sm:justify-between sm:gap-3 sm:py-1">
                    <span className="min-w-0">{label}</span>
                    <select aria-label={`${label} for ${target.full_name ?? target.email}`} className={`${sel} w-full sm:w-auto`} disabled={locked} value={o ? (o.allowed ? "allow" : "deny") : ""} onChange={(e) => set(key, e.target.value)}>
                      <option value="">Group default</option>
                      <option value="allow">Allow</option>
                      <option value="deny">Deny</option>
                    </select>
                  </li>
                );
              })}
            </ul>
          </>
        )
      )}
    </Section>
  );
}

function AuditLog() {
  const q = useQuery({
    queryKey: ["audit-log"],
    queryFn: async () => {
      const [{ data: rows }, { data: people }] = await Promise.all([
        supabase.from("audit_log").select("*").order("created_at", { ascending: false }).limit(50),
        supabase.from("profiles").select("id,full_name,email"),
      ]);
      return (rows ?? []).map((r) => ({ ...r, who: people?.find((p) => p.id === r.actor)?.full_name ?? (r.actor ? "Unknown" : "System") }));
    },
  });
  return (
    <Section title="Audit log (latest 50)">
      {q.isLoading ? <Loading /> : !q.data?.length ? <p className="text-sm text-muted-foreground">Nothing logged yet.</p> : (
        <ul className="divide-y text-sm">
          {q.data.map((r) => (
            <li key={r.id} className="grid gap-0.5 py-1.5 sm:grid-cols-[150px_140px_minmax(0,1fr)] sm:gap-3">
              <span className="text-xs text-muted-foreground">{fmtDateTime(r.created_at)}</span>
              <span className="truncate font-medium">{r.who}</span>
              <span className="truncate">{r.action.replace(/_/g, " ")} {r.entity ? `· ${r.entity.replace(/_/g, " ")}` : ""}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
