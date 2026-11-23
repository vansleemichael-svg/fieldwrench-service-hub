import { Suspense, useState } from "react";
import { useMutation, useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Clock, Copy, Paperclip, Printer } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { PinnedTabsList, pinnedTrigger } from "@/components/fw/PinnedTabs";
import { Loading, More } from "@/components/fw/common";
import { useMe, useSettings } from "@/lib/auth";
import { MoneyRequest } from "./MoneyRequest";
import { logActivity, useEmployees, woPaymentsQuery, type WoDetail } from "@/lib/data";
import { useLookups, type Lookups } from "@/lib/lookups";
import { amountDue, equipmentLine, jobNo, stampPrefix } from "@/lib/pricing";
import { fmtDateTime, fmtMoney, fmtTime, lineTotals } from "@/lib/format";
import { rid, uploadMedia, useSignedUrls } from "@/lib/media";
import { ActivityLog } from "@/components/fw/History";
import { PhotoGallery, PhotoUploader } from "@/components/fw/Photos";
import { SignaturePad } from "@/components/fw/SignaturePad";
import { TimeMaterial } from "./TimeMaterial";
import { SiteHistory } from "./SiteHistory";
import { EquipmentTab } from "./EquipmentTab";
import { minutesBetween } from "@/lib/checkout";
import { cn } from "@/lib/utils";
import { useUnassignJob } from "@/lib/dispatch";
import { requireWritten } from "@/lib/writeSafety";
import { useLocalDraft } from "@/lib/useLocalDraft";
import { refreshWoSummary } from "@/lib/woSummary.functions";
import { AiSummaryPanel } from "./AiSummaryPanel";

import { EquipmentCategoryTabs, useEquipmentCategory } from "@/components/fw/EquipmentCategories";
import { EQUIPMENT_CATEGORY_LABEL, filterEquipment } from "@/lib/equipmentCategories";

type Mode = "office" | "tech";
const sel = "h-10 w-full rounded-md border bg-background px-2 text-sm disabled:opacity-70";

