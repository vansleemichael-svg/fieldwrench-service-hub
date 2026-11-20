import { useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Camera, Check, Plus } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { locationEquipmentQuery } from "@/lib/data";
import { compressImage, rid, uploadMedia } from "@/lib/media";
import { useMe } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { requireWritten } from "@/lib/writeSafety";

import { EquipmentCategorySelect, EquipmentCategoryTabs, useEquipmentCategory } from "./EquipmentCategories";
import { EQUIPMENT_CATEGORY_LABEL, filterEquipment, suggestEquipmentCategory, type EquipmentCategory } from "@/lib/equipmentCategories";

export const EQ_TYPES = ["Condenser", "Heat Pump", "Furnace", "Air Handler", "Split System Air Handler", "Rooftop Unit", "Split System", "Boiler", "Mini Split", "Water Heater", "Thermostat", "Walk-in Cooler", "Walk-in Freezer", "Reach-in", "Ice Machine", "Hood", "Exhaust Fan", "Make-up Air", "Fryer", "Oven", "Grill", "Toaster", "Griddle", "Warmer", "Steam Table", "Other"];

/** Equipment at a location; when workOrderId is given, tiles toggle "worked on" without retyping anything. */
export function EquipmentPanel({ locationId, workOrderId, selected, large, linkable }: { locationId: string; workOrderId?: string | undefined; selected?: string[] | undefined; large?: boolean | undefined; linkable?: boolean | undefined }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery(locationEquipmentQuery(locationId));
  const [adding, setAdding] = useState(false);
  const sel = new Set(selected ?? []);
  const [category, setCategory] = useEquipmentCategory(`panel:${workOrderId ?? locationId}`);
  const visible = filterEquipment(data ?? [], category);

  const toggle = useMutation({
    mutationFn: async (eqId: string) => {
      if (!workOrderId) return;
      if (sel.has(eqId)) {
        requireWritten(await supabase.from("work_order_equipment").delete().eq("work_order_id", workOrderId).eq("equipment_id", eqId).select("equipment_id").single());
      } else {
        const { error } = await supabase.from("work_order_equipment").insert({ work_order_id: workOrderId, equipment_id: eqId });
        if (error) throw error;
      }
    },
    onSuccess: () => workOrderId && qc.invalidateQueries({ queryKey: ["wo", workOrderId] }),
    onError: (e) => toast.error((e as Error).message),
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading equipment…</p>;
  return (
    <div className="min-w-0 space-y-2">
      <EquipmentCategoryTabs items={data ?? []} value={category} onChange={setCategory} />
      {!visible.length && !!data?.length && <p className="py-2 text-sm text-muted-foreground">No units in this category.</p>}
      {!data?.length && <p className="py-2 text-sm text-muted-foreground">No equipment on file for this address.</p>}
      <div className={cn("grid min-w-0 grid-cols-1 gap-2", !large && "sm:grid-cols-2")}>
        {visible.map((e) => {
          const on = sel.has(e.id);
          const body = (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate font-medium">{e.name ?? e.equipment_type}</span>
                {workOrderId && (
                  <span className={cn("grid h-5 w-5 place-items-center rounded-full border", on && "border-primary bg-primary text-primary-foreground")}>
                    {on && <Check className="h-3 w-3" />}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{[EQUIPMENT_CATEGORY_LABEL[e.category], e.manufacturer, e.capacity, e.refrigerant].filter(Boolean).join(" · ")}</p>
              <p className="mt-1 break-all font-mono text-xs">M: {e.model || "—"}</p>
              <p className="break-all font-mono text-xs">S: {e.serial || "—"}</p>
              {e.warranty_expires && (
                <p className={cn("mt-1 text-[11px]", new Date(e.warranty_expires) < new Date() ? "text-destructive" : "text-success")}>
                  Warranty {new Date(e.warranty_expires) < new Date() ? "expired" : "until"} {fmtDate(e.warranty_expires)}
                </p>
              )}
            </>
          );
          const cls = cn("block w-full min-w-0 rounded-md border bg-card p-3 text-left text-sm transition-colors", on && "border-primary ring-1 ring-primary", large && "p-4");
          if (workOrderId)
            return (
              <button key={e.id} type="button" className={cls} onClick={() => toggle.mutate(e.id)} aria-pressed={on}>
                {body}
              </button>
            );
          return linkable ? (
            <Link key={e.id} to="/equipment/$id" params={{ id: e.id }} className={cn(cls, "hover:border-foreground/30")}>
              {body}
            </Link>
          ) : (
            <div key={e.id} className={cls}>
              {body}
            </div>
          );
        })}
      </div>
      {!adding && <Button type="button" variant="outline" size={large ? "lg" : "sm"} className={cn(large && "h-12 w-full")} onClick={() => setAdding(true)}>
        <Plus /> Add equipment
      </Button>}
      <EquipmentDialog key={`${adding}:${category}`} open={adding} onOpenChange={setAdding} locationId={locationId} workOrderId={workOrderId} large={large} defaultCategory={category === "all" ? undefined : category} />
    </div>
  );
}

const eqSchema = z.object({
  category: z.enum(["hvac", "exhaust", "refrigeration", "hot_side"]),
  equipment_type: z.string().min(1, "Type is required"),
  name: z.string().max(100).optional(),
  manufacturer: z.string().max(100).optional(),
  model: z.string().max(100).optional(),
  serial: z.string().max(100).optional(),
  capacity: z.string().max(50).optional(),
  refrigerant: z.string().max(30).optional(),
  building_location: z.string().max(100).optional(),
  install_date: z.string().optional(),
  warranty_expires: z.string().optional(),
  notes: z.string().max(1000).optional(),
});

export function EquipmentDialog({ open, onOpenChange, locationId, workOrderId, large, defaultCategory }: { open: boolean; onOpenChange: (o: boolean) => void; locationId: string; workOrderId?: string | undefined; large?: boolean | undefined; defaultCategory?: EquipmentCategory | undefined }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const [category, setCategory] = useState<EquipmentCategory>(defaultCategory ?? "hvac");
  const [type, setType] = useState(EQ_TYPES.find((t) => suggestEquipmentCategory(t).category === (defaultCategory ?? "hvac")) ?? "Other");
  const [plate, setPlate] = useState<File | null>(null);
  const formId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const save = useMutation({
    mutationFn: async (fd: FormData) => {
      const raw = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v).trim() || undefined]));
      const parsed = eqSchema.parse(raw);
      const { data, error } = await supabase
        .from("equipment")
        .insert({ category: parsed.category, category_review: false, equipment_type: parsed.equipment_type, name: parsed.name ?? null, manufacturer: parsed.manufacturer ?? null, model: parsed.model ?? null, serial: parsed.serial ?? null, capacity: parsed.capacity ?? null, refrigerant: parsed.refrigerant ?? null, building_location: parsed.building_location ?? null, notes: parsed.notes ?? null, install_date: parsed.install_date || null, warranty_expires: parsed.warranty_expires || null, location_id: locationId, created_by: me?.userId ?? null })
        .select("id")
        .single();
      if (error) throw error;
      if (plate) {
        const path = `equipment/${data.id}/plate-${rid()}.jpg`;
        await uploadMedia(path, await compressImage(plate));
        requireWritten(await supabase.from("equipment").update({ data_plate_path: path }).eq("id", data.id).select("id").single());
      }
      if (workOrderId) requireWritten(await supabase.from("work_order_equipment").insert({ work_order_id: workOrderId, equipment_id: data.id }).select("equipment_id").single());
    },
    onSuccess: () => {
      toast.success("Equipment added");
      setPlate(null);
      qc.invalidateQueries({ queryKey: ["equipment"] });
      if (workOrderId) qc.invalidateQueries({ queryKey: ["wo", workOrderId] });
      onOpenChange(false);
    },
    onError: (e) => toast.error(e instanceof z.ZodError ? e.issues[0]?.message ?? "Invalid input" : (e as Error).message),
  });
  const h = large ? "h-12 text-base" : "";
  if (!open) return null;
  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3 sm:p-4">
        <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Add equipment</h3><Button type="button" variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button></div>
        <form
          id={formId}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(new FormData(e.currentTarget));
          }}
        >
          <div className="sm:col-span-2 space-y-1">
            <Label>Type</Label>
            <select name="equipment_type" value={type} onChange={(e) => { setType(e.target.value); const suggestion = suggestEquipmentCategory(e.target.value); if (!suggestion.review) setCategory(suggestion.category); }} required className={cn("h-9 w-full rounded-md border bg-background px-2 text-sm", h)}>
              {EQ_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2 space-y-1"><Label>Category</Label><EquipmentCategorySelect value={category} onChange={setCategory} /></div>
          <div className="sm:col-span-2 space-y-1">
            <Label htmlFor="eq-name">Name / label <span className="font-normal text-muted-foreground">(optional, e.g. Walk-in Cooler #2)</span></Label>
            <Input id="eq-name" name="name" maxLength={100} className={h} />
          </div>
          {[
            ["manufacturer", "Manufacturer"],
            ["capacity", "Capacity / tonnage"],
            ["model", "Model #"],
            ["serial", "Serial #"],
            ["refrigerant", "Refrigerant"],
            ["building_location", "Location in building"],
          ].map(([n, l]) => (
            <div key={n} className="space-y-1">
              <Label htmlFor={`eq-${n}`}>{l}</Label>
              <Input id={`eq-${n}`} name={n} className={cn(h, (n === "model" || n === "serial") && "font-mono")} autoCapitalize="characters" />
            </div>
          ))}
          <div className="space-y-1">
            <Label htmlFor="eq-inst">Install date</Label>
            <Input id="eq-inst" type="date" name="install_date" className={cn("w-full", h)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="eq-war">Warranty expires</Label>
            <Input id="eq-war" type="date" name="warranty_expires" className={cn("w-full", h)} />
          </div>
          <div className="sm:col-span-2 space-y-1">
            <Label htmlFor="eq-notes">Notes</Label>
            <Input id="eq-notes" name="notes" className={h} />
          </div>
          <div className="sm:col-span-2">
            <Button type="button" variant="outline" className={cn("w-full", large && "h-12")} onClick={() => fileRef.current?.click()}>
              <Camera /> {plate ? `Data plate: ${plate.name}` : "Photograph data plate"}
            </Button>
            <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => setPlate(e.target.files?.[0] ?? null)} />
          </div>
        </form>
          <Button type="submit" form={formId} disabled={save.isPending} className={cn("w-full sm:w-auto", large && "h-12")}>
            {save.isPending ? "Saving…" : "Save equipment"}
          </Button>
    </div>
  );
}
