import { refreshWoSummary } from "@/lib/woSummary.functions";
import { More } from "@/components/fw/common";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useEmployees, useJobGroups, locationEquipmentQuery } from "@/lib/data";
import { useMe } from "@/lib/auth";
import { useLookups } from "@/lib/lookups";
import { PRIORITIES, fullAddress, type WoPriority } from "@/lib/format";
import { PageHeader, Section } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { creationSchedule } from "@/lib/workOrderCreation";
import { pickStrings } from "@/lib/search";

import { EquipmentPicker } from "@/components/fw/EquipmentCategories";
import { EQUIPMENT_CATEGORY_LABEL } from "@/lib/equipmentCategories";

export const Route = createFileRoute("/_authenticated/_office/work-orders/new")({
  validateSearch: (s: Record<string, unknown>) => pickStrings(s, ["customer", "location"] as const),
  head: () => ({ meta: [{ title: "New work order — FieldWrench Pro" }, { name: "description", content: "Create a work order." }, { property: "og:title", content: "New work order — FieldWrench Pro" }, { property: "og:description", content: "Create a work order." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: NewWorkOrder,
});

function NewWorkOrder() {
  const s = Route.useSearch();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { data: groups } = useJobGroups();
  const { data: emps } = useEmployees();
  const [custQ, setCustQ] = useState("");
  const [customerId, setCustomerId] = useState(s.customer ?? "");
  const [locationId, setLocationId] = useState(s.location ?? "");
  const [groupId, setGroupId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [officeNotes, setOfficeNotes] = useState("");
  const [checklist, setChecklist] = useState<string[]>([]);
  const [duration, setDuration] = useState(60);
  const [priority, setPriority] = useState<WoPriority>("normal");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("08:00");
  const [assistants, setAssistants] = useState<string[]>(["", "", "", ""]);
  const [equipmentIds, setEquipmentIds] = useState<string[]>([]);
  const [docType, setDocType] = useState<"work_order" | "proposal" | "invoice">("work_order");
  const [newCustomer, setNewCustomer] = useState(false);
  const [customerBusy, setCustomerBusy] = useState(false);
  const [draft, setDraft] = useState({ name: "", phone: "", email: "", address: "", city: "", state: "", zip: "", kind: "commercial" });
  const [lead, setLead] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: lk } = useLookups();
  const [summaryId, setSummaryId] = useState("");
  const [po, setPo] = useState("");
  const [pmId, setPmId] = useState("");
  const [levelId, setLevelId] = useState("");

  const custs = useQuery({
    queryKey: ["cust-search", custQ],
    queryFn: async () => {
      let q = supabase.from("customers").select("id,name,company,phone").order("name").limit(8);
      if (custQ.trim()) { const term = custQ.replace(/[%,()]/g, " ").trim(); q = q.or(`name.ilike.%${term}%,company.ilike.%${term}%,phone.ilike.%${term}%`); }
      const { data, error } = await q; if (error) throw error; return data ?? [];
    },
  });
  const customer = useQuery({
    queryKey: ["customer-locs", customerId],
    enabled: !!customerId,
    queryFn: async () => { const { data, error } = await supabase.from("customers").select("id,name,locations(*)").eq("id", customerId).single(); if (error) throw error; return data; },
  });

  const equipment = useQuery({ ...locationEquipmentQuery(locationId), enabled: !!locationId });
  async function createCustomer() {
    if (!draft.name.trim() || !draft.address.trim()) { toast.error("Name and service address are required"); return; }
    setCustomerBusy(true);
    try {
      const { data: c, error } = await supabase.from("customers").insert({ name: draft.name.trim(), kind: draft.kind, phone: draft.phone || null, email: draft.email || null, created_by: me?.userId ?? null }).select("id").single();
      if (error) throw error;
      const { data: l, error: le } = await supabase.from("locations").insert({ customer_id: c.id, label: "Primary", address: draft.address.trim(), city: draft.city || null, state: draft.state || null, zip: draft.zip || null }).select("id").single();
      if (le) throw le;
      setCustomerId(c.id); setLocationId(l.id); setNewCustomer(false);
      void qc.invalidateQueries({ queryKey: ["customers"] }); toast.success("Customer created");
    } catch (e) { toast.error((e as Error).message); } finally { setCustomerBusy(false); }
  }

  const applyGroup = (id: string) => {
    setGroupId(id);
    const g = groups?.find((x) => x.id === id);
    if (!g) return;
    setDescription(g.default_description ?? "");
    setInstructions(g.default_instructions ?? "");
    setChecklist(g.default_checklist);
    setDuration(g.default_duration_min);
    setPriority(g.default_priority);
    toast.info(`Filled from “${g.name}” template`);
  };

  async function submit(dispatch = false) {
    if (!customerId || !locationId) { toast.error("Pick a customer and service address"); return; }
    setBusy(true);
    try {
      const schedule = creationSchedule(date, time, duration, lead, dispatch);
      const techs = lead ? [lead, ...assistants.filter(Boolean)] : [];
      if (new Set(techs).size !== techs.length) throw new Error("Choose each technician only once");
      if (!customer.data?.locations.some((l) => l.id === locationId)) throw new Error("Choose a service address for this customer");
      const { data: wo, error } = await supabase
        .from("work_orders")
        .insert({
          customer_id: customerId,
          location_id: locationId,
          job_group_id: groupId || null,
          title: title.trim() || null,
          description,
          tech_instructions: instructions,
          office_notes: officeNotes,
          checklist: checklist.map((label) => ({ label, done: false })),
          duration_min: duration,
          priority,
          ...schedule,
          doc_type: docType,
          created_by: me?.userId ?? null,
          summary_id: summaryId || null,
          po_number: po || null,
          project_manager_id: pmId || null,
          price_level_id: levelId || null,
          status_code_id: lk?.statusCodes.find((c) => c.maps_to === schedule.status)?.id ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;
      if (techs.length) {
        const leadId = lead;
        const { error: e2 } = await supabase.from("work_order_assignments").insert(techs.map((t) => ({ work_order_id: wo.id, employee_id: t, is_lead: t === leadId, slot: t === leadId ? null : techs.filter((x) => x !== leadId).indexOf(t) + 1 })));
        if (e2) throw e2;
      }
      if (equipmentIds.length) {
        const { error: eqError } = await supabase.from("work_order_equipment").insert(equipmentIds.map((equipment_id) => ({ work_order_id: wo.id, equipment_id })));
        if (eqError) throw eqError;
      }
      const g = groups?.find((x) => x.id === groupId);
      if (g?.job_group_line_items.length) {
        const { error: lineError } = await supabase.from("work_order_line_items").insert(
          g.job_group_line_items.map((l) => ({ work_order_id: wo.id, price_book_item_id: l.price_book_item_id, description: l.description, line_type: l.line_type, qty: l.qty, unit_price: l.unit_price, tier: l.line_type === "labor" || l.line_type === "service_call" ? 1 : null, taxable: l.line_type === "material", added_by: me?.userId ?? null })),
        );
        if (lineError) throw lineError;
      }
      for (const key of ["board", "dashboard", "wo-list", "customer", "tech-sched"]) void qc.invalidateQueries({ queryKey: [key] });
      void refreshWoSummary({ data: { id: wo.id } }).catch(() => undefined);
      toast.success(dispatch ? "Work order created and dispatched" : "Work order created");
      if (dispatch) navigate({ to: "/dispatch", search: { date } });
      else navigate({ to: "/work-orders/$id", params: { id: wo.id } });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader title="New work order" />
      <div className="grid min-w-0 grid-cols-1 gap-4 p-3 md:p-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          <Section title="Customer & service address">
            {!customerId ? <div className="space-y-3">
              <Input aria-label="Search customers" placeholder="Search customer name, company or phone" value={custQ} onChange={(e) => setCustQ(e.target.value)} className="min-h-11" />
              <select aria-label="Customer" value="" onChange={(e) => { setCustomerId(e.target.value); setLocationId(""); setEquipmentIds([]); }} className="h-11 w-full rounded-md border bg-background px-2 text-sm"><option value="">Choose customer…</option>{custs.data?.map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</option>)}</select>
              {custs.error && <p className="text-sm text-destructive">Couldn't load customers. Try again.</p>}
              <Button variant="outline" onClick={() => setNewCustomer((v) => !v)} aria-expanded={newCustomer}>{newCustomer ? "Cancel new customer" : "Create customer"}</Button>
              {newCustomer && <div className="grid gap-3 border-t pt-3 sm:grid-cols-2">
                {(["name", "phone", "email", "address", "city", "state", "zip"] as const).map((key) => <div key={key} className="space-y-1"><Label htmlFor={`new-${key}`} className="capitalize">{key === "address" ? "Service address" : key}</Label><Input id={`new-${key}`} type={key === "email" ? "email" : key === "phone" ? "tel" : "text"} value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} className="min-h-11" /></div>)}
                <select aria-label="Customer type" className="h-11 rounded-md border bg-background px-2" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}><option value="commercial">Commercial</option><option value="residential">Residential</option></select>
                <Button onClick={createCustomer} disabled={customerBusy}>{customerBusy ? "Saving…" : "Save customer"}</Button>
              </div>}
            </div> : <div className="space-y-3">
              <div className="flex items-center justify-between gap-2"><p className="min-w-0 truncate font-medium">{customer.data?.name ?? "Loading customer…"}</p><Button variant="ghost" onClick={() => { setCustomerId(""); setLocationId(""); setEquipmentIds([]); }}>Change</Button></div>
              <Label htmlFor="service-address">Service address</Label>
              <select id="service-address" className="h-11 w-full rounded-md border bg-background px-2 text-sm" value={locationId} onChange={(e) => { setLocationId(e.target.value); setEquipmentIds([]); }}><option value="">Choose service address…</option>{customer.data?.locations.map((l) => <option key={l.id} value={l.id}>{l.label ? `${l.label} · ` : ""}{fullAddress(l)}</option>)}</select>
              {!customer.isLoading && !customer.data?.locations.length && <p className="text-sm text-muted-foreground">No service addresses on file.</p>}
              {locationId && <div className="space-y-2"><Label htmlFor="equipment-file">Equipment on file</Label><EquipmentPicker id="equipment-file" items={equipment.data ?? []} screen={`new-work-order:${locationId}`} value="" emptyLabel="Choose equipment…" onChange={(id) => { if (id && !equipmentIds.includes(id)) setEquipmentIds([...equipmentIds, id]); }} />{equipmentIds.map((id) => { const eq = equipment.data?.find((e) => e.id === id); return <div key={id} className="flex min-w-0 items-center gap-2 text-sm"><span className="min-w-0 flex-1 truncate">{eq ? [eq.name ?? eq.equipment_type, EQUIPMENT_CATEGORY_LABEL[eq.category], eq.model].filter(Boolean).join(" · ") : "Equipment"}</span><Button variant="ghost" size="sm" onClick={() => setEquipmentIds(equipmentIds.filter((x) => x !== id))}>Remove</Button></div>; })}</div>}
            </div>}
          </Section>
          <Section title="Job details">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-1">
                <Label htmlFor="job-group">Job group</Label>
                <select id="job-group" value={groupId} onChange={(e) => applyGroup(e.target.value)} className="h-11 w-full rounded-md border bg-background px-2 text-sm">
                  <option value="">— Select —</option>
                  {groups?.filter((g) => g.active).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="priority">Priority</Label>
                <select id="priority" value={priority} onChange={(e) => setPriority(e.target.value as WoPriority)} className="h-11 w-full rounded-md border bg-background px-2 text-sm capitalize">
                  {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Est. duration (min)</Label>
                <Input type="number" step={15} min={15} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
              </div>
            </div>
            <div className="mt-3 space-y-1"><Label htmlFor="document-type">Type</Label><select id="document-type" className="h-11 w-full rounded-md border bg-background px-2 text-sm" value={docType} onChange={(e) => setDocType(e.target.value as typeof docType)}><option value="work_order">Work order</option><option value="proposal">Proposal</option><option value="invoice">Invoice</option></select></div>
            <More className="mt-3"><div className="grid gap-3 sm:grid-cols-4">
              <div className="space-y-1"><Label>Summary</Label><select value={summaryId} onChange={(e) => setSummaryId(e.target.value)} className="h-11 w-full rounded-md border bg-background px-2 text-sm"><option value="">—</option>{lk?.summaries.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
              <div className="space-y-1"><Label>PO Number</Label><Input value={po} onChange={(e) => setPo(e.target.value)} maxLength={60} /></div>
              <div className="space-y-1"><Label>Project Manager</Label><select value={pmId} onChange={(e) => setPmId(e.target.value)} className="h-11 w-full rounded-md border bg-background px-2 text-sm"><option value="">—</option>{lk?.projectManagers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
              <div className="space-y-1"><Label>Price level</Label><select value={levelId} onChange={(e) => setLevelId(e.target.value)} className="h-11 w-full rounded-md border bg-background px-2 text-sm"><option value="">Customer default</option>{lk?.priceLevels.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
            </div></More>
            <div className="mt-3 space-y-1"><Label htmlFor="wo-title">Title <span className="font-normal text-muted-foreground">(optional — shown in lists and on the dispatch board)</span></Label><Input id="wo-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Walk-in cooler not cooling" /></div>
            <div className="mt-3 space-y-1"><Label htmlFor="description">Description</Label><Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} /></div>
            <div className="mt-3 space-y-1"><Label>Instructions for technician</Label><Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={3} /></div>
            <div className="mt-3 space-y-1"><Label>Office notes (internal)</Label><Textarea value={officeNotes} onChange={(e) => setOfficeNotes(e.target.value)} rows={2} /></div>
            {checklist.length > 0 && (
              <div className="mt-3">
                <Label>Checklist</Label>
                <ul className="mt-1 space-y-1 text-sm">{checklist.map((c, i) => <li key={i} className="flex items-center gap-2"><input type="checkbox" disabled />{c}<button className="ml-auto text-xs text-muted-foreground hover:text-destructive" onClick={() => setChecklist(checklist.filter((_, j) => j !== i))}>remove</button></li>)}</ul>
              </div>
            )}
          </Section>
        </div>
        <div className="space-y-4">
          <Section title="Schedule">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1"><Label htmlFor="scheduled-date">Date</Label><Input id="scheduled-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="scheduled-time">Start</Label><Input id="scheduled-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></div>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Leave the date empty to put the job in the unscheduled queue.</p>
          </Section>
          <Section title="Technicians">
            <div className="space-y-3">
              <Label htmlFor="lead-tech">Lead technician</Label>
              <select id="lead-tech" className="h-11 w-full rounded-md border bg-background px-2 text-sm" value={lead} onChange={(e) => { setLead(e.target.value); setAssistants((a) => a.map((id) => id === e.target.value ? "" : id)); }}><option value="">Unassigned</option>{emps?.filter((e) => e.active).map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select>
              {lead && assistants.map((id, i) => <div key={i} className="space-y-1"><Label htmlFor={`assistant-${i}`}>Assistant {i + 1}</Label><select id={`assistant-${i}`} className="h-11 w-full rounded-md border bg-background px-2 text-sm" value={id} onChange={(e) => setAssistants((a) => a.map((v, n) => n === i ? e.target.value : v))}><option value="">None</option>{emps?.filter((e) => e.active && e.id !== lead && (!assistants.includes(e.id) || e.id === id)).map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}</select></div>)}
            </div>
          </Section>
        </div>
      </div>
      <div className="sticky bottom-0 z-20 flex flex-wrap gap-2 border-t bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6">
        <Button className="min-h-11 flex-1 md:flex-none" onClick={() => submit()} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        <Button className="min-h-11 flex-1 md:flex-none" onClick={() => submit(true)} disabled={busy || !lead || !date || !time}>Save and dispatch</Button>
      </div>
    </div>
  );
}
