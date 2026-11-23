import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Plus, Search, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { DemoTag, EmptyState, ErrorState, Loading, PageHeader } from "@/components/fw/common";
import { CsvImporter } from "@/components/fw/CsvImporter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { levelPricesFor, useLookups } from "@/lib/lookups";
import { priceAtLevel } from "@/lib/pricing";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CATEGORY_LABEL, fmtMoney, type PbCategory } from "@/lib/format";
import { priceBookSpec } from "@/lib/importers";
import { useMe, useSettings } from "@/lib/auth";
import type { PbItem } from "@/components/fw/PriceBookPicker";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_office/price-book")({
  head: () => ({ meta: [{ title: "Price book — FieldWrench Pro" }, { name: "description", content: "Labor, service calls, parts and motors." }, { property: "og:title", content: "Price book — FieldWrench Pro" }, { property: "og:description", content: "Price book manager." }] }),
  component: PriceBook,
});

const CATS: PbCategory[] = ["labor", "service_call", "material", "motor", "other"];
const PAGE = 100;

function PriceBook() {
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const [cat, setCat] = useState<PbCategory | "all">("all");
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<Partial<PbItem> | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const qc = useQueryClient();
  useEffect(() => {
    const t = setTimeout(() => { setDebounced(term); setPage(0); }, 250);
    return () => clearTimeout(t);
  }, [term]);

  const q = useQuery({
    queryKey: ["pb", debounced, cat, page],
    placeholderData: (p) => p,
    queryFn: async () => {
      let qb = supabase.from("price_book_items").select("*", { count: "exact" }).order("category").order("name").range(page * PAGE, page * PAGE + PAGE - 1);
      if (cat !== "all") qb = qb.eq("category", cat);
      if (debounced.trim()) qb = qb.or(`name.ilike.%${debounced}%,part_number.ilike.%${debounced}%`);
      const { data, error, count } = await qb;
      if (error) throw error;
      return { rows: data, count: count ?? 0 };
    },
  });
  const { data: lk } = useLookups();
  const levels = lk?.priceLevels ?? [];
  const pageIds = (q.data?.rows ?? []).map((r) => r.id);
  const lp = useQuery({ queryKey: ["pb-levels", pageIds], enabled: pageIds.length > 0, placeholderData: (p) => p, queryFn: () => levelPricesFor(pageIds) });
  const isAdmin = !!me?.can("edit_price_book");
  void settings;

  return (
    <div>
      <PageHeader
        title="Price book"
        subtitle={q.data ? `${q.data.count.toLocaleString()} items` : undefined}
        actions={isAdmin && <>
          <Button variant="outline" onClick={() => setImportOpen(true)}><Upload /> Import CSV</Button>
          <Button onClick={() => setEdit({ category: "material", unit: "ea", taxable: true, active: true, cost: 0, price: 0 })}><Plus /> New item</Button>
        </>}
      />
      <div className="flex flex-wrap items-center gap-2 border-b bg-card px-4 py-3 md:px-6">
        <div className="relative w-full md:w-72">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Name or part number" className="h-8 pl-8" />
        </div>
        {(["all", ...CATS] as const).map((c) => (
          <button key={c} onClick={() => { setCat(c); setPage(0); }} className={cn("min-h-11 rounded-full border px-3 py-0.5 text-xs font-medium md:min-h-0 md:px-2.5", cat === c ? "border-foreground bg-foreground text-background" : "bg-card hover:bg-muted")}>{c === "all" ? "All" : CATEGORY_LABEL[c]}</button>
        ))}
      </div>
      {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} /> : !q.data?.rows.length ? <div className="p-6"><EmptyState title="No items" /></div> : (
        <>
          <table className="compact-table w-full text-sm">
            <thead className="bg-surface text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2 font-medium md:px-6">Item</th><th className="py-2 font-medium">Part #</th><th className="hidden md:table-cell py-2 font-medium">Category</th><th className="py-2 font-medium">Unit</th><th className="hidden md:table-cell py-2 text-right font-medium">Cost</th><th className="py-2 text-right font-medium">Base price</th>{levels.map((l) => <th key={l.id} className="hidden md:table-cell py-2 text-right font-medium">{l.name}</th>)}<th className="hidden md:table-cell py-2 text-right font-medium">On hand</th><th className="hidden md:table-cell py-2 pr-6 text-center font-medium">Tax</th></tr>
            </thead>
            <tbody>
              {q.data.rows.map((it) => (
                <tr key={it.id} className={cn("border-b", isAdmin && "cursor-pointer hover:bg-muted/50", !it.active && "opacity-50")} onClick={() => isAdmin && setEdit(it)}>
                  <td className="w-full max-w-0 min-w-0 px-3 py-1.5 font-medium md:max-w-none md:px-6">
                    <span className="block truncate md:whitespace-normal">{it.name}</span> {it.is_demo && <DemoTag />}
                  </td>
                  <td className="py-1.5 font-mono text-xs">{it.part_number}</td>
                  <td className="hidden md:table-cell py-1.5 text-muted-foreground">{CATEGORY_LABEL[it.category]}</td>
                  <td className="py-1.5">{it.unit}</td>
                  <td className="hidden md:table-cell tabular py-1.5 text-right text-muted-foreground">{fmtMoney(it.cost)}</td>
                  <td className="tabular py-1.5 text-right">{fmtMoney(it.price)}</td>
                  {levels.map((l) => <td key={l.id} className="hidden md:table-cell tabular py-1.5 text-right">{fmtMoney(priceAtLevel(it, l.id, lp.data ?? []))}</td>)}
                  <td className={cn("hidden md:table-cell tabular py-1.5 text-right", Number(it.on_hand) < 0 && "text-destructive")}>{it.category === "material" || it.category === "motor" ? Number(it.on_hand) : "—"}</td>
                  <td className="hidden md:table-cell py-1.5 pr-6 text-center">{it.taxable ? "✓" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-end gap-2 px-4 py-3 text-sm md:px-6">
            <span className="text-muted-foreground">{page * PAGE + 1}–{Math.min((page + 1) * PAGE, q.data.count)} of {q.data.count}</span>
            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={(page + 1) * PAGE >= q.data.count} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </>
      )}
      {edit && <EditItem item={edit} onClose={() => setEdit(null)} />}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-h-[90vh] max-w-5xl overflow-y-auto">
          <DialogHeader><DialogTitle>Import price book CSV</DialogTitle></DialogHeader>
          <CsvImporter fields={priceBookSpec.fields} validate={priceBookSpec.validate} commit={priceBookSpec.commit} onDone={() => qc.invalidateQueries({ queryKey: ["pb"] })} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function EditItem({ item, onClose }: { item: Partial<PbItem>; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState<Partial<PbItem>>(item);
  const { data: lk } = useLookups();
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [stock, setStock] = useState<Record<string, string>>({});
  const [loadedStock, setLoadedStock] = useState<Record<string, string>>({});
  const { data: me } = useMe();
  const canStock = me?.can("manage_inventory") ?? false;
  useEffect(() => {
    if (!item.id) return;
    Promise.all([levelPricesFor([item.id]), supabase.from("inventory_stock").select("location_id,qty").eq("item_id", item.id)]).then(([p, st]) => {
      setPrices(Object.fromEntries(p.map((x) => [x.level_id, String(x.price)])));
      const loaded = Object.fromEntries((st.data ?? []).map((x) => [x.location_id, String(x.qty)]));
      setStock(loaded); setLoadedStock(loaded);
    });
  }, [item.id]);
  const stocked = v.category === "material" || v.category === "motor";
  const save = useMutation({
    mutationFn: async () => {
      if (!v.name?.trim()) throw new Error("Name is required");
      const row = { category: v.category!, name: v.name.trim(), description: v.description ?? null, part_number: v.part_number || null, unit: v.unit || "ea", cost: Number(v.cost ?? 0), price: Number(v.price ?? 0), taxable: !!v.taxable, active: v.active ?? true };
      const res = v.id ? await supabase.from("price_book_items").update(row).eq("id", v.id).select("id").single() : await supabase.from("price_book_items").insert(row).select("id").single();
      if (res.error) throw res.error;
      const id = res.data.id;
      const lpRows = Object.entries(prices).filter(([, p]) => p !== "").map(([level_id, p]) => ({ item_id: id, level_id, price: Number(p) }));
      await supabase.from("price_level_prices").delete().eq("item_id", id);
      if (lpRows.length) { const { error } = await supabase.from("price_level_prices").insert(lpRows); if (error) throw error; }
      if (stocked && canStock) {
        // Stock changes go through the audited count function; on-hand totals are kept by the database.
        const st = Object.entries(stock).filter(([l, q]) => q !== "" && q !== (loadedStock[l] ?? "")).map(([location_id, q]) => ({ item_id: id, location_id, qty: Number(q) }));
        if (st.length) { const { error } = await supabase.rpc("inventory_count", { _rows: st, _note: "Price book edit" }); if (error) throw error; }
      }
    },
    onSuccess: () => {
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["pb"] });
      onClose();
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const del = async () => {
    if (!v.id || !confirm("Delete this item?")) return;
    const { error } = await supabase.from("price_book_items").delete().eq("id", v.id);
    if (error) { toast.error(error.message); return; }
    qc.invalidateQueries({ queryKey: ["pb"] });
    onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{v.id ? "Edit item" : "New item"}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1"><Label>Name</Label><Input value={v.name ?? ""} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
          <div className="space-y-1"><Label>Category</Label><select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value as PbCategory })} className="h-9 w-full rounded-md border bg-background px-2 text-sm">{CATS.map((c) => <option key={c} value={c}>{CATEGORY_LABEL[c]}</option>)}</select></div>
          <div className="space-y-1"><Label>Part number</Label><Input className="font-mono" value={v.part_number ?? ""} onChange={(e) => setV({ ...v, part_number: e.target.value })} /></div>
          <div className="space-y-1"><Label>Unit</Label><Input value={v.unit ?? ""} onChange={(e) => setV({ ...v, unit: e.target.value })} /></div>
          <div className="space-y-1"><Label>Cost</Label><Input type="number" step="0.01" value={v.cost ?? 0} onChange={(e) => setV({ ...v, cost: Number(e.target.value) })} /></div>
          <div className="space-y-1"><Label>Price</Label><Input type="number" step="0.01" value={v.price ?? 0} onChange={(e) => setV({ ...v, price: Number(e.target.value) })} /></div>
          <div className="flex items-end gap-4 pb-2 text-sm">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!v.taxable} onChange={(e) => setV({ ...v, taxable: e.target.checked })} />Taxable</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={v.active ?? true} onChange={(e) => setV({ ...v, active: e.target.checked })} />Active</label>
          </div>
          <div className="col-span-2">
            <Label className="text-xs text-muted-foreground">Price by level (blank = base price)</Label>
            <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {lk?.priceLevels.map((l) => <div key={l.id} className="space-y-1"><Label className="text-xs">{l.name}</Label><Input type="number" step="0.01" value={prices[l.id] ?? ""} placeholder={String(v.price ?? 0)} onChange={(e) => setPrices({ ...prices, [l.id]: e.target.value })} /></div>)}
            </div>
          </div>
          {stocked && (
            <div className="col-span-2">
              <Label className="text-xs text-muted-foreground">Quantity by inventory location (can be negative){canStock ? " — saved as a count" : " — view only"}</Label>
              <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {lk?.inventoryLocations.map((l) => <div key={l.id} className="space-y-1"><Label className="text-xs">{l.name}</Label><Input type="number" step="1" value={stock[l.id] ?? ""} placeholder="0" disabled={!canStock} onChange={(e) => setStock({ ...stock, [l.id]: e.target.value })} /></div>)}
              </div>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2">
          {v.id && <Button variant="ghost" className="mr-auto text-destructive" onClick={del}>Delete</Button>}
          <Button onClick={() => save.mutate()} disabled={save.isPending}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
