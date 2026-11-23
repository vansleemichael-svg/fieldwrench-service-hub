import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Layers, Package, Pencil, Plus, ScanLine, Search, Trash2 } from "lucide-react";
import { CameraScanner } from "./CameraScanner";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { More } from "@/components/fw/common";
import { useMe, useSettings } from "@/lib/auth";
import { useJobGroups, usePriceBookSearch, type WoDetail } from "@/lib/data";
import { levelPricesFor, useLookups } from "@/lib/lookups";
import { priceAtLevel, resolveLevelId } from "@/lib/pricing";
import { CATEGORY_LABEL, categoryToLineType, fmtMoney, LINE_TYPE_LABEL, lineTotals, type LineType, type PbCategory } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requireWritten } from "@/lib/writeSafety";
import type { Database } from "@/integrations/supabase/types";

type Item = Database["public"]["Functions"]["parts_catalog"]["Returns"][number];
type Line = WoDetail["work_order_line_items"][number];

export function useWoLevel(wo: WoDetail) {
  const { data: lk } = useLookups();
  const id = resolveLevelId(wo.price_level_id, wo.customers?.price_level_id, lk?.defaultLevelId);
  return { levelId: id, levelName: lk?.priceLevels.find((l) => l.id === id)?.name ?? "Base price" };
}

/** Inventory location used for "Current Location" qty: the tech's truck, else the first warehouse. */
function useCurrentInvLocation() {
  const { data: me } = useMe();
  const { data: lk } = useLookups();
  const locs = lk?.inventoryLocations ?? [];
  return locs.find((l) => l.kind === "truck" && l.employee_id === me?.employeeId) ?? locs.find((l) => l.kind === "warehouse") ?? null;
}

