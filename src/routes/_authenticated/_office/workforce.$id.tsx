import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { requirePermission, useMe } from "@/lib/auth";
import { previewCan, useRolePreview } from "@/lib/rolePreview";
import { fmtDateTime, fmtMoney } from "@/lib/format";
import { payQuery, useArchiveWorker, useSetPay, workerAuditQuery, workerQuery, workersQuery, dispatchEmployeesQuery, type Worker } from "@/lib/workers";
import { currentPay, PAY_LABEL, PAY_TYPES, paySchema, TRADE_LABEL, TYPE_LABEL, needsDispatchLink } from "@/lib/workerRules";
import { EmptyState, Field, PageHeader, Section } from "@/components/fw/common";
import { WorkerForm } from "@/components/fw/workforce/WorkerForm";
import { UnlinkedBadge, WorkerStatusBadge } from "@/components/fw/workforce/WorkerBadges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_office/workforce/$id")({
  beforeLoad: requirePermission("view_workers", "manage_workers"),
  loader: async ({ context, params }) => {
    const w = await context.queryClient.ensureQueryData(workerQuery(params.id));
    if (!w) throw notFound();
    return { name: w.full_name };
  },
  head: ({ loaderData }) => ({ meta: [
    { title: `${loaderData?.name ?? "Worker"} — Workforce — FieldWrench Pro` },
    { name: "description", content: "Worker profile, pay history and HR activity." },
    { property: "og:title", content: "Worker profile — FieldWrench Pro" },
    { property: "og:description", content: "Worker profile." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  errorComponent: ({ error }) => <div role="alert" className="p-4 text-sm text-destructive">{(error as Error).message}</div>,
  notFoundComponent: () => <EmptyState title="Worker not found" action={<Link to="/workforce" className="underline">Back to workforce</Link>} />,
  component: Profile,
});

type Tab = "overview" | "pay" | "activity";
const today = () => new Date().toLocaleDateString("en-CA");

function Profile() {
  const { id } = Route.useParams();
  const { data: w } = useSuspenseQuery(workerQuery(id));
  const { data: me } = useMe();
  const [tab, setTab] = useState<Tab>("overview");
  const [editing, setEditing] = useState(false);
  const preview = useRolePreview();
  if (!w) return null;
  const canManage = !!me && previewCan(me.can, preview, "manage_workers");
  const canPay = !!me && previewCan(me.can, preview, "view_compensation") && !me.acting;
  const tabs: Tab[] = ["overview", ...(canPay ? (["pay"] as const) : []), ...(canManage ? (["activity"] as const) : [])];
  return (
    <div>
      <Link to="/workforce" className="text-sm text-muted-foreground hover:underline">← Workforce</Link>
      <PageHeader title={w.full_name} subtitle={<span className="flex flex-wrap items-center gap-2">{TYPE_LABEL[w.worker_type]} <WorkerStatusBadge status={w.status} />{w.archived_at && <span className="text-xs">Archived</span>}{needsDispatchLink(w) && <UnlinkedBadge />}</span>}
        actions={canManage && <Button variant="outline" onClick={() => setEditing(true)}>Edit</Button>} />
      <div role="tablist" className="mb-3 flex gap-1 border-b text-sm">
        {tabs.map((t) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cn("min-h-11 border-b-2 px-3 md:min-h-9", tab === t ? "border-primary font-medium" : "border-transparent text-muted-foreground")}>{t === "pay" ? "Compensation" : t === "overview" ? "Overview" : "Activity"}</button>)}
      </div>
      {tab === "overview" && <Overview w={w} canManage={canManage} />}
      {tab === "pay" && canPay && <PayTab id={w.id} canEdit={!!me && previewCan(me.can, preview, "manage_compensation")} />}
      {tab === "activity" && canManage && <Activity id={w.id} />}
      <WorkerForm open={editing} onOpenChange={setEditing} worker={w} />
    </div>
  );
}

function Overview({ w, canManage }: { w: Worker; canManage: boolean }) {
  const { data: workers } = useQuery(workersQuery);
  const { data: emps } = useQuery(dispatchEmployeesQuery);
  const sup = workers?.find((x) => x.id === w.supervisor_id);
  const emp = emps?.find((e) => e.id === w.employee_id);
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <Section title="Details"><dl className="grid grid-cols-2 gap-3">
        <Field label="Phone">{w.phone}</Field><Field label="Email">{w.email && <span className="break-all">{w.email}</span>}</Field>
        <Field label="Trades">{w.trades.map((t) => TRADE_LABEL[t as keyof typeof TRADE_LABEL] ?? t).join(", ")}</Field><Field label="Home shop">{w.home_shop}</Field>
        <Field label="Hire date">{w.hire_date}</Field><Field label="End date">{w.termination_date}</Field>
        <Field label="Supervisor">{sup && <Link to="/workforce/$id" params={{ id: sup.id }} className="underline">{sup.full_name}</Link>}</Field>
        <Field label="Dispatch employee">{emp?.full_name}</Field>
      </dl></Section>
      <Section title="Emergency & payroll"><dl className="grid grid-cols-2 gap-3">
        <Field label="Emergency contact">{w.emergency_contact_name}</Field><Field label="Emergency phone">{w.emergency_contact_phone}</Field>
        <Field label="Payroll reference">{w.payroll_ref}</Field>
      </dl></Section>
      {canManage && <ArchiveBox w={w} />}
    </div>
  );
}

function ArchiveBox({ w }: { w: Worker }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const arch = useArchiveWorker();
  const archived = !!w.archived_at;
  const go = () => arch.mutate({ id: w.id, archived: !archived, reason: reason.trim() }, {
    onSuccess: () => { toast.success(archived ? "Worker restored" : "Worker archived"); setOpen(false); setReason(""); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Section title={archived ? "Restore" : "Archive"} className="md:col-span-2">
      {!open ? <Button variant="outline" onClick={() => setOpen(true)}>{archived ? "Restore worker…" : "Archive worker…"}</Button> : (
        <div className="flex flex-col gap-2 md:flex-row">
          <Input autoFocus placeholder="Reason (required)" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          <Button variant={archived ? "default" : "destructive"} disabled={!reason.trim() || arch.isPending} onClick={go}>{archived ? "Restore" : "Archive"}</Button>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">Workers are never deleted. Archived workers are hidden from the directory and kept for history.</p>
    </Section>
  );
}

function PayTab({ id, canEdit }: { id: string; canEdit: boolean }) {
  const q = useQuery(payQuery(id));
  const setPay = useSetPay(id);
  const [f, setF] = useState({ pay_type: "hourly", base_rate: "", effective_date: today(), reason: "", pay_notes: "" });
  const [err, setErr] = useState("");
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (q.error) return <p className="text-sm text-destructive">{(q.error as Error).message}</p>;
  const rows = q.data ?? [];
  const cur = currentPay(rows, today());
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = paySchema.safeParse(f);
    if (!r.success) { setErr(r.error.issues[0]?.message ?? "Check the form"); return; }
    setErr("");
    setPay.mutate(f as never, { onSuccess: () => { toast.success("Pay change recorded"); setF((p) => ({ ...p, base_rate: "", reason: "", pay_notes: "" })); }, onError: (e) => toast.error((e as Error).message) });
  };
  return (
    <div className="space-y-3">
      <Section title="Current pay">{cur ? <p className="text-sm"><span className="text-lg font-semibold">{fmtMoney(Number(cur.base_rate))}</span> {PAY_LABEL[cur.pay_type]} · since {cur.effective_date}</p> : <p className="text-sm text-muted-foreground">No pay on file.</p>}
        <p className="mt-1 text-xs text-muted-foreground">Each time you open this tab it's recorded in the HR activity log.</p></Section>
      {canEdit && <Section title="Record a pay change"><form onSubmit={submit} className="grid grid-cols-2 gap-2 text-sm md:grid-cols-5">
        <select aria-label="Pay type" className="h-9 rounded-md border bg-background px-2" value={f.pay_type} onChange={(e) => setF({ ...f, pay_type: e.target.value })}>{PAY_TYPES.map((p) => <option key={p} value={p}>{PAY_LABEL[p]}</option>)}</select>
        <Input aria-label="Rate" inputMode="decimal" placeholder="Rate" value={f.base_rate} onChange={(e) => setF({ ...f, base_rate: e.target.value })} />
        <Input aria-label="Effective date" type="date" value={f.effective_date} onChange={(e) => setF({ ...f, effective_date: e.target.value })} />
        <Input aria-label="Reason" placeholder="Reason (required)" maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
        <Button type="submit" disabled={setPay.isPending}>Save</Button>
        <Input aria-label="Notes" placeholder="Notes (optional)" maxLength={500} className="col-span-2 md:col-span-5" value={f.pay_notes} onChange={(e) => setF({ ...f, pay_notes: e.target.value })} />
        {err && <p className="col-span-2 text-xs text-destructive md:col-span-5">{err}</p>}
        <p className="col-span-2 text-xs text-muted-foreground md:col-span-5">Pay history can't be edited or deleted; each change adds a new dated entry.</p>
      </form></Section>}
      <Section title="History">{rows.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
        <table className="w-full text-sm"><thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1 font-medium">Effective</th><th className="font-medium">Type</th><th className="font-medium">Rate</th><th className="font-medium">Reason</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id} className="border-t"><td className="py-1.5">{r.effective_date}</td><td>{PAY_LABEL[r.pay_type]}</td><td>{fmtMoney(Number(r.base_rate))}</td><td className="text-muted-foreground">{r.reason}</td></tr>)}</tbody></table>
      )}</Section>
    </div>
  );
}

const ACTION_LABEL: Record<string, string> = { create: "Created", update: "Updated", archive: "Archived", view: "Viewed pay" };
function Activity({ id }: { id: string }) {
  const q = useQuery(workerAuditQuery(id));
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const rows = q.data ?? [];
  if (!rows.length) return <EmptyState title="No activity yet" />;
  return (
    <ol className="space-y-2">{rows.map((r) => {
      const changes = r.action === "update" && r.changed_fields && typeof r.changed_fields === "object" ? Object.entries(r.changed_fields as Record<string, { old: unknown; new: unknown }>) : [];
      return (
        <li key={r.id} className="rounded-md border bg-card p-2.5 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><span className="font-medium">{r.table_name === "worker_compensation" && r.action === "create" ? "Pay change" : ACTION_LABEL[r.action] ?? r.action}</span><span className="text-xs text-muted-foreground">{fmtDateTime(r.created_at)}</span></div>
          {changes.length > 0 && <ul className="mt-1 text-xs text-muted-foreground">{changes.map(([k, v]) => <li key={k} className="break-words">{k.replace(/_/g, " ")}: {String(v?.old ?? "—")} → {String(v?.new ?? "—")}</li>)}</ul>}
          {r.reason && <p className="mt-1 text-xs">Reason: {r.reason}</p>}
        </li>
      );
    })}</ol>
  );
}
