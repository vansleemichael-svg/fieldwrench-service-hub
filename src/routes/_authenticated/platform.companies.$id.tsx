import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ChevronLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { platformResendInvite, platformRevokeInvite } from "@/lib/platform.functions";
import { relativeTime, type ActivityRow } from "@/lib/platformActivity";
import { GROUP_LABEL, type Group } from "@/lib/permissions";
import { ActivityTimeline } from "@/components/platform/activity";
import { activateUrl, Card, CompanyAvatar, CompanyStatus, Empty, EnterDialog, InviteDialog, SkeletonRows, StatusDialog, useCompanies } from "@/components/platform/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/platform/companies/$id")({
  head: () => ({ meta: [{ title: "Company — FieldWrench Pro console" }, { name: "description", content: "Company details, users and invites." }, { property: "og:title", content: "Company — FieldWrench Pro console" }, { property: "og:description", content: "Company details, users and invites." }] }),
  component: CompanyDetail,
});

type UserRow = { user_id: string; full_name: string | null; email: string | null; role: string | null; preset: string | null; invited_at: string | null; last_sign_in_at: string | null; pending: boolean };
const roleLabel = (r: string | null, preset: string | null) => {
  if (!r) return "No role";
  const g = (r === "office" && (preset === "supervisor" || preset === "parts") ? preset : r) as Group;
  return GROUP_LABEL[g] ?? r;
};