export function TimeMaterial({ wo, readOnly, large }: { wo: WoDetail; readOnly?: boolean; large?: boolean }) {
  const qc = useQueryClient();
  const { data: settings } = useSettings();
  const { levelName } = useWoLevel(wo);
  const [form, setFormRaw] = useState<{ mode: "add" | "edit" | "view"; line?: Line } | null>(null);
  const [panel, setPanelRaw] = useState<"task" | null>(null);
  const [armed, setArmed] = useState<string | null>(null);
  const setForm = (f: typeof form) => { setPanelRaw(null); setFormRaw(f); };
  const setPanel = (p: typeof panel) => { setFormRaw(null); setPanelRaw((cur) => (cur === p ? null : p)); };
  const del = (id: string) => { if (armed === id) { setArmed(null); remove.mutate(id); } else setArmed(id); };
  const lines = [...wo.work_order_line_items].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const itemIds = [...new Set(lines.map((l) => l.price_book_item_id).filter(Boolean))] as string[];
  const items = useQuery({
    queryKey: ["line-items-pb", itemIds],
    enabled: itemIds.length > 0,
    queryFn: async () => (await supabase.rpc("parts_catalog").select("id,part_number,unit").in("id", itemIds)).data ?? [],
  });
  const byId = new Map((items.data ?? []).map((i) => [i.id, i]));
  const totals = lineTotals(lines, Number(settings?.tax_rate ?? 0));
  const remove = useMutation({
    mutationFn: async (id: string) => {
      requireWritten(await supabase.from("work_order_line_items").delete().eq("id", id).select("id").single());
    },
    onSuccess: () => { toast.success("Line removed"); qc.invalidateQueries({ queryKey: ["wo", wo.id] }); },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {!readOnly && (
          <>
            <Button size={large ? "lg" : "sm"} onClick={() => setForm(form?.mode === "add" ? null : { mode: "add" })}><Plus /> Add item</Button>
            <Button size={large ? "lg" : "sm"} variant={panel === "task" ? "secondary" : "outline"} onClick={() => setPanel("task")}><Layers /> Task group</Button>
          </>
        )}
        <span className="ml-auto rounded-md bg-muted px-2 py-1 text-xs text-muted-foreground">Price level: <b className="text-foreground">{levelName}</b></span>
      </div>

      {form && <LineForm key={form.line?.id ?? form.mode} wo={wo} mode={form.mode} line={form.line} onClose={() => setFormRaw(null)} large={large} />}
      {panel === "task" && <TaskGroupInline wo={wo} onDone={() => setPanelRaw(null)} large={large} />}
      {lines.length === 0 ? (
        <p className="rounded-md border border-dashed py-6 text-center text-sm text-muted-foreground">No time or material yet.</p>
      ) : (
        <>
          {/* mobile cards */}
          <ul className="divide-y rounded-md border md:hidden">
            {lines.map((l) => {
              const it = l.price_book_item_id ? byId.get(l.price_book_item_id) : undefined;
              return (
                <li key={l.id} className="flex items-start gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-xs text-muted-foreground">{it?.part_number ?? "—"}</p>
                    <p className="text-sm font-medium">{l.description}</p>
                    <p className="tabular text-xs text-muted-foreground">{Number(l.qty)} {it?.unit ?? ""} × {fmtMoney(l.unit_price)}{l.serial_number ? ` · S/N ${l.serial_number}` : ""}</p>
                  </div>
                  <span className="tabular text-sm font-semibold">{fmtMoney(Number(l.qty) * Number(l.unit_price))}</span>
                  <RowActions readOnly={readOnly} onView={() => setForm({ mode: "view", line: l })} onEdit={() => setForm({ mode: "edit", line: l })} armed={armed === l.id} onDelete={() => del(l.id)} />
                </li>
              );
            })}
          </ul>
          <table className="hidden w-full text-sm md:table">
            <thead>
              <tr className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
                <th className="px-2 py-2 font-medium">Item Code</th><th className="px-2 py-2 font-medium">Description</th>
                <th className="px-2 py-2 text-right font-medium">Qty</th><th className="px-2 py-2 text-right font-medium">Price</th>
                <th className="px-2 py-2 font-medium">Unit</th><th className="px-2 py-2 text-right font-medium">Amount</th><th className="w-24" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => {
                const it = l.price_book_item_id ? byId.get(l.price_book_item_id) : undefined;
                return (
                  <tr key={l.id} className="border-b">
                    <td className="px-2 py-1.5 font-mono text-xs">{it?.part_number ?? "—"}</td>
                    <td className="px-2 py-1.5">{l.description}{(l.model_number || l.serial_number) && <span className="block font-mono text-[11px] text-muted-foreground">M: {l.model_number ?? "—"} · S: {l.serial_number ?? "—"}</span>}{l.do_not_print && <span className="ml-1 text-[10px] uppercase text-muted-foreground">(not printed)</span>}</td>
                    <td className="tabular px-2 py-1.5 text-right">{Number(l.qty)}</td>
                    <td className="tabular px-2 py-1.5 text-right">{fmtMoney(l.unit_price)}</td>
                    <td className="px-2 py-1.5 text-xs">{it?.unit ?? ""}</td>
                    <td className="tabular px-2 py-1.5 text-right font-medium">{fmtMoney(Number(l.qty) * Number(l.unit_price))}</td>
                    <td className="px-2 py-1.5"><RowActions readOnly={readOnly} onView={() => setForm({ mode: "view", line: l })} onEdit={() => setForm({ mode: "edit", line: l })} armed={armed === l.id} onDelete={() => del(l.id)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      <dl className="tabular ml-auto w-60 space-y-0.5 text-sm">
        <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd>{fmtMoney(totals.subtotal)}</dd></div>
        <div className="flex justify-between"><dt className="text-muted-foreground">Tax</dt><dd>{fmtMoney(totals.tax)}</dd></div>
        <div className="flex justify-between border-t pt-1 font-semibold"><dt>Total</dt><dd>{fmtMoney(totals.total)}</dd></div>
      </dl>
    </div>
  );
}

function RowActions({ readOnly, onView, onEdit, onDelete, armed }: { readOnly?: boolean | undefined; armed?: boolean; onView: () => void; onEdit: () => void; onDelete: () => void }) {
  const { data: me } = useMe();
  const canDelete = !!me?.can("delete_financials");
  return (
    <div className="flex justify-end gap-0.5">
      {!readOnly && <button aria-label="Edit line" onClick={onEdit} className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><Pencil className="h-4 w-4" /></button>}
      <button aria-label="View line" onClick={onView} className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"><Eye className="h-4 w-4" /></button>
      {!readOnly && canDelete && (armed
        ? <button onClick={onDelete} className="rounded bg-destructive px-2 py-1 text-xs font-medium text-destructive-foreground">Delete?</button>
        : <button aria-label="Delete line" onClick={onDelete} className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive"><Trash2 className="h-4 w-4" /></button>)}
    </div>
  );
}

const ITEM_TYPES: LineType[] = ["labor", "material", "service_call", "other"];

function LineForm({ wo, mode, line, onClose, large }: { wo: WoDetail; mode: "add" | "edit" | "view"; line?: Line | undefined; onClose: () => void; large?: boolean | undefined }) {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { levelId } = useWoLevel(wo);
  const eqs = wo.work_order_equipment.map((e) => e.equipment).filter(Boolean) as NonNullable<WoDetail["work_order_equipment"][number]["equipment"]>[];
  const ro = mode === "view";
  const [picker, setPicker] = useState(false);
  const [barcode, setBarcode] = useState(false);
  const [camera, setCamera] = useState(false);
  const onScan = useCallback((code: string) => { setCamera(false); void lookupCodeRef.current(code); }, []);
  const lookupCodeRef = useRef<(c: string) => Promise<void>>(async () => {});
  const codeRef = useRef<HTMLInputElement>(null);
  const [v, setV] = useState({
    price_book_item_id: line?.price_book_item_id ?? null as string | null,
    code: "",
    description: line?.description ?? "",
    line_type: (line?.line_type ?? "material") as LineType,
    unit_cost: Number(line?.unit_cost ?? 0),
    qty: Number(line?.qty ?? 1),
    unit_price: Number(line?.unit_price ?? 0),
    unit: "EA",
    equipment_id: line?.equipment_id ?? (eqs.length === 1 ? eqs[0]!.id : null) as string | null,
    model_number: line?.model_number ?? (eqs.length === 1 ? eqs[0]!.model ?? "" : ""),
    serial_number: line?.serial_number ?? (eqs.length === 1 ? eqs[0]!.serial ?? "" : ""),
    notes: line?.notes ?? "",
    tax1: line?.tax1 ?? false, tax2: line?.tax2 ?? false, tax3: line?.tax3 ?? false,
    do_not_print: line?.do_not_print ?? false,
  });
  useEffect(() => {
    if (!line?.price_book_item_id) return;
    supabase.rpc("parts_catalog").select("part_number,unit").eq("id", line.price_book_item_id).maybeSingle().then(({ data }) => data && setV((s) => ({ ...s, code: data.part_number ?? "", unit: data.unit })));
  }, [line?.price_book_item_id]);

  async function applyItem(it: Item) {
    const lp = await levelPricesFor([it.id]);
    const isMat = it.category === "material" || it.category === "motor";
    setV((s) => ({ ...s, price_book_item_id: it.id, code: it.part_number ?? "", description: it.name, line_type: categoryToLineType(it.category), unit_cost: Number(it.cost ?? 0), unit_price: priceAtLevel(it, levelId, lp), unit: it.unit, tax1: isMat ? it.taxable : s.tax1 }));
  }
  async function lookupCode(raw?: string) {
    const c = (raw ?? v.code).trim();
    if (!c) return;
    if (raw !== undefined) setV((s) => ({ ...s, code: c }));
    const { data } = await supabase.rpc("parts_catalog").select("*").ilike("part_number", c).limit(1).maybeSingle();
    if (data) { await applyItem(data); toast.success(`Found ${data.part_number}`); } else toast.error(`No item with code ${c}`);
  }
  lookupCodeRef.current = lookupCode;
  const pickEq = (id: string) => {
    const e = eqs.find((x) => x.id === id);
    setV((s) => ({ ...s, equipment_id: id || null, model_number: e?.model ?? "", serial_number: e?.serial ?? "" }));
  };

  const save = useMutation({
    mutationFn: async (closeAfter: boolean) => {
      if (!v.description.trim()) throw new Error("Description is required");
      if (!(v.qty > 0)) throw new Error("Quantity must be greater than zero");
      const row = {
        price_book_item_id: v.price_book_item_id, description: v.description.trim(), line_type: v.line_type, unit_cost: v.unit_cost, qty: v.qty, unit_price: v.unit_price,
        equipment_id: v.equipment_id, model_number: v.model_number || null, serial_number: v.serial_number || null, notes: v.notes || null, item_type: v.line_type,
        tax1: v.tax1, tax2: v.tax2, tax3: v.tax3, taxable: v.tax1 || v.tax2 || v.tax3, do_not_print: v.do_not_print,
      };
      requireWritten(line
        ? await supabase.from("work_order_line_items").update(row).eq("id", line.id).select("id").single()
        : await supabase.from("work_order_line_items").insert({ ...row, work_order_id: wo.id, added_by: me?.userId ?? null }).select("id").single());
      return closeAfter;
    },
    onSuccess: (closeAfter) => {
      toast.success(line ? "Line updated" : "Line added");
      qc.invalidateQueries({ queryKey: ["wo", wo.id] });
      qc.invalidateQueries({ queryKey: ["pb-search"] });
      if (closeAfter || line) onClose();
      else setV((s) => ({ ...s, price_book_item_id: null, code: "", description: "", qty: 1, unit_price: 0, unit_cost: 0, notes: "" }));
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const h = large ? "h-11 text-base" : "h-9";
  const sel = cn("w-full rounded-md border bg-background px-2 text-sm", h);

  const eqName = eqs.find((e) => e.id === v.equipment_id);
  return (
    <div className="space-y-3 rounded-lg border bg-muted/30 p-3 sm:p-4">
      <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">{mode === "add" ? "Add item" : mode === "edit" ? "Edit item" : "Item"}</h3><Button variant="ghost" size="sm" onClick={onClose}>Close</Button></div>
      <fieldset disabled={ro} className="grid grid-cols-2 gap-3">
        <div className="col-span-2 space-y-1">
          <div className="flex items-center justify-between"><Label htmlFor="tm-code">Item code</Label><label className="flex items-center gap-1.5 text-xs text-muted-foreground"><input type="checkbox" checked={barcode} onChange={(e) => { setBarcode(e.target.checked); setTimeout(() => codeRef.current?.focus(), 0); }} />Scan barcode</label></div>
          <div className="flex gap-2">
            <Input id="tm-code" ref={codeRef} value={v.code} onChange={(e) => setV({ ...v, code: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); lookupCode(); } }} onBlur={() => barcode && lookupCode()} placeholder={barcode ? "Scan or type, then Enter" : "Item code"} className={cn("font-mono", h)} autoCapitalize="characters" />
            {large && !ro && <Button type="button" variant={camera ? "secondary" : "outline"} className={h} aria-label="Scan barcode with camera" onClick={() => setCamera(!camera)}><ScanLine /> Scan</Button>}
            <Button type="button" variant={picker ? "secondary" : "outline"} className={h} onClick={() => setPicker(!picker)}><Search /> Find</Button>
          </div>
        </div>
        {camera && <div className="col-span-2"><CameraScanner onCode={onScan} onClose={() => setCamera(false)} /></div>}
        {picker && <div className="col-span-2"><PartsPicker open levelId={levelId} onOpenChange={setPicker} onPick={(it) => { applyItem(it); setPicker(false); }} /></div>}
        <div className="col-span-2 space-y-1"><Label htmlFor="tm-desc">Description</Label><Input id="tm-desc" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} className={h} maxLength={300} /></div>
        <div className="space-y-1"><Label htmlFor="tm-type-sel">Type</Label><select id="tm-type-sel" value={v.line_type} onChange={(e) => setV({ ...v, line_type: e.target.value as LineType })} className={sel}>{ITEM_TYPES.map((t) => <option key={t} value={t}>{LINE_TYPE_LABEL[t]}</option>)}</select></div>
        <div className="space-y-1"><Label htmlFor="tm-qty">Qty</Label><Input id="tm-qty" type="number" inputMode="decimal" step="0.25" min="0" value={v.qty} onChange={(e) => setV({ ...v, qty: Number(e.target.value) })} className={cn("tabular", h)} /></div>
        <div className="space-y-1"><Label htmlFor="tm-price">Price{v.unit ? ` / ${v.unit}` : ""}</Label><Input id="tm-price" type="number" inputMode="decimal" step="0.01" value={v.unit_price} onChange={(e) => setV({ ...v, unit_price: Number(e.target.value) })} className={cn("tabular", h)} /></div>
        {eqs.length > 1 && (
          <div className="col-span-2 min-w-0 space-y-1">
            <Label htmlFor="tm-eq">Unit</Label>
            <select id="tm-eq" value={v.equipment_id ?? ""} onChange={(e) => pickEq(e.target.value)} className={sel}>
              <option value="">No unit</option>
              {eqs.map((e) => <option key={e.id} value={e.id}>{[e.name ?? e.equipment_type, e.model, e.serial].filter(Boolean).join(" · ")}</option>)}
            </select>
          </div>
        )}
        {eqName && <p className="col-span-2 font-mono text-xs text-muted-foreground">Model {v.model_number || "—"} · Serial {v.serial_number || "—"}</p>}
        <More className="col-span-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label htmlFor="tm-cost">Cost</Label><Input id="tm-cost" type="number" step="0.01" value={v.unit_cost} onChange={(e) => setV({ ...v, unit_cost: Number(e.target.value) })} className={cn("tabular", h)} /></div>
            <div className="space-y-1"><Label htmlFor="tm-unit">Unit</Label><Input id="tm-unit" value={v.unit} readOnly className={cn("bg-muted", h)} /></div>
            <div className="space-y-1"><Label htmlFor="tm-model">Model</Label><Input id="tm-model" value={v.model_number} onChange={(e) => setV({ ...v, model_number: e.target.value })} className={cn("font-mono", h)} /></div>
            <div className="space-y-1"><Label htmlFor="tm-serial">Serial</Label><Input id="tm-serial" value={v.serial_number} onChange={(e) => setV({ ...v, serial_number: e.target.value })} className={cn("font-mono", h)} /></div>
            <div className="col-span-2 space-y-1"><Label htmlFor="tm-notes">Notes</Label><Textarea id="tm-notes" rows={2} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} maxLength={1000} /></div>
            <div className="col-span-2 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {(["tax1", "tax2", "tax3"] as const).map((k, i) => <label key={k} className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />Tax {i + 1}</label>)}
              <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={v.do_not_print} onChange={(e) => setV({ ...v, do_not_print: e.target.checked })} />Hide on printout</label>
            </div>
          </div>
        </More>
      </fieldset>
      <div className="flex items-center justify-between gap-2">
        <span className="tabular text-sm">Amount <b>{fmtMoney(v.qty * v.unit_price)}</b></span>
        {!ro && <Button className={large ? "h-11 px-6" : ""} onClick={() => save.mutate(mode !== "add")} disabled={save.isPending}>{mode === "add" ? "Add" : "Save"}</Button>}
      </div>
    </div>
  );
}

const CATS: (PbCategory | "all")[] = ["all", "labor", "service_call", "material", "motor", "other"];

export function PartsPicker({ open, onOpenChange, onPick, levelId }: { open: boolean; onOpenChange: (o: boolean) => void; onPick: (it: Item) => void; levelId: string | null }) {
  const [term, setTerm] = useState("");
  const [cat, setCat] = useState<PbCategory | "all">("all");
  const cur = useCurrentInvLocation();
  const { data, isFetching } = usePriceBookSearch(term, cat, 100);
  const ids = (data ?? []).map((i) => i.id);
  const extra = useQuery({
    queryKey: ["picker-extra", ids, levelId, cur?.id],
    enabled: open && ids.length > 0,
    placeholderData: (p) => p,
    queryFn: async () => {
      const [lp, st] = await Promise.all([levelPricesFor(ids), cur ? supabase.from("inventory_stock").select("item_id,qty").eq("location_id", cur.id).in("item_id", ids) : Promise.resolve({ data: [] as { item_id: string; qty: number }[] })]);
      return { lp, stock: new Map((st.data ?? []).map((s) => [s.item_id, Number(s.qty)])) };
    },
  });
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-card p-2">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search item code or description…" value={term} onChange={(e) => setTerm(e.target.value)} className="h-11 pl-8 text-base" />
        </div>
        <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value as PbCategory | "all")} className="h-10 rounded-md border bg-background px-2 text-sm">
          {CATS.map((c) => <option key={c} value={c}>{c === "all" ? "All categories" : CATEGORY_LABEL[c]}</option>)}
        </select>
        <div className={cn("max-h-[55vh] overflow-auto rounded-md border", isFetching && "opacity-70")}>
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-left text-xs text-muted-foreground">
              <tr><th className="px-2 py-2 font-medium">Item Code</th><th className="px-2 py-2 font-medium">Description</th><th className="hidden px-2 py-2 text-right font-medium sm:table-cell">Cost</th><th className="px-2 py-2 text-right font-medium">Price</th><th className="hidden px-2 py-2 font-medium sm:table-cell">Units</th><th className="px-2 py-2 text-right font-medium">On Hand</th><th className="hidden px-2 py-2 text-right font-medium sm:table-cell" title={cur?.name}>Current Loc.</th><th /></tr>
            </thead>
            <tbody>
              {data?.map((it) => {
                const oh = Number(it.on_hand);
                const cl = extra.data?.stock.get(it.id);
                return (
                  <tr key={it.id} className="border-t hover:bg-muted/50">
                    <td className="px-2 py-1.5 font-mono text-xs">{it.part_number}</td>
                    <td className="px-2 py-1.5">{it.name}</td>
                    <td className="tabular hidden px-2 py-1.5 text-right text-muted-foreground sm:table-cell">{it.cost == null ? "—" : fmtMoney(it.cost)}</td>
                    <td className="tabular px-2 py-1.5 text-right font-medium">{fmtMoney(priceAtLevel(it, levelId, extra.data?.lp ?? []))}</td>
                    <td className="hidden px-2 py-1.5 text-xs sm:table-cell">{it.unit}</td>
                    <td className={cn("tabular px-2 py-1.5 text-right", oh < 0 && "text-destructive")}>{it.category === "material" || it.category === "motor" ? oh : "—"}</td>
                    <td className={cn("tabular hidden px-2 py-1.5 text-right sm:table-cell", (cl ?? 0) < 0 && "text-destructive")}>{cl ?? "—"}</td>
                    <td className="px-2 py-1"><Button type="button" size="sm" variant="outline" onClick={() => onPick(it)}><Package /> Use</Button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {data?.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">No items match.</p>}
        </div>
        <p className="text-xs text-muted-foreground">Stock location: {cur?.name ?? "none"} · prices at this job's level.</p>
      </div>
  );
}

function TaskGroupInline({ wo, onDone, large }: { wo: WoDetail; onDone: () => void; large?: boolean | undefined }) {
  const [gid, setGid] = useState("");
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: groups } = useJobGroups();
  const { levelId } = useWoLevel(wo);
  const add = useMutation({
    mutationFn: async (gid: string) => {
      const g = groups!.find((x) => x.id === gid)!;
      const ids = g.job_group_line_items.map((l) => l.price_book_item_id).filter(Boolean) as string[];
      const [lp, { data: its }] = await Promise.all([levelPricesFor(ids), ids.length ? supabase.rpc("parts_catalog").select("*").in("id", ids) : Promise.resolve({ data: [] as Item[] })]);
      const m = new Map((its ?? []).map((i) => [i.id, i]));
      if (g.job_group_line_items.length) {
        const { error } = await supabase.from("work_order_line_items").insert(g.job_group_line_items.map((l) => {
          const it = l.price_book_item_id ? m.get(l.price_book_item_id) : undefined;
          return { work_order_id: wo.id, price_book_item_id: l.price_book_item_id, description: l.description, line_type: l.line_type, qty: l.qty, unit_price: it ? priceAtLevel(it, levelId, lp) : l.unit_price, unit_cost: it ? Number(it.cost ?? 0) : 0, taxable: it?.taxable ?? l.line_type === "material", tax1: it?.taxable ?? false, added_by: me?.userId ?? null };
        }));
        if (error) throw error;
      }
      const cur = (Array.isArray(wo.checklist) ? wo.checklist : []) as { label: string; done: boolean }[];
      const have = new Set(cur.map((c) => c.label));
      const next = [...cur, ...g.default_checklist.filter((l) => !have.has(l)).map((label) => ({ label, done: false }))];
      requireWritten(await supabase.from("work_orders").update({ checklist: next, job_group_id: wo.job_group_id ?? g.id }).eq("id", wo.id).select("id").single());
      return g.name;
    },
    onSuccess: (n) => { toast.success(`Added task group “${n}”`); qc.invalidateQueries({ queryKey: ["wo", wo.id] }); onDone(); },
    onError: (e) => toast.error((e as Error).message),
  });
  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
      <Label htmlFor="tg-sel">Task group</Label>
      <div className="flex gap-2">
        <select id="tg-sel" value={gid} onChange={(e) => setGid(e.target.value)} className={cn("min-w-0 flex-1 rounded-md border bg-background px-2 text-sm", large ? "h-11" : "h-9")}>
          <option value="">Choose…</option>
          {groups?.filter((g) => g.active).map((g) => <option key={g.id} value={g.id}>{g.name} ({g.job_group_line_items.length} items, {g.default_checklist.length} checks)</option>)}
        </select>
        <Button className={large ? "h-11" : ""} disabled={!gid || add.isPending} onClick={() => add.mutate(gid)}>Add</Button>
      </div>
      <p className="text-xs text-muted-foreground">Adds its default items (at this job's price level) and checklist.</p>
    </div>
  );
}