function useWoPatch(wo: WoDetail) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: Record<string, unknown>) => {
      requireWritten(await supabase.from("work_orders").update(p as never).eq("id", wo.id).select("id").single());
    },
    onSuccess: (_d, p) => {
      if (["description", "title", "tech_instructions"].some((k) => k in p)) {
        void refreshWoSummary({ data: { id: wo.id } }).then(() => { qc.invalidateQueries({ queryKey: ["wo", wo.id] }); qc.invalidateQueries({ queryKey: ["tech-sched"] }); }).catch(() => undefined);
      }
      qc.invalidateQueries({ queryKey: ["wo", wo.id] });
      qc.invalidateQueries({ queryKey: ["activity", wo.id] });
      qc.invalidateQueries({ queryKey: ["tech-sched"] });
      qc.invalidateQueries({ queryKey: ["board"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });
}

const TIMES = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);
const hhmm = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(Math.floor(d.getMinutes() / 15) * 15).padStart(2, "0")}`;
};
const label12 = (t: string) => { const [h, m] = t.split(":").map(Number); return `${(h! % 12) || 12}:${String(m).padStart(2, "0")} ${h! >= 12 ? "PM" : "AM"}`; };

export function JobWorkspace({ wo, mode, tab: tabProp, onTab, wrapExtra, timeExtra }: { wo: WoDetail; mode: Mode; tab?: string; onTab?: (t: string) => void; wrapExtra?: React.ReactNode; timeExtra?: React.ReactNode }) {
  const [tabState, setTabState] = useState("job");
  const tab = tabProp ?? tabState;
  const setTab = onTab ?? setTabState;
  const closed = wo.status === "invoiced" || wo.status === "cancelled";
  const eqCount = wo.work_order_equipment.length;
  const TABS: [string, string][] = mode === "tech" ? [["job", "Job"], ["details", "Job details / Customer"], ["eq", `Equipment${eqCount ? ` (${eqCount})` : ""}`], ["history", "Equipment history"], ["notes", "Notes / History"]] : [["job", "Job"], ["eq", `Equipment${eqCount ? ` (${eqCount})` : ""}`], ["tm", "Parts & labor"], ["photos", `Photos${wo.work_order_photos.length ? ` (${wo.work_order_photos.length})` : ""}`], ["history", "History"], ["wrap", "Wrap-up"]];
  return (
    <Tabs value={tab} onValueChange={setTab} className="min-w-0">
      <PinnedTabsList label="Job sections" className="-mt-3 md:mt-0">
        {TABS.map(([k, l]) => <TabsTrigger key={k} value={k} className={pinnedTrigger}>{l}</TabsTrigger>)}
      </PinnedTabsList>
      <TabsContent value="job" className="space-y-4">
        {mode === "tech" ? <>
          {timeExtra}
          <WorkflowSection field="description" title="Job request"><JobRequest wo={wo} /></WorkflowSection>
          <WorkflowSection field="status_code" title="Job status"><TechStatus wo={wo} /></WorkflowSection>
          <WorkflowSection field="equipment" title="Equipment at this job"><EquipmentTab wo={wo} mode={mode} /></WorkflowSection>
          <WorkflowSection field="completion_notes" title="Work performed">{wrapExtra}</WorkflowSection>
          <WorkflowSection field="line_items" title="Labor & parts"><TimeMaterial wo={wo} readOnly={closed} large /></WorkflowSection>
          <details className="rounded-lg border bg-card"><summary className="flex min-h-12 cursor-pointer list-none items-center px-4 text-sm font-semibold">Discount or refund</summary><div className="px-4 pb-3"><MoneyRequest wo={wo.id} invoices={wo.invoices.map((i) => ({ id: i.id, number: i.number }))} /></div></details>
          <WorkflowSection field="photo" title="Photos"><Attachments wo={wo} mode={mode} inline /></WorkflowSection>
          <Signature wo={wo} />
        </> : <>
        <JobInfo wo={wo} mode={mode} />
        <Checklist wo={wo} mode={mode} />
        <Notebook wo={wo} />
        <AssistantTechs wo={wo} lk={undefined} />
        <CustomerInfo wo={wo} mode={mode} />
        <MoreDetails wo={wo} mode={mode} />
        <JobActions wo={wo} mode={mode} />
        </>}
      </TabsContent>
      {mode === "tech" && <TabsContent value="details" className="space-y-3"><JobDetails wo={wo} /><CustomerInfo wo={wo} mode={mode} /><JobActions wo={wo} mode={mode} /></TabsContent>}
      {mode === "tech" && <TabsContent value="notes"><Notebook wo={wo} /></TabsContent>}
      <TabsContent value="eq"><Panel><EquipmentTab wo={wo} mode={mode} /></Panel></TabsContent>
      <TabsContent value="tm"><Panel><TimeMaterial wo={wo} readOnly={closed} large={mode === "tech"} /></Panel></TabsContent>
      <TabsContent value="photos"><Attachments wo={wo} mode={mode} /></TabsContent>
      <TabsContent value="history"><Panel><SiteHistory locationId={wo.location_id} customerId={wo.customer_id} linkTo={mode} excludeId={wo.id} /></Panel></TabsContent>
      <TabsContent value="wrap" className="space-y-4">
        {wrapExtra}
        <Signature wo={wo} />
        <Suspense fallback={<Loading />}><Payment wo={wo} /></Suspense>
      </TabsContent>
    </Tabs>
  );
}

function WorkflowSection({ field, title, children }: { field: string; title: string; children: React.ReactNode }) {
  return <section id={`finish-${field}`} tabIndex={-1} className="min-w-0 scroll-mt-36 space-y-2 border-b pb-3 focus:outline-none focus:ring-2 focus:ring-primary"><h2 className="text-sm font-semibold">{title}</h2>{children}</section>;
}
function JobRequest({ wo }: { wo: WoDetail }) {
  const patch = useWoPatch(wo);
  const [value, setValue, clear] = useLocalDraft(wo.id, "description", wo.description ?? "");
  return <><Textarea aria-label="Work description" rows={2} value={value} maxLength={20000} onChange={(e) => setValue(e.target.value)} onBlur={() => value !== (wo.description ?? "") && patch.mutate({ description: value }, { onSuccess: clear })} />{wo.tech_instructions && <p className="whitespace-pre-line border-l-2 border-primary pl-2 text-sm">{wo.tech_instructions}</p>}</>;
}
function TechStatus({ wo }: { wo: WoDetail }) {
  const { data: lookups } = useLookups();
  const patch = useWoPatch(wo);
  return <select aria-label="Job status" className={sel} value={wo.status_code_id ?? ""} onChange={(e) => patch.mutate({ status_code_id: e.target.value || null })}><option value="">—</option>{lookups?.statusCodes.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.label}</option>)}</select>;
}
function JobDetails({ wo }: { wo: WoDetail }) {
  return <div className="space-y-3 text-sm"><p className="whitespace-pre-line">{wo.description}</p>{wo.tech_instructions && <p className="whitespace-pre-line">{wo.tech_instructions}</p>}{wo.customers?.notes && <p className="whitespace-pre-line">{wo.customers.notes}</p>}</div>;
}

function JobActions({ wo, mode }: { wo: WoDetail; mode: Mode }) {
  const navigate = useNavigate();
  const [armed, setArmed] = useState(false);
  const dup = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("duplicate_work_order", { _wo: wo.id });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (id) => {
      toast.success("Duplicate created");
      if (mode === "office") navigate({ to: "/work-orders/$id", params: { id } });
      else navigate({ to: "/tech/jobs/$id", params: { id } });
    },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant={armed ? "default" : "ghost"} onClick={() => (armed ? (setArmed(false), dup.mutate()) : setArmed(true))} disabled={dup.isPending}><Copy /> {armed ? "Tap again to duplicate" : "Duplicate job"}</Button>
      <Button size="sm" variant="ghost" asChild><a href={`/print/wo/${wo.id}`} target="_blank" rel="noreferrer"><Printer /> Print</a></Button>
    </div>
  );
}

function Panel({ title, children, className }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-lg border bg-card p-4", className)}>
      {title && <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>}
      {children}
    </section>
  );
}
function F({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return <div className={cn("space-y-1", className)}><Label className="text-xs text-muted-foreground">{label}</Label>{children}</div>;
}

function JobInfo({ wo, mode }: { wo: WoDetail; mode: Mode }) {
  const unassign = useUnassignJob();
  const { data: lk } = useLookups();
  const { data: emps } = useEmployees();
  const { data: me } = useMe();
  const patch = useWoPatch(wo);
  const qc = useQueryClient();
  const [desc, setDesc, clearDesc] = useLocalDraft(wo.id, "description", wo.description ?? "");
  const lead = wo.work_order_assignments.find((a) => a.is_lead);
  const empName = (id?: string | null) => emps?.find((e) => e.id === id)?.full_name ?? "—";
  const date = wo.scheduled_date ?? "";
  const setTime = (which: "scheduled_start" | "scheduled_end", t: string) => {
    if (!date) { toast.error("Set the job date first"); return; }
    patch.mutate({ [which]: t ? new Date(`${date}T${t}`).toISOString() : null });
  };
  const eqs = wo.work_order_equipment.map((e) => e.equipment).filter(Boolean) as NonNullable<WoDetail["work_order_equipment"][number]["equipment"]>[];
  const [equipmentCategory, setEquipmentCategory] = useEquipmentCategory(`${mode}:job:${wo.id}:summary`);
  return (
    <div className="space-y-4">
      <Panel>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <F label="Date"><Input type="date" defaultValue={date} key={date} className="h-10" onBlur={(e) => e.target.value !== date && patch.mutate({ scheduled_date: e.target.value || null, ...(e.target.value && wo.status === "unscheduled" ? { status: "scheduled" } : {}) })} /></F>
          <F label="Status">
            <select className={sel} value={wo.status_code_id ?? ""} onChange={(e) => { const sc = lk?.statusCodes.find((s) => s.id === e.target.value); patch.mutate({ status_code_id: sc?.id ?? null, ...(sc ? { status: sc.maps_to, ...(sc.maps_to === "completed" && !wo.completed_at ? { completed_at: new Date().toISOString() } : {}) } : {}) }); }}>
              <option value="">—</option>
              {lk?.statusCodes.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.label}</option>)}
            </select>
          </F>
          <F label="Start">
            <select className={sel} value={hhmm(wo.scheduled_start)} onChange={(e) => setTime("scheduled_start", e.target.value)}><option value="">—</option>{TIMES.map((t) => <option key={t} value={t}>{label12(t)}</option>)}</select>
          </F>
          <F label="End">
            <select className={sel} value={hhmm(wo.scheduled_end)} onChange={(e) => setTime("scheduled_end", e.target.value)}><option value="">—</option>{TIMES.map((t) => <option key={t} value={t}>{label12(t)}</option>)}</select>
          </F>
          {mode === "office" && <CheckTimes wo={wo} isAdmin={!!me?.can("edit_time_entries")} onSave={(p) => patch.mutate(p)} />}
          {mode === "office" ? (
            <F label="Lead tech">
              <select aria-label="Lead tech" className={sel} value={lead?.employee_id ?? ""} onChange={async (e) => {
                const empId = e.target.value;
                if (!empId) { unassign.mutate(wo.id); return; }
                const { error } = await supabase.rpc("dispatch_apply", { _items: [{ id: wo.id, expected_updated_at: wo.updated_at, scheduled_date: wo.scheduled_date, scheduled_start: wo.scheduled_start, scheduled_end: wo.scheduled_end, sort_order: wo.sort_order, lead_employee_id: empId, from_employee_id: lead?.employee_id ?? null }] });
                if (error) toast.error(error.message); else toast.success("Lead tech updated");
                qc.invalidateQueries({ queryKey: ["wo", wo.id] });
                qc.invalidateQueries({ queryKey: ["board"] });
              }}>
                <option value="">{lead ? "Unassign all technicians" : "Not assigned"}</option>
                {emps?.filter((x) => x.active || x.id === lead?.employee_id).map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
              </select>
            </F>
          ) : (
            <F label="Lead tech (read-only)"><p className="flex h-10 items-center rounded-md border border-dashed px-3 text-sm text-muted-foreground">{empName(lead?.employee_id)}</p></F>
          )}
          {mode === "office" && <F label="Schedule"><Button variant="outline" className="min-h-11 w-full" disabled={unassign.isPending || (!wo.scheduled_date && wo.work_order_assignments.length === 0)} onClick={() => unassign.mutate(wo.id)}>Unassign & clear schedule</Button></F>}
        </div>
        <div className="mt-4 space-y-1">
          <div className="flex items-center justify-between">
            <Label htmlFor="wd" className="text-xs text-muted-foreground">Work description</Label>
            <Button type="button" size="sm" variant="outline" onClick={() => { const next = (desc.trimEnd() ? desc.trimEnd() + "\n" : "") + stampPrefix(new Date(), me?.initials ?? "") + " "; setDesc(next); patch.mutate({ description: next }); }}><Clock /> Stamp</Button>
          </div>
          {mode === "office" && <AiSummaryPanel wo={wo} />}
          <Textarea id="wd" rows={5} value={desc} onChange={(e) => setDesc(e.target.value)} onBlur={() => desc !== (wo.description ?? "") && patch.mutate({ description: desc }, { onSuccess: clearDesc })} className="font-mono text-sm" maxLength={20000} />
        </div>
        {eqs.length > 0 && (
          <div className="mt-3 rounded-md bg-muted/60 p-3">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Equipment serviced</p>
            <EquipmentCategoryTabs items={eqs} value={equipmentCategory} onChange={setEquipmentCategory} />
            {filterEquipment(eqs, equipmentCategory).map((e) => <p key={e.id} className="font-mono text-xs">{EQUIPMENT_CATEGORY_LABEL[e.category]} · {equipmentLine(e)}</p>)}
          </div>
        )}
        {wo.tech_instructions && <p className="mt-3 whitespace-pre-line rounded-md border-l-4 border-primary bg-accent/50 p-3 text-sm"><b>Instructions from the office:</b> {wo.tech_instructions}</p>}
      </Panel>

    </div>
  );
}

function MoreDetails({ wo, mode }: { wo: WoDetail; mode: Mode }) {
  const { data: lk } = useLookups();
  const patch = useWoPatch(wo);
  const qc = useQueryClient();
  const [docType, setDocType] = useState(wo.doc_type);
  const process = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("process_document", { _wo: wo.id, _type: docType });
      if (error) throw error;
    },
    onSuccess: () => { toast.success(`Saved as ${docType.replace("_", " ")}`); qc.invalidateQueries({ queryKey: ["wo", wo.id] }); qc.invalidateQueries({ queryKey: ["activity", wo.id] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const custom = (wo.custom ?? {}) as Record<string, unknown>;
  const levelOpts = lk?.priceLevels ?? [];
  const udfs = lk?.udfs.filter((u) => u.entity === "work_order") ?? [];
  return (
    <More title="More details">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <F label="Summary"><select className={sel} value={wo.summary_id ?? ""} onChange={(e) => patch.mutate({ summary_id: e.target.value || null })}><option value="">None</option>{lk?.summaries.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></F>
          <F label="PO number"><Input defaultValue={wo.po_number ?? ""} key={wo.po_number ?? ""} className="h-10" maxLength={60} onBlur={(e) => e.target.value !== (wo.po_number ?? "") && patch.mutate({ po_number: e.target.value || null })} /></F>
          <F label="Project manager"><select className={sel} value={wo.project_manager_id ?? ""} onChange={(e) => patch.mutate({ project_manager_id: e.target.value || null })}><option value="">None</option>{lk?.projectManagers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></F>
          <F label="Price level">
            <select className={sel} value={wo.price_level_id ?? ""} disabled={mode === "tech"} onChange={(e) => patch.mutate({ price_level_id: e.target.value || null })}>
              <option value="">Customer default ({levelOpts.find((l) => l.id === (wo.customers?.price_level_id ?? lk?.defaultLevelId))?.name ?? "—"})</option>
              {levelOpts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          </F>
          {udfs.map((u) => <UdfInput key={u.id} def={u} value={custom[u.key]} onChange={(val) => patch.mutate({ custom: { ...custom, [u.key]: val } })} />)}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <F label="Document type" className="min-w-48 flex-1">
            <select className={sel} value={docType} onChange={(e) => setDocType(e.target.value as typeof docType)}>
              <option value="work_order">Work order</option><option value="invoice">Invoice</option><option value="proposal">Proposal</option>
            </select>
          </F>
          <Button variant="outline" className="h-10" onClick={() => process.mutate()} disabled={process.isPending || (docType === wo.doc_type && docType !== "invoice")}>Convert</Button>
        </div>
        <p className="text-xs text-muted-foreground">Currently a {wo.doc_type.replace("_", " ")}{wo.invoices.length > 0 && ` · invoice ${wo.invoices[0]!.number}`}. Converting to invoice bills the parts & labor.</p>
      </div>
    </More>
  );
}

function UdfInput({ def, value, onChange }: { def: Lookups["udfs"][number]; value: unknown; onChange: (v: unknown) => void }) {
  if (def.field_type === "checkbox")
    return <label className="flex min-h-10 items-center gap-2 rounded-md border px-3 text-sm"><input type="checkbox" className="h-4 w-4" checked={!!value} onChange={(e) => onChange(e.target.checked)} />{def.label}</label>;
  if (def.field_type === "select")
    return <F label={def.label}><select className={sel} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || null)}><option value="">—</option>{def.options.map((o) => <option key={o}>{o}</option>)}</select></F>;
  return <F label={def.label}><Input defaultValue={String(value ?? "")} className="h-10" maxLength={200} onBlur={(e) => e.target.value !== String(value ?? "") && onChange(e.target.value || null)} /></F>;
}

function AssistantTechs({ wo }: { wo: WoDetail; lk?: Lookups | undefined }) {
  const { data: lk } = useLookups();
  const qc = useQueryClient();
  const { data: emps } = useEmployees();
  const refresh = () => { qc.invalidateQueries({ queryKey: ["wo", wo.id] }); qc.invalidateQueries({ queryKey: ["activity", wo.id] }); };
  const assistants = wo.work_order_assignments.filter((a) => !a.is_lead);
  // Slotted assistants first, then any unslotted ones fill remaining slots for display.
  const bySlot: (typeof assistants[number] | undefined)[] = [1, 2, 3, 4].map((s) => assistants.find((a) => a.slot === s));
  const free = assistants.filter((a) => !a.slot || a.slot > 4);
  for (let i = 0; i < 4; i++) if (!bySlot[i] && free.length) bySlot[i] = free.shift();
  const taken = new Set(wo.work_order_assignments.map((a) => a.employee_id));

  async function setEmp(slot: number, empId: string) {
    const { error } = await supabase.rpc("set_job_assistant", { _wo: wo.id, _slot: slot, ...(empId ? { _employee: empId } : {}), _expected_updated_at: wo.updated_at });
    if (error) toast.error(error.message);
    refresh();
  }
  async function setField(slot: number, k: "role_id" | "labor_type_id", v: string) {
    const cur = bySlot[slot - 1];
    if (!cur) return;
    const { error } = await supabase.from("work_order_assignments").update(k === "role_id" ? { role_id: v || null, slot } : { labor_type_id: v || null, slot }).eq("id", cur.id);
    if (error) toast.error(error.message);
    refresh();
  }
  return (
    <Panel title="Crew">
      <div className="space-y-2">
        {[1, 2, 3, 4].filter((slot) => bySlot[slot - 1] || slot === (bySlot.findIndex((x) => !x) + 1)).map((slot) => {
          const a = bySlot[slot - 1];
          return (
            <div key={slot} className="grid items-end gap-2 sm:grid-cols-[110px_1fr_1fr_1fr]">
              <span className="text-xs font-medium text-muted-foreground sm:pb-3">{a ? `Assistant ${slot}` : "Add assistant"}</span>
              <select aria-label={`Tech Asst ${slot}`} className={sel} value={a?.employee_id ?? ""} onChange={(e) => setEmp(slot, e.target.value)}>
                <option value="">{a ? "Remove" : "Choose tech…"}</option>
                {emps?.filter((e) => e.active || e.id === a?.employee_id).map((e) => <option key={e.id} value={e.id} disabled={taken.has(e.id) && e.id !== a?.employee_id}>{e.full_name}</option>)}
              </select>
              {a && <select aria-label={`Tech Asst ${slot} role`} className={sel} value={a?.role_id ?? ""} onChange={(e) => setField(slot, "role_id", e.target.value)}><option value="">Role</option>{lk?.assistantRoles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}
              {a && <select aria-label={`Tech Asst ${slot} labor type`} className={sel} value={a?.labor_type_id ?? ""} onChange={(e) => setField(slot, "labor_type_id", e.target.value)}><option value="">Labor type</option>{lk?.laborTypes.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

const CUST_FIELDS: [string, string][] = [["customer_number", "Customer Number"], ["first_name", "First Name"], ["name", "Name"], ["billing_address", "Address 1"], ["address2", "Address 2"], ["billing_city", "City"], ["billing_state", "State"], ["billing_zip", "Zip"], ["county", "County"], ["salutation", "Salutation"], ["account_manager", "Account Manager"], ["ref_code", "Ref. Code"], ["home_phone", "Home"], ["cell_phone", "Cell"], ["office_phone", "Office"], ["fax", "Fax"], ["email", "Email 1"], ["email2", "Email 2"]];

function CustomerInfo({ wo, mode }: { wo: WoDetail; mode: Mode }) {
  const { data: me } = useMe();
  const { data: lk } = useLookups();
  const qc = useQueryClient();
  const [att, setAtt] = useState(false);
  const c = wo.customers!;
  const editable = mode === "office" && !!me?.isStaff;
  const save = async (k: string, v: unknown) => {
    const { error } = await supabase.from("customers").update({ [k]: v } as never).eq("id", c.id);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["wo", wo.id] });
  };
  const rec = c as unknown as Record<string, unknown>;
  const custom = (c.custom ?? {}) as Record<string, unknown>;
  return (
    <More title={`Customer · ${c.name}`}>
    <div className="space-y-4">
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {!editable && <p className="text-xs text-muted-foreground">Read-only — the office maintains customer details.</p>}
          <div className="ml-auto flex gap-2">
            {(c.cell_phone || c.phone) && <Button size="sm" variant="outline" asChild><a href={`tel:${c.cell_phone || c.phone}`}>Call customer</a></Button>}
            <Button size="sm" variant={att ? "secondary" : "outline"} onClick={() => setAtt(!att)}><Paperclip /> Past photos</Button>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CUST_FIELDS.map(([k, l]) => (
            <F key={k} label={l}>
              <Input defaultValue={String(rec[k] ?? "")} key={String(rec[k] ?? "")} readOnly={!editable || k === "customer_number"} className={cn("h-10", (!editable || k === "customer_number") && "bg-muted")} onBlur={(e) => editable && k !== "customer_number" && e.target.value !== String(rec[k] ?? "") && save(k, k === "name" ? e.target.value || c.name : e.target.value || null)} />
            </F>
          ))}
          <F label="TC (tax code)"><select className={sel} disabled={!editable} value={c.tax_code_id ?? ""} onChange={(e) => save("tax_code_id", e.target.value || null)}><option value="">—</option>{lk?.taxCodes.map((t) => <option key={t.id} value={t.id}>{t.code} — {t.name}</option>)}</select></F>
          <F label="Price Level"><select className={sel} disabled={!editable} value={c.price_level_id ?? ""} onChange={(e) => save("price_level_id", e.target.value || null)}><option value="">Default</option>{lk?.priceLevels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></F>
        </div>
        {att && <div className="mt-3"><CustomerAttachments customerId={c.id} /></div>}
      </div>
      <More title="Other information">
        <div className="grid gap-3 sm:grid-cols-3">
          {(["misc1", "misc2", "misc3"] as const).map((k, i) => (
            <F key={k} label={`Misc ${i + 1}`}><Input defaultValue={c[k] ?? ""} readOnly={!editable} className={cn("h-10", !editable && "bg-muted")} onBlur={(e) => editable && e.target.value !== (c[k] ?? "") && save(k, e.target.value || null)} /></F>
          ))}
          {lk?.udfs.filter((u) => u.entity === "customer").map((u) => (
            <F key={u.id} label={u.label}><Input defaultValue={String(custom[u.key] ?? "")} readOnly={!editable} className={cn("h-10", !editable && "bg-muted")} onBlur={(e) => editable && save("custom", { ...custom, [u.key]: e.target.value || null })} /></F>
          ))}
        </div>
      </More>
    </div>
    </More>
  );
}

function CustomerAttachments({ customerId }: { customerId: string }) {
  const q = useQuery({
    queryKey: ["cust-photos", customerId],
    queryFn: async () => {
      const { data: wos } = await supabase.from("work_orders").select("id").eq("customer_id", customerId);
      const ids = (wos ?? []).map((w) => w.id);
      if (!ids.length) return [];
      return (await supabase.from("work_order_photos").select("*").in("work_order_id", ids).order("created_at", { ascending: false })).data ?? [];
    },
  });
  return (
    <>
        {q.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !q.data?.length ? <p className="text-sm text-muted-foreground">No attachments for this customer yet.</p> : <PhotoGallery photos={q.data} />}
    </>
  );
}

function Notebook({ wo }: { wo: WoDetail }) {
  const qc = useQueryClient();
  const [t, setT, clearDraft] = useLocalDraft(wo.id, "notebook", "");
  const [saving, setSaving] = useState(false);
  return (
    <Panel title="Notes">
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!t.trim()) return; setSaving(true); try { await logActivity(wo.id, t.trim()); setT(""); clearDraft(); qc.invalidateQueries({ queryKey: ["activity", wo.id] }); toast.success("Note added"); } catch (err) { toast.error((err as Error).message); } finally { setSaving(false); } }}>
        <Textarea value={t} onChange={(e) => setT(e.target.value)} placeholder="Add a dated note…" rows={2} maxLength={4000} />
        <Button type="submit" disabled={saving} className="self-end">Add note</Button>
      </form>
      <div className="mt-4"><ActivityLog workOrderId={wo.id} /></div>
    </Panel>
  );
}

function Checklist({ wo, mode }: { wo: WoDetail; mode: Mode }) {
  const patch = useWoPatch(wo);
  const [n, setN] = useState("");
  const list = (Array.isArray(wo.checklist) ? wo.checklist : []) as { label: string; done: boolean }[];
  return (
    <Panel title={`Checklist ${list.filter((c) => c.done).length}/${list.length}`}>
      {!list.length && <p className="text-sm text-muted-foreground">No checklist yet. Adding a task group fills one in.</p>}
      <ul className="divide-y">
        {list.map((c, i) => (
          <li key={i}>
            <label className="flex min-h-12 items-center gap-3 text-base">
              <input type="checkbox" className="h-6 w-6 accent-primary" checked={c.done} onChange={() => patch.mutate({ checklist: list.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })} />
              <span className={cn("flex-1", c.done && "text-muted-foreground line-through")}>{c.label}</span>
              {mode === "office" && <button type="button" className="text-xs text-muted-foreground hover:text-destructive" onClick={(e) => { e.preventDefault(); patch.mutate({ checklist: list.filter((_, j) => j !== i) }); }}>remove</button>}
            </label>
          </li>
        ))}
      </ul>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!n.trim()) return; patch.mutate({ checklist: [...list, { label: n.trim(), done: false }] }); setN(""); }}>
        <Input value={n} onChange={(e) => setN(e.target.value)} placeholder="Add checklist item" className="h-10" maxLength={200} />
        <Button type="submit" variant="outline" className="h-10">Add</Button>
      </form>
    </Panel>
  );
}

function Attachments({ wo, mode, inline = false }: { wo: WoDetail; mode: Mode; inline?: boolean }) {
  const [eq, setEq] = useState("");
  const eqs = wo.work_order_equipment.map((e) => e.equipment).filter(Boolean) as NonNullable<WoDetail["work_order_equipment"][number]["equipment"]>[];
  const photos = [...wo.work_order_photos].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <div className={cn("min-w-0", !inline && "rounded-lg border bg-card p-4")}>
      {!inline && <h3 className="mb-3 text-xs font-semibold text-muted-foreground">Photos</h3>}
      <div className="mb-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
        {eqs.length > 1 && (
          <F label="Unit (optional)">
            <select aria-label="Photo unit" className={sel} value={eq} onChange={(e) => setEq(e.target.value)}>
              <option value="">Whole job</option>
              {eqs.map((e) => <option key={e.id} value={e.id}>{[e.name ?? e.equipment_type, e.model, e.serial].filter(Boolean).join(" · ")}</option>)}
            </select>
          </F>
        )}
        <PhotoUploader workOrderId={wo.id} equipmentId={eq || null} large={mode === "tech"} />
      </div>
      <PhotoGallery photos={photos} large={mode === "tech"} />
    </div>
  );
}

function Payment({ wo }: { wo: WoDetail }) {
  const { data: payments } = useSuspenseQuery(woPaymentsQuery(wo.id));
  const qc = useQueryClient();
  const { data: lk } = useLookups();
  const { data: settings } = useSettings();
  const [ref, setRef] = useState("");
  const [num, setNum] = useState("");
  const [amt, setAmt] = useState("");
  const total = wo.invoices[0] ? Number(wo.invoices[0].total) : lineTotals(wo.work_order_line_items, Number(settings?.tax_rate ?? 0)).total;
  const due = amountDue(total, payments);
  const apply = useMutation({
    mutationFn: async () => {
      const a = Number(amt);
      if (!ref) throw new Error("Choose a payment reference");
      if (!(a > 0)) throw new Error("Enter an amount greater than zero");
      const { error } = await supabase.from("payments").insert({ work_order_id: wo.id, reference_id: ref, ref_number: num || null, amount: a });
      if (error) throw error;
      if (wo.invoices[0]) await supabase.from("invoices").update({ amount_paid: Number(wo.invoices[0].amount_paid) + a }).eq("id", wo.invoices[0].id);
      await logActivity(wo.id, `Payment applied: ${fmtMoney(a)} (${lk?.paymentRefs.find((r) => r.id === ref)?.name}${num ? " " + num : ""})`, "payment");
    },
    onSuccess: () => { toast.success("Payment applied"); setAmt(""); setNum(""); qc.invalidateQueries({ queryKey: ["wo", wo.id] }); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <Panel title="Payment">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <F label="Amount due"><Input readOnly value={fmtMoney(due)} className="tabular h-10 bg-muted font-semibold" /></F>
        <F label="Method"><select className={sel} value={ref} onChange={(e) => setRef(e.target.value)}><option value="">Choose…</option>{lk?.paymentRefs.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></F>
        <F label="Ref #"><Input value={num} onChange={(e) => setNum(e.target.value)} className="h-10" placeholder="Check / ref #" maxLength={40} /></F>
        <F label="Amount"><Input type="number" step="0.01" min="0" value={amt} onChange={(e) => setAmt(e.target.value)} className="tabular h-10" placeholder={due.toFixed(2)} /></F>
        <div className="flex items-end"><Button className="h-10 w-full" onClick={() => apply.mutate()} disabled={apply.isPending}>Apply</Button></div>
      </div>
      <table className="mt-4 w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1 font-medium">Date</th><th className="font-medium">Reference</th><th className="font-medium">Number</th><th className="text-right font-medium">Amount</th></tr></thead>
        <tbody>
          {payments.length === 0 && <tr><td colSpan={4} className="py-3 text-center text-muted-foreground">No payments applied.</td></tr>}
          {payments.map((p) => <tr key={p.id} className="border-t"><td className="py-1.5">{fmtDateTime(p.created_at)}</td><td>{lk?.paymentRefs.find((r) => r.id === p.reference_id)?.name ?? "—"}</td><td>{p.ref_number ?? "—"}</td><td className="tabular text-right">{fmtMoney(p.amount)}</td></tr>)}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">Total {fmtMoney(total)} · card processing is not connected; record payments taken here.</p>
      <MoneyRequest wo={wo.id} invoices={wo.invoices.map((i) => ({ id: i.id, number: i.number }))} />
    </Panel>
  );
}

function Signature({ wo }: { wo: WoDetail }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(wo.signed_by ?? wo.customers?.name ?? "");
  const [busy, setBusy] = useState(false);
  const { data: urls } = useSignedUrls(wo.signature_path ? [wo.signature_path] : []);
  async function save(blob: Blob) {
    if (!name.trim()) { toast.error("Enter the printed name"); return; }
    setBusy(true);
    try {
      const path = await uploadMedia(`wo/${wo.id}/signature-${rid()}.png`, blob, "image/png");
      requireWritten(await supabase.from("work_orders").update({ signature_path: path, signed_by: name.trim(), signed_at: new Date().toISOString() }).eq("id", wo.id).select("id").single());
      toast.success("Signature saved");
      qc.invalidateQueries({ queryKey: ["wo", wo.id] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function clear() {
    setBusy(true);
    try {
      requireWritten(await supabase.from("work_orders").update({ signature_path: null, signed_by: "No signature", signed_at: null }).eq("id", wo.id).select("id").single());
      qc.invalidateQueries({ queryKey: ["wo", wo.id] });
      toast.success("Signature cleared");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <details className="min-w-0 border-y bg-card" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-11 cursor-pointer items-center justify-between px-3 text-sm font-medium">Signature (optional)<span aria-hidden="true">⌄</span></summary>
      <div className="space-y-3 border-t p-3">
        {wo.signature_path ? <div className="flex items-center gap-3">
          {urls?.[wo.signature_path] && <img src={urls[wo.signature_path]} alt="Customer signature" className="h-16 w-28 object-contain" />}
          <div className="min-w-0 flex-1"><p className="truncate text-xs text-muted-foreground">{wo.signed_by}</p><Button variant="ghost" size="sm" disabled={busy} onClick={clear}>Clear</Button></div>
        </div> : <>
          <F label="Printed name"><Input aria-label="Signature printed name" value={name} onChange={(e) => setName(e.target.value)} className="h-11" maxLength={120} /></F>
          {busy ? <p role="status" className="text-sm">Saving…</p> : open && <SignaturePad onSave={save} />}
        </>}
      </div>
    </details>
  );
}

const toLocalInput = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
function CheckTimes({ wo, isAdmin, onSave }: { wo: WoDetail; isAdmin: boolean; onSave: (p: Record<string, unknown>) => void }) {
  const [edit, setEdit] = useState(false);
  const [a, setA] = useState(toLocalInput(wo.actual_start));
  const [b, setB] = useState(toLocalInput(wo.actual_end));
  const mins = minutesBetween(wo.actual_start, wo.actual_end);
  return (
    <div className="space-y-1 sm:col-span-2 lg:col-span-3 rounded-md bg-muted/50 p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span><span className="text-muted-foreground">Checked in:</span> {wo.actual_start ? fmtDateTime(wo.actual_start) : "—"}</span>
        <span><span className="text-muted-foreground">Checked out:</span> {wo.actual_end ? fmtDateTime(wo.actual_end) : "—"}</span>
        {mins != null && <span><span className="text-muted-foreground">On site:</span> {Math.floor(mins / 60)}h {mins % 60}m</span>}
        {wo.check_in_lat != null && wo.check_in_lng != null && <a className="text-link underline" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${wo.check_in_lat},${wo.check_in_lng}`}>Check-in location</a>}
        {isAdmin && <Button type="button" size="sm" variant="ghost" className="ml-auto" aria-expanded={edit} onClick={() => setEdit(!edit)}>{edit ? "Cancel" : "Correct times"}</Button>}
      </div>
      {edit && (
        <div className="flex flex-wrap items-end gap-2 pt-2">
          <F label="Check-in"><Input type="datetime-local" value={a} onChange={(e) => setA(e.target.value)} className="h-10" /></F>
          <F label="Check-out"><Input type="datetime-local" value={b} onChange={(e) => setB(e.target.value)} className="h-10" /></F>
          <Button type="button" className="h-10" onClick={() => { onSave({ actual_start: a ? new Date(a).toISOString() : null, actual_end: b ? new Date(b).toISOString() : null }); setEdit(false); }}>Save — logged in history</Button>
        </div>
      )}
    </div>
  );
}