function CompanyDetail() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const companies = useCompanies();
  const c = companies.data?.find((x) => x.id === id);
  const users = useQuery({ queryKey: ["platform", "users", id], queryFn: async () => { const { data, error } = await supabase.rpc("platform_company_users", { _company: id }); if (error) throw error; return (data ?? []) as UserRow[]; } });
  const act = useQuery({ queryKey: ["platform", "activity", "company", id], queryFn: async () => { const { data, error } = await supabase.rpc("platform_activity_page", { _company: id }); if (error) throw error; return (data ?? []) as ActivityRow[]; } });
  const resend = useServerFn(platformResendInvite);
  const revoke = useServerFn(platformRevokeInvite);
  const [dlg, setDlg] = useState<null | "enter" | "invite" | "suspended" | "archived" | "active">(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [armed, setArmed] = useState<string | null>(null);

  if (companies.isLoading) return <SkeletonRows />;
  if (!c) return <Card><Empty title="Company not found" action={<Link to="/platform/companies" className="text-primary">Back to companies</Link>} /></Card>;

  const pending = (users.data ?? []).filter((u) => u.pending);
  const members = (users.data ?? []).filter((u) => !u.pending);
  const save = async (fd: FormData) => {
    setBusy("save");
    const { error } = await supabase.rpc("platform_update_company", { _company: id, _name: String(fd.get("name")), _plan: String(fd.get("plan")), _slug: String(fd.get("slug")) });
    setBusy(null);
    if (error) { toast.error(error.message.includes("slug") ? "That web address name is taken or not allowed" : error.message); return; }
    toast.success("Saved"); qc.invalidateQueries({ queryKey: ["platform"] });
  };
  const inviteAction = async (u: UserRow, kind: "resend" | "revoke") => {
    if (kind === "revoke" && armed !== u.user_id) { setArmed(u.user_id); return; }
    setArmed(null); setBusy(u.user_id);
    try {
      if (kind === "resend") await resend({ data: { companyId: id, userId: u.user_id, redirectTo: activateUrl() } });
      else await revoke({ data: { companyId: id, userId: u.user_id } });
      toast.success(kind === "resend" ? "Invite sent again" : "Invite revoked");
      qc.invalidateQueries({ queryKey: ["platform"] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <>
      <Link to="/platform/companies" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" />Companies</Link>
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="flex min-w-0 items-center gap-3">
          <CompanyAvatar name={c.name} className="h-11 w-11 shrink-0" />
          <div className="min-w-0"><h1 className="truncate text-xl font-bold tracking-tight">{c.name}</h1><div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><CompanyStatus status={c.status} />Last active {relativeTime(c.last_activity)}</div></div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
          {c.status === "active" && <Button className="min-h-11" onClick={() => setDlg("enter")}>Enter workspace</Button>}
          {c.status !== "archived" && <Button variant="outline" className="min-h-11" onClick={() => setDlg("invite")}>Invite Owner</Button>}
        </div>
      </div>
      <EnterDialog company={c} open={dlg === "enter"} onOpenChange={(o) => setDlg(o ? "enter" : null)} />
      <InviteDialog company={c} open={dlg === "invite"} onOpenChange={(o) => setDlg(o ? "invite" : null)} />
      {(["suspended", "archived", "active"] as const).map((s) => <StatusDialog key={s} company={c} status={s} open={dlg === s} onOpenChange={(o) => setDlg(o ? s : null)} />)}

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Card title="Details">
          <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); save(new FormData(e.currentTarget)); }}>
            <div className="space-y-1.5"><Label htmlFor="cd-name">Name</Label><Input id="cd-name" name="name" defaultValue={c.name} required maxLength={120} className="h-11" /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="cd-plan">Plan</Label><Input id="cd-plan" name="plan" defaultValue={c.plan} maxLength={40} className="h-11" /></div>
              <div className="space-y-1.5"><Label htmlFor="cd-slug">Web address name</Label><Input id="cd-slug" name="slug" defaultValue={c.slug ?? ""} placeholder="acme" maxLength={31} className="h-11" /></div>
            </div>
            <p className="text-xs text-muted-foreground">Staff sign in at <span className="font-medium">{c.slug || "name"}.fieldwrenchpro.com</span> once that address is connected.</p>
            <div><Button type="submit" className="min-h-11" disabled={busy === "save"}>{busy === "save" ? "Saving…" : "Save"}</Button></div>
          </form>
        </Card>

        <Card title="Status">
          <p className="mb-3 text-sm text-muted-foreground">Pausing signs everyone out of this workspace. Archiving hides and locks it. Nothing is ever deleted.</p>
          <div className="flex flex-wrap gap-2">
            {c.status === "active" && <Button variant="outline" className="min-h-11" onClick={() => setDlg("suspended")}>Pause company</Button>}
            {c.status !== "active" && <Button variant="outline" className="min-h-11" onClick={() => setDlg("active")}>Reactivate</Button>}
            {c.status !== "archived" && <Button variant="destructive" className="min-h-11" onClick={() => setDlg("archived")}>Archive</Button>}
          </div>
        </Card>

        <Card title={`Users (${members.length})`}>
          {users.isLoading ? <SkeletonRows n={3} /> : members.length === 0 ? <Empty title="No users yet" hint="Invite an Owner to get this company started." /> : (
            <ul className="divide-y text-sm">
              {members.map((u) => (
                <li key={u.user_id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0"><div className="truncate font-medium">{u.full_name ?? u.email}</div><div className="truncate text-xs text-muted-foreground">{u.email}</div></div>
                  <div className="shrink-0 text-right"><div className="text-xs font-medium">{roleLabel(u.role, u.preset)}</div><div className="text-xs text-muted-foreground">{u.last_sign_in_at ? `Seen ${relativeTime(u.last_sign_in_at)}` : "Never signed in"}</div></div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title={`Pending invites (${pending.length})`}>
          {users.isLoading ? <SkeletonRows n={2} /> : pending.length === 0 ? <Empty title="No pending invites" /> : (
            <ul className="divide-y text-sm">
              {pending.map((u) => (
                <li key={u.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0"><div className="truncate font-medium">{u.email}</div><div className="text-xs text-muted-foreground">{roleLabel(u.role, u.preset)} · invited {relativeTime(u.invited_at)}</div></div>
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" className="min-h-11" disabled={busy === u.user_id} onClick={() => inviteAction(u, "resend")}>Resend</Button>
                    <Button size="sm" variant={armed === u.user_id ? "destructive" : "outline"} className="min-h-11" disabled={busy === u.user_id} onClick={() => inviteAction(u, "revoke")}>{armed === u.user_id ? "Confirm revoke" : "Revoke"}</Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Recent activity" className="lg:col-span-2">
          {act.isLoading ? <SkeletonRows n={4} /> : act.data?.length ? <ActivityTimeline rows={act.data.slice(0, 20)} /> : <Empty title="No activity yet" />}
        </Card>
      </div>
    </>
  );
}
