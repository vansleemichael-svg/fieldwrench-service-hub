import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FileText, MapPin, Phone } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { logActivity, useEmployees, useJobGroups, woDetailQuery, type WoDetail } from "@/lib/data";
import { useMe, useSettings } from "@/lib/auth";
import { fmtDateTime, fmtMoney, fullAddress, lineTotals, PRIORITIES, STATUSES, STATUS_LABEL, type WoPriority, type WoStatus } from "@/lib/format";
import { removeWoFiles, useSignedUrls } from "@/lib/media";
import { ConfirmDelete, DemoTag, ErrorState, Field, Loading, PageHeader, Section, StatusBadge, StatusCodeBadge } from "@/components/fw/common";
import { JobWorkspace } from "@/components/fw/job/JobWorkspace";
import { useLookups } from "@/lib/lookups";
import { jobNo } from "@/lib/pricing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requireWritten } from "@/lib/writeSafety";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_office/work-orders/$id")({
  loader: async ({ context, params }) => { await context.queryClient.ensureQueryData(woDetailQuery(params.id)); },
  errorComponent: ({ error }) => <ErrorState error={error} />,
  notFoundComponent: () => <ErrorState error={new Error("Job not found or not assigned to you")} />,
  head: () => ({ meta: [{ title: "Work order — FieldWrench Pro" }, { name: "description", content: "FieldWrench Pro service work order, equipment and completion details." }, { property: "og:title", content: "Work order — FieldWrench Pro" }, { property: "og:description", content: "Service work order, equipment and completion details." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: WorkOrderPage,
});

function WorkOrderPage() {
  const { id } = Route.useParams();
  const q = useSuspenseQuery(woDetailQuery(id));
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} />;
  if (!q.data) return <ErrorState error={new Error("Work order not found")} />;
  return <Detail wo={q.data} />;
}

function Detail({ wo }: { wo: WoDetail }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const { data: lk } = useLookups();
  const del = useMutation({
    mutationFn: async () => {
      await removeWoFiles(wo.id);
      const { error } = await supabase.rpc("delete_work_order", { _wo: wo.id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`Deleted work order ${wo.number}`);
      qc.invalidateQueries({ queryKey: ["wo-list"] });
      navigate({ to: "/work-orders" });
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["wo", wo.id] });
    qc.invalidateQueries({ queryKey: ["activity", wo.id] });
  };
  const patch = useMutation({
    mutationFn: async (p: Partial<WoDetail>) => {
      const { customers: _c, locations: _l, job_groups: _g, work_order_assignments: _a, work_order_equipment: _e, work_order_line_items: _li, work_order_photos: _p, invoices: _i, ...rest } = p as WoDetail;
      const { error } = await supabase.from("work_orders").update(rest).eq("id", wo.id);
      if (error) throw error;
    },
    onSuccess: refresh,
    onError: (e) => toast.error((e as Error).message),
  });

  const invoice = useMutation({
    mutationFn: async () => {
      const t = lineTotals(wo.work_order_line_items, Number(settings?.tax_rate ?? 0));
      const { error } = await supabase.from("invoices").insert({ work_order_id: wo.id, customer_id: wo.customer_id, subtotal: t.subtotal, tax: t.tax, total: t.total, status: "draft" });
      if (error) throw error;
      await supabase.from("work_orders").update({ status: "invoiced" }).eq("id", wo.id);
    },
    onSuccess: () => {
      toast.success("Invoice created");
      refresh();
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const checklist = (Array.isArray(wo.checklist) ? wo.checklist : []) as { label: string; done: boolean }[];
  const loc = wo.locations!;
  const cust = wo.customers!;

  return (
    <div>
      <PageHeader
        title={jobNo(wo.customers?.customer_number, wo.job_number)}
        subtitle={<span className="flex items-center gap-2">{wo.locations?.label ?? cust.name} · {wo.job_groups?.name ?? "No task group"} · {wo.doc_type.replace("_", " ")} · created {fmtDateTime(wo.created_at)} {wo.is_demo && <DemoTag />}</span>}
        actions={<span className="flex flex-wrap items-center gap-2"><StatusCodeBadge code={lk?.statusCodes.find((c) => c.id === wo.status_code_id)} title />{me?.can("delete_records") && <ConfirmDelete label={`work order ${wo.number}`} busy={del.isPending} onConfirm={() => del.mutate()} />}</span>}
      />
      <div className="grid gap-4 p-3 md:p-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-4 xl:col-span-2"><JobWorkspace wo={wo} mode="office" /></div>
        <div className="space-y-4">
          <Section title="Customer">
            <Link to="/customers/$id" params={{ id: cust.id }} className="font-medium text-primary hover:underline">{cust.name}</Link>
            {cust.company && <p className="text-sm text-muted-foreground">{cust.company}</p>}
            {cust.phone && <a href={`tel:${cust.phone}`} className="mt-2 flex items-center gap-1.5 text-sm"><Phone className="h-3.5 w-3.5" />{cust.phone}</a>}
            <p className="mt-2 flex items-start gap-1.5 text-sm"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />{fullAddress(loc)}</p>
            <dl className="mt-3 space-y-2">
              <Field label="Access notes">{loc.access_notes}</Field>
              <Field label="Pets">{loc.pets}</Field>
              <Link to="/sites/$id" params={{ id: loc.id }} className="text-sm text-primary hover:underline">Open site work history →</Link>
              {cust.notes && <Field label="Customer notes">{cust.notes}</Field>}
            </dl>
          </Section>
          <ScheduleCard wo={wo} />
          {wo.signature_path && <SignatureCard wo={wo} />}
          {wo.invoices.map((inv) => (
            <Section key={inv.id} title={`Invoice ${inv.number}`}>
              <dl className="tabular space-y-1 text-sm">
                <div className="flex justify-between"><dt className="text-muted-foreground">Status</dt><dd className="capitalize">{inv.status}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{fmtMoney(inv.subtotal)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Tax</dt><dd>{fmtMoney(inv.tax)}</dd></div>
                <div className="flex justify-between font-semibold"><dt>Total</dt><dd>{fmtMoney(inv.total)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">Paid</dt><dd>{fmtMoney(inv.amount_paid)}</dd></div>
              </dl>
              <p className="mt-2 text-xs text-muted-foreground">Record payments on the Payment tab.</p>
            </Section>
          ))}
        </div>
      </div>
    </div>
  );
}

function NoteBox({ workOrderId }: { workOrderId: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        await logActivity(workOrderId, text.trim());
        setText("");
        qc.invalidateQueries({ queryKey: ["activity", workOrderId] });
      }}
    >
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note…" maxLength={2000} />
      <Button type="submit" variant="outline">Add</Button>
    </form>
  );
}

function ScheduleCard({ wo }: { wo: WoDetail }) {
  const qc = useQueryClient();
  const { data: emps } = useEmployees();
  const start = wo.scheduled_start ? new Date(wo.scheduled_start) : null;
  const [date, setDate] = useState(wo.scheduled_date ?? "");
  const [time, setTime] = useState(start ? `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}` : "08:00");
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["wo", wo.id] });
    qc.invalidateQueries({ queryKey: ["activity", wo.id] });
  };
  const assigned = new Map(wo.work_order_assignments.map((a) => [a.employee_id, a]));

  async function saveSchedule() {
    const s = date ? new Date(`${date}T${time}`) : null;
    const { error } = await supabase.from("work_orders").update({
      scheduled_date: date || null,
      scheduled_start: s?.toISOString() ?? null,
      scheduled_end: s ? new Date(s.getTime() + wo.duration_min * 60000).toISOString() : null,
      status: !date ? "unscheduled" : wo.status === "unscheduled" ? "scheduled" : wo.status,
    }).eq("id", wo.id).select("id").single();
    if (error) { toast.error(error.message); return; }
    toast.success("Schedule saved");
    refresh();
  }
  async function toggleTech(empId: string) {
    const a = assigned.get(empId);
    try { requireWritten(a ? await supabase.from("work_order_assignments").delete().eq("id", a.id).select("id").single() : await supabase.from("work_order_assignments").insert({ work_order_id: wo.id, employee_id: empId, is_lead: assigned.size === 0 }).select("id").single()); } catch (e) { toast.error((e as Error).message); }
    refresh();
  }
  async function makeLead(empId: string) {
    await supabase.from("work_order_assignments").update({ is_lead: false }).eq("work_order_id", wo.id);
    await supabase.from("work_order_assignments").update({ is_lead: true }).eq("work_order_id", wo.id).eq("employee_id", empId);
    refresh();
  }

  return (
    <Section title="Schedule & technicians">
      <div className="grid grid-cols-2 gap-2">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
        <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Start time" />
      </div>
      <Button size="sm" variant="outline" className="mt-2 w-full" onClick={saveSchedule}>Save schedule</Button>
      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <StatusBadge status={wo.status} />
        {wo.completed_at && <span>Completed {fmtDateTime(wo.completed_at)}</span>}
      </div>
      <ul className="mt-3 space-y-1.5">
        {emps?.filter((e) => e.active || assigned.has(e.id)).map((e) => {
          const a = assigned.get(e.id);
          return (
            <li key={e.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" id={`as-${e.id}`} checked={!!a} onChange={() => toggleTech(e.id)} />
              <label htmlFor={`as-${e.id}`} className="flex flex-1 items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: e.color }} />{e.full_name}</label>
              {a && <button onClick={() => makeLead(e.id)} className={cn("rounded px-1.5 text-xs", a.is_lead ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>lead</button>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function SignatureCard({ wo }: { wo: WoDetail }) {
  const { data } = useSignedUrls([wo.signature_path!]);
  return (
    <Section title="Customer signature">
      {data?.[wo.signature_path!] && <img src={data[wo.signature_path!]} alt="Customer signature" className="h-24 w-full rounded border bg-card object-contain" />}
      <p className="mt-1 text-xs text-muted-foreground">{wo.signed_by} · {fmtDateTime(wo.signed_at)}</p>
    </Section>
  );
}
