import { createFileRoute } from "@tanstack/react-router";
import { requirePermission } from "@/lib/auth";
import { RolesPermissions } from "@/components/fw/RolesPermissions";
import { AccountPasswords } from "@/components/fw/AccountPasswords";
import { canAssignGroup, GROUP_LABEL, type Group as UGroup } from "@/lib/permissions";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ConfirmDelete, PageHeader, Section, Loading, DemoTag } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { PinnedTabsList, pinnedTrigger } from "@/components/fw/PinnedTabs";
import { currentCompanyId, useMe, useSettings } from "@/lib/auth";
import { useEmployees, useJobGroups } from "@/lib/data";
import { useServerFn } from "@tanstack/react-start";
import { adminCreateAccount, adminCreateUser, adminDeleteUser, adminRelinkTechnician, adminResendActivation, adminSetGroup, adminSetPassword, adminSetUserActive } from "@/lib/admin-users.functions";
import { ListEditor } from "@/components/fw/ListEditor";
import { Swatches, SWATCHES } from "@/components/fw/Swatches";
import { REQUIRED_FIELD_OPTIONS } from "@/lib/checkout";
import { STATUSES, STATUS_LABEL, PRIORITIES, type WoPriority, LINE_TYPE_LABEL, type LineType } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/_office/settings")({
  beforeLoad: requirePermission("manage_settings", "manage_users", "manage_roles"),
  head: () => ({ meta: [{ title: "Settings — FieldWrench Pro" }, { name: "description", content: "Company, users, technicians and job groups." }, { property: "og:title", content: "Settings — FieldWrench Pro" }, { property: "og:description", content: "Manage FieldWrench Pro company settings, users, technicians and job groups." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: SettingsPage,
});

function SettingsPage() {
  const { data: me } = useMe();
  const ms = !!me?.can("manage_settings");
  const mu = !!me?.can("manage_users");
  const mr = !!me?.can("manage_roles");
  return (
    <div>
      <PageHeader title="Settings" />
      <Tabs defaultValue={ms ? "company" : mu ? "users" : "roles"} className="p-3 md:p-6">
        <PinnedTabsList label="Settings sections" className="-mt-3 md:mt-0">
          {ms && <TabsTrigger className={pinnedTrigger} value="company">Company & pricing</TabsTrigger>}
          {mu && <TabsTrigger className={pinnedTrigger} value="users">Users</TabsTrigger>}
          {(mr || mu) && <TabsTrigger className={pinnedTrigger} value="roles">Roles & permissions</TabsTrigger>}
          {ms && <>
          <TabsTrigger className={pinnedTrigger} value="techs">Technicians</TabsTrigger>
          <TabsTrigger className={pinnedTrigger} value="groups">Job / task groups</TabsTrigger>
          <TabsTrigger className={pinnedTrigger} value="jobs">Job lists</TabsTrigger>
          <TabsTrigger className={pinnedTrigger} value="pricing">Price levels & tax</TabsTrigger>
          <TabsTrigger className={pinnedTrigger} value="udf">User defined fields</TabsTrigger>
          <TabsTrigger className={pinnedTrigger} value="inventory">Inventory locations</TabsTrigger></>}
          {me?.can("delete_records") && <TabsTrigger className={pinnedTrigger} value="demo">Demo data</TabsTrigger>}
        </PinnedTabsList>
        <TabsContent value="company"><CompanyTab /></TabsContent>
        <TabsContent value="users"><UsersTab /></TabsContent>
        <TabsContent value="roles"><RolesPermissions /></TabsContent>
        <TabsContent value="techs"><TechsTab /></TabsContent>
        <TabsContent value="groups"><GroupsTab /></TabsContent>
        <TabsContent value="jobs"><JobListsTab /></TabsContent>
        <TabsContent value="pricing"><PricingListsTab /></TabsContent>
        <TabsContent value="udf"><div className="mt-2 max-w-4xl"><ListEditor table="udf_definitions" title="User defined fields" hint="Work order fields show on Job Info; customer fields show under Other Information. The key is stored with each record — rename the label freely." cols={[{ key: "entity", label: "Applies to", type: "select", options: [{ value: "work_order", label: "Work order" }, { value: "customer", label: "Customer" }], width: "140px" }, { key: "label", label: "Label" }, { key: "key", label: "Key", width: "140px" }, { key: "field_type", label: "Type", type: "select", options: [{ value: "checkbox", label: "Checkbox" }, { value: "text", label: "Text" }, { value: "select", label: "Dropdown" }], width: "120px" }, { key: "options", label: "Dropdown options", type: "list" }, { key: "sort", label: "Order", type: "number", width: "70px" }, { key: "active", label: "Active", type: "checkbox", width: "60px" }]} defaults={{ entity: "work_order", key: `field_${Date.now().toString(36)}`, label: "New field", field_type: "text" }} /></div></TabsContent>
        <TabsContent value="inventory"><InventoryTab /></TabsContent>
        <TabsContent value="demo"><DemoTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function CompanyTab() {
  const { data: s } = useSettings();
  const qc = useQueryClient();
  const [v, setV] = useState<typeof s>(undefined);
  const cur = v ?? s;
  if (!cur) return <Loading />;
  const save = async () => {
    const { id: _id, updated_at: _u, company_id: cid, ...rest } = cur;
    const { error } = await supabase.from("app_settings").update(rest).eq("company_id", cid);
    if (error) { toast.error(error.message); return; }
    toast.success("Settings saved");
    qc.invalidateQueries({ queryKey: ["settings"] });
    setV(undefined);
  };
  const set = (k: string, val: unknown) => setV({ ...cur, [k]: val });
  return (
    <div className="grid max-w-4xl gap-4 pt-2 md:grid-cols-2">
      <Section title="Brand & company">
        <div className="space-y-3">
          <div className="space-y-1"><Label>Product name (brand)</Label><Input value={cur.brand_name} onChange={(e) => set("brand_name", e.target.value)} /></div>
          <div className="space-y-1"><Label>Company name</Label><Input value={cur.company_name} onChange={(e) => set("company_name", e.target.value)} /></div>
          <div className="space-y-1"><Label>Phone</Label><Input value={cur.company_phone ?? ""} onChange={(e) => set("company_phone", e.target.value)} /></div>
          <div className="space-y-1"><Label>Email</Label><Input value={cur.company_email ?? ""} onChange={(e) => set("company_email", e.target.value)} /></div>
          <div className="space-y-1"><Label>Address</Label><Input value={cur.company_address ?? ""} onChange={(e) => set("company_address", e.target.value)} /></div>
        </div>
      </Section>
      <Section title="Pricing & scheduling">
        <div className="space-y-3">
          <div className="space-y-1"><Label>Sales tax rate (%)</Label><Input type="number" step="0.01" value={(Number(cur.tax_rate) * 100).toFixed(2)} onChange={(e) => set("tax_rate", Number(e.target.value) / 100)} /></div>
          <div className="space-y-1">
            <Label>Rate tier names (labor & service calls)</Label>
            <div className="grid grid-cols-2 gap-2">
              {cur.tier_names.map((t, i) => <Input key={i} value={t} onChange={(e) => set("tier_names", cur.tier_names.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Tier ${i + 1}`} />)}
            </div>
          </div>
          <div className="space-y-1"><Label htmlFor="company-timezone">Company time zone</Label><select id="company-timezone" value={cur.time_zone} onChange={(e) => set("time_zone", e.target.value)} className="h-10 w-full rounded-md border bg-background px-2 text-sm">{["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"].map((tz) => <option key={tz} value={tz}>{tz.replaceAll("_", " ")}</option>)}{!["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"].includes(cur.time_zone) && <option value={cur.time_zone}>{cur.time_zone}</option>}</select></div>
          <div className="space-y-1"><Label>Dispatch day starts at</Label><Input type="time" value={cur.day_start.slice(0, 5)} onChange={(e) => set("day_start", e.target.value)} /></div>
        </div>
      </Section>
      <div className="md:col-span-2"><Button onClick={save} disabled={!v}>Save changes</Button></div>
      <FinanceSection />
    </div>
  );
}

function FinanceSection() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["finance"], queryFn: async () => (await supabase.from("finance_settings").select("*").eq("company_id", await currentCompanyId()).maybeSingle()).data });
  const [rate, setRate] = useState<string | null>(null);
  const cur = rate ?? (q.data?.labor_cost_rate != null ? String(q.data.labor_cost_rate) : "");
  const save = async () => {
    const { error } = await supabase.from("finance_settings").upsert({ company_id: me?.companyId ?? "", labor_cost_rate: cur === "" ? null : Number(cur) }, { onConflict: "company_id" });
    if (error) { toast.error(error.message); return; }
    toast.success("Labor cost saved"); setRate(null); qc.invalidateQueries({ queryKey: ["finance"] });
  };
  return (
    !me?.can("view_wages") ? null : <Section title="Labor cost (wage figures)" className="md:col-span-2">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="lcr">Technician labor cost per hour ($)</Label>
          <div className="flex gap-2"><Input id="lcr" type="number" step="0.01" min="0" value={cur} placeholder="Not set — profit excludes labor" onChange={(e) => setRate(e.target.value)} /><Button variant="outline" onClick={save} disabled={rate == null}>Save</Button></div>
        </div>
        <p className="self-end pb-2 text-xs text-muted-foreground">Who sees profit and wage figures is set in Roles & permissions.</p>
      </div>
    </Section>
  );
}

const GROUPS: { role: UGroup; label: string }[] = (["owner", "admin", "supervisor", "office", "technician"] as UGroup[]).map((g) => ({ role: g, label: GROUP_LABEL[g] }));
type RoleRow = { role: string; preset: string | null };
const groupOf = (rr: RoleRow[]): UGroup | "" => rr.some((r) => r.role === "owner") ? "owner" : rr.some((r) => r.role === "admin") ? "admin" : rr.some((r) => r.role === "office") ? (rr.some((r) => r.preset === "supervisor") ? "supervisor" : "office") : rr.some((r) => r.role === "technician") ? "technician" : "";

function UsersTab() {
  const qc = useQueryClient();
  const { data: emps } = useEmployees();
  const createUser = useServerFn(adminCreateUser);
  const createAccount = useServerFn(adminCreateAccount);
  const [how, setHow] = useState<"invite" | "password">("password");
  const [passwordReset, setPasswordReset] = useState(0);
  const resend = useServerFn(adminResendActivation);
  const activateUrl = () => `${window.location.origin}/activate`;
  const setGroup = useServerFn(adminSetGroup);
  const { data: me } = useMe();
  const [group, setNewGroup] = useState<UGroup>("office");
  const [busy, setBusy] = useState(false);
  const [alsoTech, setAlsoTech] = useState(false);
  const [techColor, setTechColor] = useState<string>(SWATCHES[0]);
  const [techInitials, setTechInitials] = useState("");
  const initialsTouched = useRef(false);
  const unlinkedEmps = (emps ?? []).filter((e) => !e.user_id);
  const autoInitials = (name: string) => name.trim().split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 4).toUpperCase();
  const q = useQuery({
    queryKey: ["users-admin"],
    queryFn: async () => {
      const [{ data: profiles }, { data: roles }] = await Promise.all([supabase.from("profiles").select("*").order("created_at"), supabase.from("user_roles").select("*")]);
      return (profiles ?? []).map((p) => ({ ...p, roles: (roles ?? []).filter((r) => r.user_id === p.id) as RoleRow[] }));
    },
  });
  const change = async (uid: string, g: UGroup) => {
    try { await setGroup({ data: { userId: uid, group: g } }); toast.success("Group updated"); } catch (e) { toast.error((e as Error).message); }
    qc.invalidateQueries({ queryKey: ["users-admin"] });
  };
  const relink = useServerFn(adminRelinkTechnician);
  const setActive = useServerFn(adminSetUserActive);
  const deleteUser = useServerFn(adminDeleteUser);
  const setPassword = useServerFn(adminSetPassword);
  const removeUser = async (uid: string, name: string) => {
    try { await deleteUser({ data: { userId: uid } }); toast.success(`Deleted account for ${name}`); } catch (e) { toast.error((e as Error).message); }
    qc.invalidateQueries({ queryKey: ["users-admin"] });
    qc.invalidateQueries({ queryKey: ["employees"] });
  };
  const resetPassword = async (e: FormEvent<HTMLFormElement>, uid: string) => {
    e.preventDefault();
    const f = e.currentTarget;
    const fd = new FormData(f);
    if (fd.get("password") !== fd.get("password2")) { toast.error("Passwords don't match"); return; }
    try { await setPassword({ data: { userId: uid, password: String(fd.get("password")) } }); toast.success("Password updated — it works right away"); f.reset(); } catch (err) { toast.error((err as Error).message); }
  };
  const link = async (uid: string, empId: string) => {
    try { await relink({ data: { userId: uid, employeeId: empId || null } }); toast.success("Technician link updated"); } catch (e) { toast.error((e as Error).message); }
    qc.invalidateQueries({ queryKey: ["employees"] });
  };
  const toggleActive = async (uid: string, active: boolean) => {
    try { await setActive({ data: { userId: uid, active } }); toast.success(active ? "Account reactivated" : "Account deactivated"); } catch (e) { toast.error((e as Error).message); }
    qc.invalidateQueries({ queryKey: ["users-admin"] });
    qc.invalidateQueries({ queryKey: ["employees"] });
  };
  const techPayload = (fd: FormData) => {
    if (group !== "technician" && !alsoTech) return undefined;
    const val = (k: string) => String(fd.get(k) ?? "").trim() || undefined;
    return { name: val("tech_name"), initials: techInitials || undefined, phone: val("tech_phone"), color: techColor };
  };
  if (q.isLoading) return <Loading />;
  return (
    <Section title="Users" className="mt-2">
      <details className="mb-4 rounded-lg border bg-muted/30">
        <summary className="cursor-pointer list-none px-4 py-2.5 text-sm font-medium">+ Add user</summary>
        <fieldset className="flex flex-wrap gap-2 px-4 pb-3">
          <legend className="sr-only">How to set up the account</legend>
          {([["password", "Create with username & password"], ["invite", "Send activation email"]] as const).map(([k, l]) => (
            <label key={k} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm ${how === k ? "border-primary bg-background font-medium" : "bg-background/50"}`}>
              <input type="radio" name="how" className="h-4 w-4" checked={how === k} onChange={() => setHow(k)} />{l}
            </label>
          ))}
        </fieldset>
        <p className="px-4 pb-2 text-xs text-muted-foreground">{how === "invite" ? "They get an email with a link to choose their own password and activate their account." : "The account works right away. Share the username and password with them; they sign in with either the username or the email."}</p>
        <form
          key={how}
          className="grid grid-cols-2 gap-2 border-t p-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = e.currentTarget;
            const fd = new FormData(f);
            setBusy(true);
            try {
            if (how === "invite") {
                await createUser({ data: { fullName: String(fd.get("name")), email: String(fd.get("email")), redirectTo: activateUrl(), group, employeeCode: String(fd.get("code") ?? "") || undefined, tech: techPayload(fd) } });
                toast.success("Activation email sent");
              } else {
                if (fd.get("password") !== fd.get("password2")) throw new Error("Passwords don't match");
                await createAccount({ data: { fullName: String(fd.get("name")), username: String(fd.get("username")), password: String(fd.get("password")), group, tech: techPayload(fd) } });
                toast.success("Account created");
              }
              f.reset();
              setPasswordReset((v) => v + 1);
              setTechInitials(""); initialsTouched.current = false; setAlsoTech(false);
              qc.invalidateQueries({ queryKey: ["users-admin"] });
              qc.invalidateQueries({ queryKey: ["employees"] });
            } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
          }}
        >
          <div className="space-y-1"><Label htmlFor="nu-name">Full name</Label><Input id="nu-name" name="name" required maxLength={100} onChange={(e) => { if (!initialsTouched.current) setTechInitials(autoInitials(e.target.value)); }} /></div>
          {how === "invite" ? (
            <div className="space-y-1"><Label htmlFor="nu-email">Email</Label><Input id="nu-email" name="email" type="email" required /></div>
          ) : (
            <div className="space-y-1"><Label htmlFor="nu-user">Username or email</Label><Input id="nu-user" name="username" required maxLength={255} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" placeholder="e.g. jsmith or jsmith@company.com" /></div>
          )}
          {how === "password" && <AccountPasswords key={passwordReset} />}
          <div className="space-y-1">
            <Label htmlFor="nu-group">Group</Label>
            <select id="nu-group" value={group} onChange={(e) => setNewGroup(e.target.value as UGroup)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
              {GROUPS.filter((g) => canAssignGroup(me?.group, g.role)).map((g) => <option key={g.role} value={g.role}>{g.label}</option>)}
            </select>
          </div>
          {group !== "technician" && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="h-4 w-4" checked={alsoTech} onChange={(e) => setAlsoTech(e.target.checked)} />
              Also works jobs as a technician
            </label>
          )}
          {(group === "technician" || alsoTech) && (
            <div className="col-span-2 space-y-2 rounded-md border p-3">
              <p className="text-sm font-medium">Technician profile <span className="font-normal text-muted-foreground">— created automatically and linked to this account</span></p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <div className="space-y-1"><Label htmlFor="nu-tech-name">Tech name</Label><Input id="nu-tech-name" name="tech_name" maxLength={100} placeholder="Same as full name" /></div>
                <div className="space-y-1"><Label htmlFor="nu-tech-initials">Initials</Label><Input id="nu-tech-initials" name="tech_initials" maxLength={8} value={techInitials} onChange={(e) => { initialsTouched.current = true; setTechInitials(e.target.value.toUpperCase()); }} /></div>
                <div className="space-y-1"><Label htmlFor="nu-tech-phone">Phone</Label><Input id="nu-tech-phone" name="tech_phone" type="tel" maxLength={40} /></div>
                {group === "technician" && <div className="space-y-1"><Label htmlFor="nu-code">Employee ID (optional)</Label><Input id="nu-code" name="code" maxLength={40} /></div>}
                <div className="space-y-1 sm:col-span-3"><Label>Board color</Label><Swatches label="Board color" value={techColor} onChange={setTechColor} /></div>
              </div>
            </div>
          )}
          <div className="flex flex-wrap items-end gap-3 sm:col-span-2"><Button type="submit" disabled={busy}>{busy ? "Saving…" : how === "invite" ? "Send activation email" : "Create account"}</Button>
            <details className="w-full text-xs text-muted-foreground">
              <summary className="cursor-pointer list-none font-medium text-foreground">What each group can do ▾</summary>
              <p className="mt-1">Owner: everything · Admin: all but billing, deleting & Owner/Admin accounts · Office: dispatch, customers, jobs, payments · Supervisor: Office + approvals, time corrections, profit · Field Technician: tech app only</p>
            </details></div>
        </form>
      </details>
      <table className="stack-table compact-table w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 font-medium">User</th><th className="py-2 font-medium">Group</th><th className="py-2 font-medium">Linked technician</th><th className="py-2"><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>
          {q.data?.map((u) => {
            const linkedEmp = emps?.find((e) => e.user_id === u.id);
            const isTechRow = groupOf(u.roles) === "technician" || !!linkedEmp;
            const deactivated = !!(u as { deactivated_at?: string | null }).deactivated_at;
            return (
            <tr key={u.id} className="border-t">
              <td className="py-2"><p className="font-medium">{u.full_name} {deactivated && <span className="ml-1 rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">Deactivated</span>}</p><p className="text-xs text-muted-foreground">{u.username ? `@${u.username}` : u.email}</p></td>
              <td className="py-2 pr-2" data-label="Group">
                <select aria-label={`Group for ${u.email}`} value={groupOf(u.roles)} disabled={u.id === me?.userId || !canAssignGroup(me?.group, "office", groupOf(u.roles) || null)} onChange={(e) => change(u.id, e.target.value as UGroup)} className="h-8 w-full max-w-44 rounded-md border bg-background px-2 text-sm">
                  {!groupOf(u.roles) && <option value="">No access</option>}
                  {GROUPS.filter((g) => g.role === groupOf(u.roles) || canAssignGroup(me?.group, g.role, groupOf(u.roles) || null)).map((g) => <option key={g.role} value={g.role}>{g.label}</option>)}
                </select>
              </td>
              <td className="py-2 pr-2" data-label="Linked technician">
                {isTechRow ? (linkedEmp ? <span className="text-sm">{linkedEmp.full_name}{!linkedEmp.active && <span className="ml-1 text-xs text-muted-foreground">(inactive)</span>}</span> : <span className="text-xs text-muted-foreground">Created on save</span>) : <span className="text-xs text-muted-foreground">—</span>}
              </td>
              <td className="py-2 text-right">
                <div className="flex flex-wrap items-center justify-end gap-1">
                  {u.email && !u.username && <Button type="button" variant="ghost" size="sm" className="hidden sm:inline-flex" onClick={async () => { try { await resend({ data: { email: u.email!, redirectTo: activateUrl() } }); toast.success(`Activation email sent to ${u.email}`); } catch (err) { toast.error((err as Error).message); } }}>Resend activation</Button>}
                  {u.id !== me?.userId && (
                    <details className="relative inline-block text-left">
                      <summary className="inline-flex h-8 cursor-pointer list-none items-center rounded-md px-2 text-xs text-muted-foreground hover:bg-accent"><span aria-hidden="true" className="sm:hidden">···</span><span className="hidden sm:inline">Advanced</span><span className="sr-only sm:hidden">Advanced</span></summary>
                      <div className="mt-1 w-full min-w-0 space-y-2 whitespace-normal rounded-md border bg-background p-3 text-left shadow-sm md:absolute md:right-0 md:z-10 md:w-64">
                        <div className="space-y-1">
                          <Label>Re-link technician profile</Label>
                          <select aria-label={`Re-link technician for ${u.full_name ?? u.email}`} value={linkedEmp?.id ?? ""} onChange={(e) => link(u.id, e.target.value)} className="h-8 w-full rounded-md border bg-background px-2 text-sm">
                            <option value="">None</option>
                            {linkedEmp && <option value={linkedEmp.id}>{linkedEmp.full_name} (current)</option>}
                            {unlinkedEmps.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
                          </select>
                          <p className="text-xs text-muted-foreground">Merge a legacy technician profile into this account. Job history stays with the profile.</p>
                        </div>
                        <Button type="button" variant={deactivated ? "outline" : "destructive"} size="sm" onClick={() => toggleActive(u.id, deactivated)}>
                          {deactivated ? "Reactivate account" : "Deactivate account"}
                        </Button>
                        {!deactivated && <p className="text-xs text-muted-foreground">Deactivating also takes their technician profile off the board; job history is kept.</p>}
                        {me?.group === "owner" && (
                          <details className="rounded-md border">
                            <summary className="cursor-pointer list-none px-2 py-1.5 text-xs font-medium">Change password (Owner only)</summary>
                            <form className="grid gap-2 border-t p-2" onSubmit={(e) => resetPassword(e, u.id)}>
                              <AccountPasswords key={u.id} idPrefix={`pw-${u.id.slice(0, 8)}`} />
                              <Button type="submit" size="sm" className="justify-self-start">Set new password</Button>
                              <p className="text-xs text-muted-foreground">Works immediately. The password is never shown again or emailed.</p>
                            </form>
                          </details>
                        )}
                        <div className="border-t pt-2">
                          <ConfirmDelete label={`the account for ${u.full_name ?? u.email}`} onConfirm={() => removeUser(u.id, u.full_name ?? u.email ?? "this user")} />
                          <p className="mt-1 text-xs text-muted-foreground">Removes their login and roles. Work orders, time entries and audit history are kept; a linked technician profile is deactivated, not deleted.</p>
                        </div>
                      </div>
                    </details>
                  )}
                </div>
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </Section>
  );
}

function TechsTab() {
  const qc = useQueryClient();
  const { data: emps, isLoading } = useEmployees();
  const upd = async (id: string, patch: Record<string, unknown>) => {
    const { error } = await supabase.from("employees").update(patch as never).eq("id", id);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["employees"] });
  };
  const add = async () => {
    const { error } = await supabase.from("employees").insert({ full_name: "New technician", color: "#0ea5e9" });
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["employees"] });
  };
  if (isLoading) return <Loading />;
  return (
    <Section title="Technicians" className="mt-2" actions={<Button size="sm" onClick={add}><Plus /> Add</Button>}>
      <p className="mb-2 text-xs text-muted-foreground">Technicians sign in with their Employee ID and password once their login is linked under Users & roles.</p>
      <table className="stack-table compact-table w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-2 font-medium">Color</th><th className="py-2 font-medium">Name</th><th className="py-2 font-medium">Employee ID</th><th className="py-2 font-medium">Initials</th><th className="py-2 font-medium">Phone</th><th className="py-2 font-medium">Skills (comma separated)</th><th className="py-2 font-medium">Active</th><th /></tr></thead>
        <tbody>
          {emps?.map((e) => (
            <tr key={e.id} className="border-t">
              <td className="py-2 pr-2" data-label="Board color"><Swatches label={`Board color for ${e.full_name}`} value={e.color} onChange={(c) => upd(e.id, { color: c })} className="md:w-[8.5rem]" /></td>
              <td className="py-2 pr-2" data-label="Name"><Input aria-label="Name" defaultValue={e.full_name} onBlur={(ev) => ev.target.value !== e.full_name && upd(e.id, { full_name: ev.target.value })} className="h-8" /></td>
              <td className="w-28 py-2 pr-2" data-label="Employee ID"><Input defaultValue={e.employee_code ?? ""} aria-label="Employee ID" onBlur={(ev) => ev.target.value !== (e.employee_code ?? "") && upd(e.id, { employee_code: ev.target.value.trim() || null })} className="h-8 font-mono" /></td>
              <td className="w-20 py-2 pr-2" data-label="Initials"><Input defaultValue={e.initials ?? ""} aria-label="Initials" maxLength={4} onBlur={(ev) => upd(e.id, { initials: ev.target.value.trim().toUpperCase() || null })} className="h-8 uppercase" /></td>
              <td className="py-2 pr-2" data-label="Phone"><Input aria-label="Phone" type="tel" defaultValue={e.phone ?? ""} onBlur={(ev) => upd(e.id, { phone: ev.target.value || null })} className="h-8" /></td>
              <td className="py-2 pr-2" data-label="Skills (comma separated)"><Input aria-label="Skills" defaultValue={e.skills.join(", ")} onBlur={(ev) => upd(e.id, { skills: ev.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} className="h-8" /></td>
              <td className="py-2" data-label="Active"><input type="checkbox" checked={e.active} onChange={() => upd(e.id, { active: !e.active })} aria-label="Active" /></td>
              <td className="py-2 text-right">{e.is_demo ? <DemoTag /> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function GroupsTab() {
  const qc = useQueryClient();
  const { data: groups, isLoading } = useJobGroups();
  const [selId, setSelId] = useState<string | null>(null);
  const sel = groups?.find((g) => g.id === (selId ?? groups[0]?.id));
  const add = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("job_groups").insert({ name: "New job group" }).select("id").single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: (id) => {
      qc.invalidateQueries({ queryKey: ["job_groups"] });
      setSelId(id);
    },
  });
  if (isLoading) return <Loading />;
  return (
    <div className="mt-2 grid gap-4 lg:grid-cols-4">
      <div className="space-y-1">
        {groups?.map((g) => (
          <button key={g.id} onClick={() => setSelId(g.id)} className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm ${sel?.id === g.id ? "bg-foreground text-background" : "hover:bg-muted"}`}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: g.color }} />{g.name}
          </button>
        ))}
        <Button size="sm" variant="outline" className="w-full" onClick={() => add.mutate()}><Plus /> New group</Button>
      </div>
      {sel && <GroupEditor key={sel.id} group={sel} />}
    </div>
  );
}

const GROUP_COLORS = ["#DC2626", "#EA580C", "#CA8A04", "#16A34A", "#0D9488", "#0891B2", "#2563EB", "#7C3AED", "#C026D3", "#64748B"];
type Group = NonNullable<ReturnType<typeof useJobGroups>["data"]>[number];
function GroupEditor({ group }: { group: Group }) {
  const qc = useQueryClient();
  const [g, setG] = useState(group);
  const [lines, setLines] = useState(group.job_group_line_items);
  const save = async () => {
    const { job_group_line_items: _l, id, created_at: _c, updated_at: _u, ...rest } = g;
    const { error } = await supabase.from("job_groups").update(rest).eq("id", id);
    if (error) { toast.error(error.message); return; }
    await supabase.from("job_group_line_items").delete().eq("job_group_id", id);
    if (lines.length) await supabase.from("job_group_line_items").insert(lines.map(({ id: _i, ...l }) => ({ ...l, job_group_id: id })));
    toast.success("Job group saved");
    qc.invalidateQueries({ queryKey: ["job_groups"] });
  };
  return (
    <Section title="Template" className="lg:col-span-3" actions={<Button size="sm" onClick={save}>Save</Button>}>
      <div className="grid gap-3 sm:grid-cols-4">
        <div className="space-y-1 sm:col-span-2"><Label>Name</Label><Input value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} /></div>
        <div className="space-y-1"><Label>Color</Label><div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Color">{GROUP_COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={g.color === c} aria-label={c} onClick={() => setG({ ...g, color: c })} className={`h-8 w-8 rounded-md border-2 ${g.color === c ? "border-foreground" : "border-transparent"}`} style={{ background: c }} />)}</div></div>
        <div className="flex items-end pb-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={g.active} onChange={(e) => setG({ ...g, active: e.target.checked })} />Active</label></div>
        <div className="space-y-1"><Label>Default duration (min)</Label><Input type="number" step={15} value={g.default_duration_min} onChange={(e) => setG({ ...g, default_duration_min: Number(e.target.value) })} /></div>
        <div className="space-y-1"><Label>Default priority</Label><select value={g.default_priority} onChange={(e) => setG({ ...g, default_priority: e.target.value as WoPriority })} className="h-9 w-full rounded-md border bg-background px-2 text-sm capitalize">{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></div>
      </div>
      <div className="mt-3 space-y-1"><Label>Default description</Label><Textarea rows={2} value={g.default_description ?? ""} onChange={(e) => setG({ ...g, default_description: e.target.value })} /></div>
      <div className="mt-3 space-y-1"><Label>Default technician instructions</Label><Textarea rows={3} value={g.default_instructions ?? ""} onChange={(e) => setG({ ...g, default_instructions: e.target.value })} /></div>
      <div className="mt-3 space-y-1"><Label>Checklist (one item per line)</Label><Textarea rows={5} value={g.default_checklist.join("\n")} onChange={(e) => setG({ ...g, default_checklist: e.target.value.split("\n").map((s) => s.trimStart()).filter((s, i, a) => s || i === a.length - 1) })} /></div>
      <fieldset className="mt-3">
        <legend className="text-sm font-medium">Required before the technician can check out</legend>
        <div className="mt-1 grid gap-1 sm:grid-cols-2">
          {REQUIRED_FIELD_OPTIONS.map((o) => (
            <label key={o.key} className="flex min-h-9 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={g.required_fields.includes(o.key)} onChange={(e) => setG({ ...g, required_fields: e.target.checked ? [...g.required_fields, o.key] : g.required_fields.filter((k) => k !== o.key) })} />{o.label}</label>
          ))}
        </div>
      </fieldset>
      <div className="mt-3">
        <Label>Default line items</Label>
        <table className="stack-table mt-1 w-full text-sm">
          <tbody>
            {lines.map((l, i) => (
              <tr key={i}>
                <td className="py-1 pr-2" data-label="Description"><Input aria-label="Description" value={l.description} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} className="h-8" /></td>
                <td className="w-36 py-1 pr-2" data-label="Type"><select aria-label="Type" value={l.line_type} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, line_type: e.target.value as LineType } : x)))} className="h-8 w-full rounded-md border bg-background px-2">{Object.entries(LINE_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                <td className="w-20 py-1 pr-2" data-label="Qty"><Input type="number" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) } : x)))} className="h-8" aria-label="Qty" /></td>
                <td className="w-28 py-1 pr-2" data-label="Unit price"><Input type="number" step="0.01" value={l.unit_price} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, unit_price: Number(e.target.value) } : x)))} className="h-8" aria-label="Unit price" /></td>
                <td className="w-8 text-right"><button className="inline-flex min-h-11 items-center gap-1 px-1 text-sm text-muted-foreground md:min-h-0" aria-label="Remove" onClick={() => setLines(lines.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /><span className="md:hidden">Remove line</span></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <Button size="sm" variant="ghost" onClick={() => setLines([...lines, { id: crypto.randomUUID(), company_id: g.company_id, job_group_id: g.id, price_book_item_id: null, description: "", line_type: "labor", qty: 1, unit_price: 0 }])}><Plus /> Add line</Button>
      </div>
    </Section>
  );
}

function DemoTab() {
  const qc = useQueryClient();
  const clear = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("clear_demo_data");
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Demo data removed");
      qc.invalidateQueries();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Section title="Demo data" className="mt-2 max-w-xl">
      <p className="text-sm text-muted-foreground">Sample customers, technicians, job groups, price book items and work orders are marked <DemoTag />. Clear them before importing your real data. This cannot be undone.</p>
      <Button variant="destructive" className="mt-4" disabled={clear.isPending} onClick={() => confirm("Delete all demo data?") && clear.mutate()}>Clear all demo data</Button>
    </Section>
  );
}

function JobListsTab() {
  const statusOpts = STATUSES.map((v) => ({ value: v, label: STATUS_LABEL[v] }));
  return (
    <div className="mt-2 grid gap-4 xl:grid-cols-2">
      <ListEditor table="status_codes" title="Job status codes" hint="Short codes shown on schedules (e.g. O = open, ! = needs attention). Each maps to a workflow stage." cols={[{ key: "code", label: "Code", width: "70px" }, { key: "label", label: "Label" }, { key: "color", label: "Color", type: "color", width: "60px" }, { key: "maps_to", label: "Stage", type: "select", options: statusOpts, width: "140px" }, { key: "sort", label: "Order", type: "number", width: "70px" }]} defaults={{ code: "?", label: "New status", color: "#64748b", maps_to: "scheduled" }} />
      <ListEditor table="summaries" title="Summaries" cols={[{ key: "name", label: "Summary" }, { key: "sort", label: "Order", type: "number", width: "70px" }]} defaults={{ name: "NEW SUMMARY" }} />
      <ListEditor table="project_managers" title="Project managers" cols={[{ key: "name", label: "Name" }, { key: "email", label: "Email" }, { key: "sort", label: "Order", type: "number", width: "70px" }]} defaults={{ name: "New manager" }} />
      <ListEditor table="payment_references" title="Payment references" cols={[{ key: "name", label: "Reference" }, { key: "sort", label: "Order", type: "number", width: "70px" }]} defaults={{ name: "NEW REF" }} />
      <ListEditor table="assistant_roles" title="Tech assistant roles" cols={[{ key: "name", label: "Role" }, { key: "sort", label: "Order", type: "number", width: "70px" }]} defaults={{ name: "New role" }} />
      <ListEditor table="labor_types" title="Labor types" cols={[{ key: "name", label: "Labor type" }, { key: "sort", label: "Order", type: "number", width: "70px" }]} defaults={{ name: "New labor type" }} />
    </div>
  );
}

function PricingListsTab() {
  return (
    <div className="mt-2 grid gap-4 xl:grid-cols-2">
      <ListEditor table="price_levels" title="Price levels" hint="Assign a level to each customer (overridable per work order). Item prices per level are set in the price book." cols={[{ key: "name", label: "Name" }, { key: "is_default", label: "Default", type: "checkbox", width: "70px" }, { key: "sort", label: "Order", type: "number", width: "70px" }]} defaults={{ name: "New level" }} />
      <ListEditor table="tax_codes" title="Tax codes (Tax 1 / 2 / 3)" orderBy="code" hint="Rates as decimals, e.g. 0.0625 for 6.25%." cols={[{ key: "code", label: "Code", width: "80px" }, { key: "name", label: "Name" }, { key: "tax1_rate", label: "Tax 1", type: "number", width: "90px" }, { key: "tax2_rate", label: "Tax 2", type: "number", width: "90px" }, { key: "tax3_rate", label: "Tax 3", type: "number", width: "90px" }]} defaults={{ code: "NEW", name: "New tax code" }} />
    </div>
  );
}

function InventoryTab() {
  const { data: emps } = useEmployees();
  return (
    <div className="mt-2 max-w-3xl">
      <ListEditor table="inventory_locations" title="Inventory locations" orderBy="name" hint="Warehouses and trucks. Parts added to a job come off the assigned technician's truck (or the first warehouse)." cols={[{ key: "name", label: "Name" }, { key: "kind", label: "Kind", type: "select", options: [{ value: "warehouse", label: "Warehouse" }, { value: "truck", label: "Truck" }], width: "130px" }, { key: "employee_id", label: "Technician (trucks)", type: "select", options: [{ value: "", label: "—" }, ...(emps ?? []).map((e) => ({ value: e.id, label: e.full_name }))], width: "200px" }]} defaults={{ name: "New location", kind: "truck" }} />
    </div>
  );
}
