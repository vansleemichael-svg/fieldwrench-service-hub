import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Check, ChevronDown, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireWritten } from "@/lib/writeSafety";
import { cn } from "@/lib/utils";
import { locationEquipmentQuery, type WoDetail } from "@/lib/data";
import { compressImage, rid, uploadMedia, useSignedUrls } from "@/lib/media";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { EquipmentDialog, EQ_TYPES } from "@/components/fw/Equipment";
import { PhotoGallery } from "@/components/fw/Photos";
import type { Tables } from "@/integrations/supabase/types";

import { EquipmentCategorySelect, EquipmentCategoryTabs, useEquipmentCategory } from "@/components/fw/EquipmentCategories";
import { EQUIPMENT_CATEGORY_LABEL, filterEquipment, isEquipmentCategory, suggestEquipmentCategory } from "@/lib/equipmentCategories";

type Eq = Tables<"equipment">;
const sel = "h-10 w-full rounded-md border bg-background px-2 text-sm disabled:opacity-70";
const STATUS = ["in_service", "removed", "replaced", "out_of_service"];
const statusLabel = (s: string) => s.replace(/_/g, " ");

/** Equipment tab: every unit at the job's address, with attach/detach, inline add/edit, history and data-plate photo. */
export function EquipmentTab({ wo, mode }: { wo: WoDetail; mode: "office" | "tech" }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery(locationEquipmentQuery(wo.location_id));
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const attached = new Set(wo.work_order_equipment.map((e) => e.equipment_id));
  const large = mode === "tech";
  const [category, setCategory] = useEquipmentCategory(`${mode}:job:${wo.id}:equipment`);
  const visible = filterEquipment(data ?? [], category);
  // Tech one-page flow: collapse to a one-line summary once units are attached; other units hide behind "Add another unit".
  const [expanded, setExpanded] = useState(wo.work_order_equipment.length === 0);
  const [showAvailable, setShowAvailable] = useState(false);

  const toggle = useMutation({
    mutationFn: async (eqId: string) => {
      if (attached.has(eqId)) {
        requireWritten(await supabase.from("work_order_equipment").delete().eq("work_order_id", wo.id).eq("equipment_id", eqId).select("equipment_id").single());
      } else {
        const { error } = await supabase.from("work_order_equipment").insert({ work_order_id: wo.id, equipment_id: eqId });
        if (error) throw error;
      }
    },
    onSuccess: (_, eqId) => {
      toast.success(attached.has(eqId) ? "Removed from this job" : "Attached to this job");
      qc.invalidateQueries({ queryKey: ["wo", wo.id] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  if (isLoading) return <p className="p-4 text-sm text-muted-foreground">Loading equipment…</p>;

  const card = (e: Eq) => {
    const on = attached.has(e.id);
    const retired = e.status === "removed" || e.status === "replaced";
    return (
      <li key={e.id} className={cn("rounded-lg border bg-card", on && "border-primary ring-1 ring-primary", retired && "opacity-70")}>
        <div className="p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {e.name ?? e.equipment_type}
                {e.name && <span className="ml-1.5 font-normal text-muted-foreground">· {e.equipment_type}</span>}
                {retired && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{statusLabel(e.status)}</span>}
              </p>
              <p className="text-xs text-muted-foreground">{[EQUIPMENT_CATEGORY_LABEL[e.category], mode === "office" && e.category_review ? "Review category" : null, e.manufacturer, e.building_location].filter(Boolean).join(" · ") || "—"}</p>
              <p className="mt-1 break-all font-mono text-xs">M: {e.model || "—"} · S: {e.serial || "—"}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {e.install_date ? `Installed ${fmtDate(e.install_date)}` : "No install date"}
                {e.warranty_expires && (
                  <span className={cn("ml-2", new Date(e.warranty_expires) < new Date() ? "text-destructive" : "text-success")}>
                    Warranty {new Date(e.warranty_expires) < new Date() ? "expired" : "until"} {fmtDate(e.warranty_expires)}
                  </span>
                )}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant={on ? "secondary" : "outline"}
              className="min-h-11 shrink-0"
              aria-pressed={on}
              disabled={toggle.isPending}
              onClick={() => toggle.mutate(e.id)}
            >
              {on && <Check />} {on ? "On this job" : "Attach"}
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setOpen(open === e.id ? null : e.id)}>
              <ChevronDown className={cn("transition-transform", open === e.id && "rotate-180")} /> Details & history
            </Button>
            <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setEditing(editing === e.id ? null : e.id)}>
              <Pencil /> Edit
            </Button>
          </div>
        </div>
        {editing === e.id && <EquipmentEditForm eq={e} onDone={() => setEditing(null)} />}
        {open === e.id && <EquipmentDetails eq={e} mode={mode} large={large} />}
      </li>
    );
  };

  // Tech: once units are attached, collapse to a one-line summary that expands on tap.
  if (mode === "tech" && !expanded && attached.size > 0) {
    const names = wo.work_order_equipment.map((x) => x.equipment?.name ?? x.equipment?.equipment_type).filter(Boolean).join(", ");
    return (
      <button type="button" onClick={() => setExpanded(true)} className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-md border bg-card px-3 text-left text-sm">
        <span className="min-w-0 truncate"><b>{attached.size} unit{attached.size === 1 ? "" : "s"}:</b> {names || "attached"}</span>
        <span className="shrink-0 text-xs text-muted-foreground">Change</span>
      </button>
    );
  }

  const attachedUnits = mode === "tech" ? visible.filter((e) => attached.has(e.id)) : visible;
  const availableUnits = mode === "tech" ? visible.filter((e) => !attached.has(e.id)) : [];
  return (
    <div className="min-w-0 space-y-2">
      <EquipmentCategoryTabs items={data ?? []} value={category} onChange={setCategory} />
      {mode === "office" && !visible.length && !!data?.length && <p className="py-3 text-sm text-muted-foreground">No units in this category.</p>}
      <p className="px-1 text-xs text-muted-foreground">
        {attached.size} of {data?.length ?? 0} unit{(data?.length ?? 0) === 1 ? "" : "s"} at this address attached to this job.
      </p>
      {!data?.length && <p className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">No equipment on file for this address yet.</p>}
      <ul className="space-y-2">{attachedUnits.map(card)}</ul>
      {mode === "tech" && !attachedUnits.length && !!data?.length && <p className="py-2 text-sm text-muted-foreground">No attached units in this category.</p>}
      {mode === "tech" && availableUnits.length > 0 && (
        <>
          <Button type="button" variant="outline" size={large ? "lg" : "sm"} className={cn(large && "h-12 w-full")} onClick={() => setShowAvailable(!showAvailable)}>
            <Plus /> {showAvailable ? "Hide other units at this address" : `Add another unit (${availableUnits.length})`}
          </Button>
          {showAvailable && <ul className="space-y-2">{availableUnits.map(card)}</ul>}
        </>
      )}
      {!adding && (
        <Button type="button" variant="outline" size={large ? "lg" : "sm"} className={cn(large && "h-12 w-full")} onClick={() => setAdding(true)}>
          <Plus /> Add equipment found on site
        </Button>
      )}
      {mode === "tech" && attached.size > 0 && (
        <Button type="button" variant="ghost" size="sm" onClick={() => { setExpanded(false); setShowAvailable(false); }}>Done</Button>
      )}
      <EquipmentDialog key={`${adding}:${category}`} defaultCategory={category === "all" ? undefined : category} open={adding} onOpenChange={setAdding} locationId={wo.location_id} workOrderId={wo.id} large={large} />
    </div>
  );
}

export function EquipmentEditForm({ eq, onDone }: { eq: Eq; onDone: () => void }) {
  const qc = useQueryClient();
  const [category, setCategory] = useState(eq.category);
  const [type, setType] = useState(eq.equipment_type);
  const save = useMutation({
    mutationFn: async (fd: FormData) => {
      const g = (k: string) => String(fd.get(k) ?? "").trim() || null;
      const patch = {
        category: isEquipmentCategory(g("category")) ? category : eq.category, category_review: false,
        equipment_type: g("equipment_type") ?? eq.equipment_type,
        name: g("name"),
        manufacturer: g("manufacturer"), model: g("model"), serial: g("serial"),
        building_location: g("building_location"), capacity: g("capacity"), refrigerant: g("refrigerant"),
        install_date: g("install_date"), warranty_expires: g("warranty_expires"),
        notes: g("notes"), status: g("status") ?? eq.status,
      };
      requireWritten(await supabase.from("equipment").update(patch).eq("id", eq.id).select("id").single());
    },
    onSuccess: () => {
      toast.success("Equipment updated");
      qc.invalidateQueries({ queryKey: ["equipment"] });
      onDone();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const F = ({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) => (
    <div className={cn("space-y-1", full && "sm:col-span-2")}><Label className="text-xs text-muted-foreground">{label}</Label>{children}</div>
  );
  return (
    <form
      className="grid grid-cols-1 gap-3 border-t bg-muted/30 p-3 sm:grid-cols-2"
      onSubmit={(e) => { e.preventDefault(); save.mutate(new FormData(e.currentTarget)); }}
    >
      <F label="Type" full>
        <select name="equipment_type" value={type} onChange={(e) => { setType(e.target.value); const suggestion = suggestEquipmentCategory(e.target.value); if (!suggestion.review) setCategory(suggestion.category); }} className={sel}>{EQ_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
      </F>
      <F label="Category" full><EquipmentCategorySelect value={category} onChange={setCategory} />{eq.category_review && <p className="text-sm text-muted-foreground">Review suggested category</p>}</F>
      <F label="Name / label" full><Input name="name" defaultValue={eq.name ?? ""} className="h-10" maxLength={100} placeholder="e.g. Walk-in Cooler #2" /></F>
      <F label="Make"><Input name="manufacturer" defaultValue={eq.manufacturer ?? ""} className="h-10" maxLength={100} /></F>
      <F label="Location in building"><Input name="building_location" defaultValue={eq.building_location ?? ""} className="h-10" maxLength={100} placeholder="Roof, kitchen, walk-in…" /></F>
      <F label="Model #"><Input name="model" defaultValue={eq.model ?? ""} className="h-10 font-mono" maxLength={100} autoCapitalize="characters" /></F>
      <F label="Serial #"><Input name="serial" defaultValue={eq.serial ?? ""} className="h-10 font-mono" maxLength={100} autoCapitalize="characters" /></F>
      <F label="Capacity / tonnage"><Input name="capacity" defaultValue={eq.capacity ?? ""} className="h-10" maxLength={50} /></F>
      <F label="Refrigerant"><Input name="refrigerant" defaultValue={eq.refrigerant ?? ""} className="h-10" maxLength={30} /></F>
      <F label="Install date"><Input name="install_date" type="date" defaultValue={eq.install_date ?? ""} className="h-10 w-full" /></F>
      <F label="Warranty expires"><Input name="warranty_expires" type="date" defaultValue={eq.warranty_expires ?? ""} className="h-10 w-full" /></F>
      <F label="Status" full>
        <select name="status" defaultValue={eq.status} className={sel}>
          {[...new Set([eq.status, ...STATUS])].map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
        <p className="text-[11px] text-muted-foreground">Removed/replaced units stay on file for history. Only the office can delete a unit.</p>
      </F>
      <F label="Notes" full><Input name="notes" defaultValue={eq.notes ?? ""} className="h-10" maxLength={1000} /></F>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" className="min-h-11" disabled={save.isPending}>{save.isPending ? "Saving…" : "Save changes"}</Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}

function EquipmentDetails({ eq, mode, large }: { eq: Eq; mode: "office" | "tech"; large: boolean }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { data: urls } = useSignedUrls(eq.data_plate_path ? [eq.data_plate_path] : []);

  const history = useQuery({
    queryKey: ["eq-history", eq.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("service_history", { _equipment: eq.id });
      if (error) throw error;
      return data ?? [];
    },
  });
  const photos = useQuery({
    queryKey: ["eq-photos", eq.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("work_order_photos").select("*").eq("equipment_id", eq.id).order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });
  const audit = useQuery({
    queryKey: ["eq-audit", eq.id],
    enabled: mode === "office",
    queryFn: async () => {
      const { data, error } = await supabase.from("audit_log").select("id, action, created_at, details, actor").eq("entity", "equipment").eq("entity_id", eq.id).order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      const rows = data ?? [];
      const ids = [...new Set(rows.map((r) => r.actor).filter(Boolean))] as string[];
      const names = new Map<string, string>();
      if (ids.length) {
        const { data: profs } = await supabase.from("profiles").select("id, full_name").in("id", ids);
        for (const p of profs ?? []) if (p.full_name) names.set(p.id, p.full_name);
      }
      return rows.map((r) => ({ ...r, actorName: r.actor ? names.get(r.actor) : undefined }));
    },
  });

  const lastServiced = history.data?.find((h) => h.completed_at)?.completed_at ?? null;

  async function uploadPlate(file: File) {
    setBusy(true);
    try {
      const path = `equipment/${eq.id}/plate-${rid()}.jpg`;
      await uploadMedia(path, await compressImage(file));
      requireWritten(await supabase.from("equipment").update({ data_plate_path: path }).eq("id", eq.id).select("id").single());
      toast.success("Data plate photo saved");
      qc.invalidateQueries({ queryKey: ["equipment"] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4 border-t bg-muted/30 p-3">
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Data plate</p>
        {urls?.[eq.data_plate_path!] && <img src={urls[eq.data_plate_path!]} alt="Data plate" className="mb-2 max-h-48 rounded-md border object-contain" />}
        <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Camera /> {eq.data_plate_path ? "Replace data plate photo" : "Photograph data plate"}
        </Button>
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadPlate(f); e.target.value = ""; }} />
      </div>
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Service history{lastServiced ? ` · last serviced ${fmtDateTime(lastServiced)}` : ""}</p>
        {history.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !history.data?.length ? (
          <p className="text-sm text-muted-foreground">No past visits for this unit.</p>
        ) : (
          <ul className="divide-y rounded-md border bg-card text-sm">
            {history.data.slice(0, 10).map((h) => (
              <li key={h.work_order_id} className="p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium">{h.number}</span>
                  <span className="text-xs text-muted-foreground">{h.completed_at ? fmtDate(h.completed_at) : h.scheduled_date ? fmtDate(h.scheduled_date) : "—"} · {h.status.replace(/_/g, " ")}</span>
                </div>
                {h.completion_notes && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{h.completion_notes}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Photos</p>
        {photos.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !photos.data?.length ? (
          <p className="text-sm text-muted-foreground">No photos tagged to this unit yet.</p>
        ) : <PhotoGallery photos={photos.data} large={large} />}
      </div>
      {mode === "office" && (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Change log</p>
          {audit.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : !audit.data?.length ? (
            <p className="text-sm text-muted-foreground">No changes recorded.</p>
          ) : (
            <ul className="divide-y rounded-md border bg-card text-xs">
              {audit.data.map((a) => {
                const d = a.details as { old?: Record<string, unknown> | null; new?: Record<string, unknown> | null };
                const changed = d.old && d.new
                  ? Object.keys(d.new).filter((k) => JSON.stringify(d.old?.[k]) !== JSON.stringify(d.new?.[k]) && !["updated_at"].includes(k))
                  : [];
                return (
                  <li key={a.id} className="p-2">
                    <p className="font-medium">{a.action} · {fmtDateTime(a.created_at)}{a.actorName ? ` · ${a.actorName}` : ""}</p>
                    {changed.length > 0 && (
                      <p className="mt-0.5 text-muted-foreground">
                        {changed.map((k) => `${k.replace(/_/g, " ")}: ${String(d.old?.[k] ?? "—")} → ${String(d.new?.[k] ?? "—")}`).join("; ")}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
