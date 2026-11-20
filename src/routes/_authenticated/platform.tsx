import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { meQuery, signOut, useMe } from "@/lib/auth";
import { platformCreateCompany, platformInviteOwner } from "@/lib/platform.functions";
import { BrandMark } from "@/components/fw/BrandMark";
import { ActingBanner } from "@/components/fw/ActingBanner";
import { Loading, Section, More } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/_authenticated/platform")({
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me?.platformAdmin) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: "Master console — FieldWrench Pro" },
      { name: "description", content: "Manage every company workspace on FieldWrench Pro." },
      { property: "og:title", content: "Master console — FieldWrench Pro" },
      { property: "og:description", content: "Manage every company workspace on FieldWrench Pro." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Platform,
});

const activateUrl = () => `${window.location.origin}/activate`;
const fmt = (d: string | null) => (d ? new Date(d).toLocaleString() : "—");

function Platform() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const companies = useQuery({ queryKey: ["platform", "companies"], queryFn: async () => { const { data, error } = await supabase.rpc("platform_companies"); if (error) throw error; return data; } });
  const activity = useQuery({ queryKey: ["platform", "activity"], queryFn: async () => { const { data, error } = await supabase.rpc("platform_activity", { _limit: 100 }); if (error) throw error; return data; } });
  const create = useServerFn(platformCreateCompany);
  const invite = useServerFn(platformInviteOwner);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["platform"] });
  const enter = async (id: string) => {
    setBusy(id);
    const { error } = await supabase.rpc("platform_enter", { _company: id });
    if (error) { toast.error(error.message); setBusy(null); return; }
    qc.clear();
    await navigate({ to: "/dispatch" });
  };
  const setStatus = async (id: string, status: "active" | "suspended") => {
    setBusy(id);
    const { error } = await supabase.rpc("platform_set_status", { _company: id, _status: status });
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    toast.success(status === "suspended" ? "Company paused" : "Company reactivated");
    refresh();
  };

  return (
    <div className="min-h-dvh bg-background">
      <ActingBanner />
      <header className="flex items-center gap-2 bg-rail px-4 py-3 text-rail-foreground">
        <BrandMark />
        <div className="min-w-0 flex-1">
          <div className="truncate font-extrabold">FieldWrench Pro</div>
          <div className="text-xs text-rail-foreground/70">Master console</div>
        </div>
        <span className="hidden truncate text-sm sm:inline">{me?.email}</span>
        <button type="button" aria-label="Sign out" onClick={() => signOut().then(() => navigate({ to: "/", replace: true }))} className="grid h-11 w-11 place-items-center rounded-md hover:bg-rail-active"><LogOut className="h-5 w-5" /></button>
      </header>
      <main className="mx-auto grid max-w-6xl gap-4 p-4">
        <Section title="Companies">
          {companies.isLoading ? <Loading /> : companies.error ? <p className="text-sm text-destructive">{(companies.error as Error).message}</p> : (
            <table className="stack-table w-full text-sm">
              <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Company</th><th>Status</th><th>Users</th><th>Jobs</th><th>Last activity</th><th /></tr></thead>
              <tbody>
                {companies.data?.map((c) => (
                  <tr key={c.id} className="border-t align-top">
                    <td className="py-2 pr-2 font-medium" data-label="Company">{c.name}{c.is_demo && <span className="ml-1 rounded bg-muted px-1 text-xs">TEST</span>}</td>
                    <td className="py-2 pr-2" data-label="Status"><span className={c.status === "active" ? "text-success" : "text-destructive"}>{c.status === "active" ? "Active" : "Paused"}</span></td>
                    <td className="py-2 pr-2" data-label="Users">{c.user_count}</td>
                    <td className="py-2 pr-2" data-label="Jobs">{c.wo_count}</td>
                    <td className="py-2 pr-2" data-label="Last activity">{fmt(c.last_activity)}</td>
                    <td className="py-2">
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button size="sm" onClick={() => enter(c.id)} disabled={busy === c.id}>Enter</Button>
                        {c.status === "active"
                          ? <Button size="sm" variant="outline" onClick={() => setStatus(c.id, "suspended")} disabled={busy === c.id}>Pause</Button>
                          : <Button size="sm" variant="outline" onClick={() => setStatus(c.id, "active")} disabled={busy === c.id}>Reactivate</Button>}
                      </div>
                      <More title="Invite another Owner">
                        <form className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]" onSubmit={async (ev) => {
                          ev.preventDefault();
                          const form = ev.currentTarget; const fd = new FormData(form);
                          try {
                            await invite({ data: { companyId: c.id, ownerName: String(fd.get("name")), ownerEmail: String(fd.get("email")), redirectTo: activateUrl() } });
                            toast.success("Invite sent"); form.reset(); refresh();
                          } catch (e) { toast.error((e as Error).message); }
                        }}>
                          <Input name="name" placeholder="Full name" required aria-label="Owner name" className="h-8" />
                          <Input name="email" type="email" placeholder="Email" required aria-label="Owner email" className="h-8" />
                          <Button size="sm" type="submit">Send invite</Button>
                        </form>
                      </More>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        <Section title="New company">
          <form className="grid gap-3 sm:grid-cols-3" onSubmit={async (ev) => {
            ev.preventDefault();
            const form = ev.currentTarget; const fd = new FormData(form);
            setBusy("new");
            try {
              await create({ data: { name: String(fd.get("company")), ownerName: String(fd.get("ownerName")), ownerEmail: String(fd.get("ownerEmail")), redirectTo: activateUrl() } });
              toast.success("Company created and invite sent"); form.reset(); refresh();
            } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
          }}>
            <div className="space-y-1"><Label htmlFor="company">Company name</Label><Input id="company" name="company" required maxLength={120} /></div>
            <div className="space-y-1"><Label htmlFor="ownerName">First Owner's name</Label><Input id="ownerName" name="ownerName" required maxLength={100} /></div>
            <div className="space-y-1"><Label htmlFor="ownerEmail">First Owner's email</Label><Input id="ownerEmail" name="ownerEmail" type="email" required maxLength={255} /></div>
            <div className="sm:col-span-3"><Button type="submit" disabled={busy === "new"}>{busy === "new" ? "Creating…" : "Create company and send invite"}</Button></div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">New companies start empty. The Owner gets an email to set their password.</p>
        </Section>

        <Section title="Activity across all companies">
          {activity.isLoading ? <Loading /> : (
            <ul className="divide-y text-sm">
              {activity.data?.length ? activity.data.map((a, i) => (
                <li key={i} className="flex flex-wrap gap-x-3 py-1.5">
                  <span className="w-40 shrink-0 text-muted-foreground">{fmt(a.created_at)}</span>
                  <span className="font-medium">{a.company_name ?? "—"}</span>
                  <span>{a.actor_name ?? "System"}</span>
                  <span className="text-muted-foreground">{a.action.replaceAll("_", " ")}{a.entity ? ` · ${a.entity}` : ""}</span>
                </li>
              )) : <li className="py-2 text-muted-foreground">No activity yet.</li>}
            </ul>
          )}
        </Section>
      </main>
    </div>
  );
}
