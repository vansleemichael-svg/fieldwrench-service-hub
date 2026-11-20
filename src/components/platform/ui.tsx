import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { MoreHorizontal } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { platformCreateCompany, platformInviteOwner } from "@/lib/platform.functions";
import { initials } from "@/lib/platformActivity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type Company = {
  id: string; name: string; slug: string | null; plan: string; status: string; is_demo: boolean;
  created_at: string; user_count: number; wo_count: number; last_activity: string | null; open_invites: number;
};

export const companiesQuery = {
  queryKey: ["platform", "companies"],
  queryFn: async (): Promise<Company[]> => {
    const { data, error } = await supabase.rpc("platform_companies");
    if (error) throw error;
    return (data ?? []) as Company[];
  },
};
export const useCompanies = () => useQuery(companiesQuery);
export const activateUrl = () => `${window.location.origin}/activate`;

/* ---------- type scale + layout primitives ---------- */
export function PageTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-bold tracking-tight">{children}</h1>
      {actions}
    </div>
  );
}
export function Card({ title, actions, children, className }: { title?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border bg-card p-4 text-card-foreground", className)}>
      {title && <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">{title}</h2>{actions}</div>}
      {children}
    </section>
  );
}
export function SkeletonRows({ n = 5 }: { n?: number }) {
  return <div className="space-y-2" aria-label="Loading">{Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>;
}
export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="grid place-items-center gap-2 py-10 text-center">
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>}
      {action}
    </div>
  );
}

const STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: "Active", cls: "bg-success/15 text-success border-success/30" },
  suspended: { label: "Paused", cls: "bg-warning/20 text-foreground border-warning/50" },
  archived: { label: "Archived", cls: "bg-muted text-muted-foreground border-border" },
};
export function CompanyStatus({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, cls: "bg-muted text-muted-foreground border-border" };
  return <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium", s.cls)}>{s.label}</span>;
}
export function CompanyAvatar({ name, className }: { name: string; className?: string }) {
  return <span aria-hidden className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-md bg-rail text-xs font-bold text-rail-foreground", className)}>{initials(name)}</span>;
}

export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const w = 120, h = 28, span = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - ((v - min) / span) * (h - 2) - 1}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn("h-7 w-full text-primary", className)} aria-hidden>
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ---------- dialogs ---------- */

/** Requires typing the company name and a reason (pause, archive, reactivate). */
export function StatusDialog({ company, status, open, onOpenChange }: { company: Company; status: "suspended" | "archived" | "active"; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const verb = status === "suspended" ? "Pause" : status === "archived" ? "Archive" : "Reactivate";
  const needsName = status !== "active";
  const ok = (!needsName || typed.trim() === company.name) && reason.trim().length >= 3;
  const submit = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("platform_set_status", { _company: company.id, _status: status, _reason: reason.trim() });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`${company.name}: ${verb.toLowerCase()}d`);
    onOpenChange(false); setTyped(""); setReason("");
    qc.invalidateQueries({ queryKey: ["platform"] });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{verb} {company.name}?</DialogTitle>
          <DialogDescription>
            {status === "suspended" && "Everyone in this company is signed out of their workspace until you reactivate it. No data is removed."}
            {status === "archived" && "The company is hidden and locked. Nothing is deleted — you can reactivate it later."}
            {status === "active" && "Everyone in this company can sign in again."}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ok) submit(); }}>
          {needsName && (
            <div className="space-y-1.5">
              <Label htmlFor="typed">Type <span className="font-semibold">{company.name}</span> to confirm</Label>
              <Input id="typed" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" className="h-11" />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="reason">Reason (saved in the activity log)</Label>
            <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="min-h-11" variant={status === "active" ? "default" : "destructive"} disabled={!ok || busy}>{busy ? "Working…" : verb}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Act-as entry: reason required, 60-minute limit. */
export function EnterDialog({ company, open, onOpenChange }: { company: Company; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    const { error } = await supabase.rpc("platform_enter", { _company: company.id, _reason: reason.trim() });
    if (error) { toast.error(error.message); setBusy(false); return; }
    qc.clear();
    await navigate({ to: "/dispatch" });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enter {company.name}</DialogTitle>
          <DialogDescription>You'll work as an Owner. Every action is logged, and the visit ends after 60 minutes.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (reason.trim().length >= 3) submit(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="enter-reason">Reason</Label>
            <Textarea id="enter-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Support request from the Owner" maxLength={500} rows={2} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" className="min-h-11" disabled={reason.trim().length < 3 || busy}>{busy ? "Entering…" : "Enter workspace"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function InviteDialog({ company, open, onOpenChange }: { company: Company; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const invite = useServerFn(platformInviteOwner);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>Invite an Owner to {company.name}</DialogTitle><DialogDescription>They get an email to set their password.</DialogDescription></DialogHeader>
        <form className="space-y-3" onSubmit={async (ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          setBusy(true);
          try {
            await invite({ data: { companyId: company.id, ownerName: String(fd.get("name")), ownerEmail: String(fd.get("email")), redirectTo: activateUrl() } });
            toast.success("Invite sent"); onOpenChange(false); qc.invalidateQueries({ queryKey: ["platform"] });
          } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
        }}>
          <div className="space-y-1.5"><Label htmlFor="inv-name">Full name</Label><Input id="inv-name" name="name" required maxLength={100} className="h-11" /></div>
          <div className="space-y-1.5"><Label htmlFor="inv-email">Email</Label><Input id="inv-email" name="email" type="email" required maxLength={255} className="h-11" /></div>
          <DialogFooter><Button type="submit" className="min-h-11" disabled={busy}>{busy ? "Sending…" : "Send invite"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function NewCompanyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const create = useServerFn(platformCreateCompany);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader><DialogTitle>New company</DialogTitle><DialogDescription>New companies start empty. The first Owner gets an email to set their password.</DialogDescription></DialogHeader>
        <form className="space-y-3" onSubmit={async (ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          setBusy(true);
          try {
            await create({ data: { name: String(fd.get("company")), ownerName: String(fd.get("ownerName")), ownerEmail: String(fd.get("ownerEmail")), redirectTo: activateUrl() } });
            toast.success("Company created and invite sent"); onOpenChange(false); qc.invalidateQueries({ queryKey: ["platform"] });
          } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
        }}>
          <div className="space-y-1.5"><Label htmlFor="nc-company">Company name</Label><Input id="nc-company" name="company" required maxLength={120} className="h-11" /></div>
          <div className="space-y-1.5"><Label htmlFor="nc-owner">First Owner's name</Label><Input id="nc-owner" name="ownerName" required maxLength={100} className="h-11" /></div>
          <div className="space-y-1.5"><Label htmlFor="nc-email">First Owner's email</Label><Input id="nc-email" name="ownerEmail" type="email" required maxLength={255} className="h-11" /></div>
          <DialogFooter><Button type="submit" className="min-h-11" disabled={busy}>{busy ? "Creating…" : "Create and send invite"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "⋯" menu with Enter / Invite / Pause / Reactivate, plus the dialogs it opens. */
export function CompanyMenu({ company }: { company: Company }) {
  const [dlg, setDlg] = useState<null | "enter" | "invite" | "suspended" | "active">(null);
  const archived = company.status === "archived";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={`Actions for ${company.name}`} onClick={(e) => e.stopPropagation()} className="grid h-11 w-11 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
            <MoreHorizontal className="h-5 w-5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          {!archived && company.status === "active" && <DropdownMenuItem className="min-h-11" onSelect={() => setDlg("enter")}>Enter workspace</DropdownMenuItem>}
          {!archived && <DropdownMenuItem className="min-h-11" onSelect={() => setDlg("invite")}>Invite Owner</DropdownMenuItem>}
          <DropdownMenuSeparator />
          {company.status === "active"
            ? <DropdownMenuItem className="min-h-11 text-destructive" onSelect={() => setDlg("suspended")}>Pause company</DropdownMenuItem>
            : <DropdownMenuItem className="min-h-11" onSelect={() => setDlg("active")}>Reactivate</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      <EnterDialog company={company} open={dlg === "enter"} onOpenChange={(o) => setDlg(o ? "enter" : null)} />
      <InviteDialog company={company} open={dlg === "invite"} onOpenChange={(o) => setDlg(o ? "invite" : null)} />
      <StatusDialog company={company} status="suspended" open={dlg === "suspended"} onOpenChange={(o) => setDlg(o ? "suspended" : null)} />
      <StatusDialog company={company} status="active" open={dlg === "active"} onOpenChange={(o) => setDlg(o ? "active" : null)} />
    </>
  );
}
