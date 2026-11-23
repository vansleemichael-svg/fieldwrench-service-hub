import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery, useQuery } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { Download, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { requirePermission } from "@/lib/auth";
import { EmptyState, PageHeader } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { CATEGORY_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";
import { itemTotal, MOVEMENT_LABEL, reorderList, stockState, toCsv, type StockRow } from "@/lib/inventoryRules";

type Loc = { id: string; name: string; kind: string };
type Item = { id: string; name: string; part_number: string | null; category: "material" | "motor"; unit: string; is_demo: boolean };

export const inventoryQuery = queryOptions({
  queryKey: ["inventory"],
  staleTime: 10_000,
  queryFn: async () => {
    const [l, i, s] = await Promise.all([
      supabase.from("inventory_locations").select("id,name,kind").order("kind", { ascending: false }).order("name"),
      supabase.from("price_book_items").select("id,name,part_number,category,unit,is_demo").in("category", ["material", "motor"]).order("name").limit(2000),
      supabase.from("inventory_stock").select("item_id,location_id,qty,min_qty").limit(20000),
    ]);
    for (const r of [l, i, s]) if (r.error) throw r.error;
    return {
      locs: (l.data ?? []) as Loc[],
      items: (i.data ?? []) as Item[],
      stock: (s.data ?? []).map((r) => ({ ...r, qty: Number(r.qty), min_qty: r.min_qty == null ? null : Number(r.min_qty) })) as StockRow[],
    };
  },
});

export const Route = createFileRoute("/_authenticated/_office/inventory")({
  beforeLoad: requirePermission("manage_inventory"),
  loader: ({ context }) => context.queryClient.ensureQueryData(inventoryQuery),
  head: () => ({ meta: [
    { title: "Inventory — FieldWrench Pro" },
    { name: "description", content: "Stock by warehouse and truck, with transfers, counts, history and a reorder list." },
    { property: "og:title", content: "Inventory — FieldWrench Pro" },
    { property: "og:description", content: "Stock by warehouse and truck." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: InventoryPage,
});

const stateClass = { negative: "text-destructive font-semibold", low: "text-warning-foreground bg-warning/25 font-semibold", ok: "" } as const;

function InventoryPage() {
  const { data } = useSuspenseQuery(inventoryQuery);
  const mobile = useIsMobile();
  const [term, setTerm] = useState("");
  const [loc, setLoc] = useState("");
  const [cat, setCat] = useState<"" | "material" | "motor">("");
  const [lowOnly, setLowOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<"stock" | "reorder">("stock");
  const key = (i: string, l: string) => `${i}|${l}`;
  const byKey = useMemo(() => new Map(data.stock.map((r) => [key(r.item_id, r.location_id), r])), [data.stock]);
  const cols = loc ? data.locs.filter((l) => l.id === loc) : data.locs;
  const isLow = (itemId: string) => cols.some((l) => { const r = byKey.get(key(itemId, l.id)); return r ? stockState(r.qty, r.min_qty) !== "ok" : false; });
  const t = term.trim().toLowerCase();
  const rows = data.items.filter((i) => (!cat || i.category === cat) && (!t || i.name.toLowerCase().includes(t) || (i.part_number ?? "").toLowerCase().includes(t)) && (!lowOnly || isLow(i.id)));
  const itemById = new Map(data.items.map((i) => [i.id, i]));
  const locById = new Map(data.locs.map((l) => [l.id, l]));
  const reorder = reorderList(data.stock.filter((r) => !loc || r.location_id === loc));
  const exportCsv = () => {
    const csv = toCsv(["Location", "Part number", "Item", "On hand", "Minimum", "Suggested order"], reorder.map((r) => [locById.get(r.location_id)?.name ?? "", itemById.get(r.item_id)?.part_number ?? "", itemById.get(r.item_id)?.name ?? "", r.qty, r.min_qty, r.suggested]));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `reorder-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const openItem = open ? itemById.get(open) : undefined;
  const sel = "h-11 rounded-md border bg-background px-2 text-sm md:h-8";
  return (
    <div>
      <PageHeader title="Inventory" subtitle="Stock by warehouse and truck. Every change is recorded." actions={
        <div role="tablist" className="flex rounded-md border p-0.5 text-sm">
          {(["stock", "reorder"] as const).map((k) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("min-h-11 rounded px-3 md:min-h-8", tab === k ? "bg-foreground text-background" : "hover:bg-muted")}>{k === "stock" ? "Stock" : `Reorder (${reorder.length})`}</button>)}
        </div>} />
      <div className="space-y-3 p-3 md:p-6">
        <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center">
          <div className="relative col-span-2 md:w-72">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search parts" placeholder="Search name or part number" value={term} onChange={(e) => setTerm(e.target.value)} className="h-11 pl-8 md:h-8" />
          </div>
          <select aria-label="Location" value={loc} onChange={(e) => setLoc(e.target.value)} className={sel}><option value="">All locations</option>{data.locs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value as typeof cat)} className={sel}><option value="">All categories</option><option value="material">{CATEGORY_LABEL.material}</option><option value="motor">{CATEGORY_LABEL.motor}</option></select>
          {tab === "stock" && <label className="col-span-2 flex min-h-11 items-center gap-2 text-sm md:min-h-8"><input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} /> Low or negative only</label>}
          {tab === "reorder" && <Button variant="outline" size="sm" className="col-span-2 min-h-11 md:min-h-8" onClick={exportCsv} disabled={!reorder.length}><Download /> Export CSV</Button>}
        </div>
        {!data.locs.length ? <EmptyState title="No inventory locations" hint="Add warehouses and trucks under Settings → Inventory locations." /> : tab === "reorder" ? (
          !reorder.length ? <EmptyState title="Nothing to reorder" hint="Set a minimum on a part's location (Count) to see it here when stock runs low." /> : (
            <div className="overflow-x-auto rounded-lg border bg-card">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left text-xs text-muted-foreground"><tr><th className="px-2 py-2">Location</th><th className="px-2 py-2">Part</th><th className="px-2 py-2 text-right">On hand</th><th className="px-2 py-2 text-right">Min</th><th className="px-2 py-2 text-right">Order</th></tr></thead>
                <tbody>{reorder.map((r) => { const it = itemById.get(r.item_id); return (
                  <tr key={key(r.item_id, r.location_id)} className="border-t"><td className="px-2 py-1.5">{locById.get(r.location_id)?.name}</td><td className="px-2 py-1.5"><span className="font-mono text-xs text-muted-foreground">{it?.part_number}</span> {it?.name}</td><td className={cn("tabular px-2 text-right", stateClass[stockState(r.qty, r.min_qty)])}>{r.qty}</td><td className="tabular px-2 text-right">{r.min_qty}</td><td className="tabular px-2 text-right font-semibold">{r.suggested}</td></tr>); })}</tbody>
              </table>
            </div>)
        ) : !rows.length ? <EmptyState title="No parts match" hint="Clear the filters or add material/motor items in the price book." /> : mobile ? (
          <ul className="space-y-2">
            {rows.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => setOpen(i.id)} className="w-full rounded-lg border bg-card p-3 text-left">
                  <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate font-medium">{i.name}</p><p className="font-mono text-xs text-muted-foreground">{i.part_number ?? "—"}</p></div><span className="tabular text-lg font-semibold">{loc ? (byKey.get(key(i.id, loc))?.qty ?? 0) : itemTotal(data.stock, i.id)}</span></div>
                  {!loc && <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">{data.locs.map((l) => { const r = byKey.get(key(i.id, l.id)); return r && r.qty !== 0 ? <span key={l.id} className={stateClass[stockState(r.qty, r.min_qty)]}>{l.name}: {r.qty}</span> : null; })}</div>}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs text-muted-foreground">
                <tr><th className="px-2 py-2 font-medium">Part #</th><th className="px-2 py-2 font-medium">Item</th>{cols.map((l) => <th key={l.id} className="whitespace-nowrap px-2 py-2 text-right font-medium">{l.name}</th>)}{!loc && <th className="px-2 py-2 text-right font-medium">Total</th>}</tr>
              </thead>
              <tbody>
                {rows.map((i) => (
                  <InvRow key={i.id} open={open === i.id} colSpan={cols.length + (loc ? 2 : 3)} onToggle={() => setOpen(open === i.id ? null : i.id)}
                    cells={<>
                      <td className="px-2 py-1.5 font-mono text-xs">{i.part_number ?? "—"}</td>
                      <td className="px-2 py-1.5">{i.name}</td>
                      {cols.map((l) => { const r = byKey.get(key(i.id, l.id)); return <td key={l.id} className={cn("tabular px-2 py-1.5 text-right", r && stateClass[stockState(r.qty, r.min_qty)])} title={r?.min_qty != null ? `Min ${r.min_qty}` : undefined}>{r ? r.qty : "—"}</td>; })}
                      {!loc && <td className="tabular px-2 py-1.5 text-right font-semibold">{itemTotal(data.stock, i.id)}</td>}
                    </>}>
                    <StockPanel item={i} locs={data.locs} byKey={byKey} onDone={() => setOpen(null)} />
                  </InvRow>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {mobile && openItem && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent className="h-dvh max-h-dvh w-full max-w-full overflow-y-auto rounded-none">
            <DialogHeader><DialogTitle>{openItem.name}</DialogTitle></DialogHeader>
            <StockPanel item={openItem} locs={data.locs} byKey={byKey} onDone={() => setOpen(null)} />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function InvRow({ open, cells, colSpan, onToggle, children }: { open: boolean; cells: ReactNode; colSpan: number; onToggle: () => void; children: ReactNode }) {
  return (
    <>
      <tr className={cn("cursor-pointer border-t hover:bg-muted/50", open && "bg-muted/50")} onClick={onToggle} aria-expanded={open}>{cells}</tr>
      {open && <tr className="border-t bg-muted/20"><td colSpan={colSpan} className="p-3">{children}</td></tr>}
    </>
  );
}

type Action = "adjust" | "transfer" | "count" | "history";
function StockPanel({ item, locs, byKey, onDone }: { item: Item; locs: Loc[]; byKey: Map<string, StockRow>; onDone: () => void }) {
  const qc = useQueryClient();
  const [act, setAct] = useState<Action>("adjust");
  const [a, setA] = useState(locs[0]?.id ?? "");
  const [b, setB] = useState(locs[1]?.id ?? "");
  const [n, setN] = useState("");
  const [min, setMin] = useState("");
  const [note, setNote] = useState("");
  const cur = byKey.get(`${item.id}|${a}`);
  const run = useMutation({
    mutationFn: async () => {
      const q = Number(n);
      if (act === "adjust") { if (!n || !q) throw new Error("Enter a change, e.g. 5 or -2"); const { error } = await supabase.rpc("inventory_adjust", { _item: item.id, _location: a, _change: q, _note: note }); if (error) throw error; }
      if (act === "transfer") { const { error } = await supabase.rpc("inventory_transfer", { _item: item.id, _from: a, _to: b, _qty: q, _note: note }); if (error) throw error; }
      if (act === "count") {
        if (n === "") throw new Error("Enter the counted quantity");
        // Blank minimum keeps the current reorder point.
        const row = { item_id: item.id, location_id: a, qty: q, ...(min !== "" ? { min_qty: Number(min) } : {}) };
        const { error } = await supabase.rpc("inventory_count", { _rows: [row], _note: note || "Physical count" }); if (error) throw error;
      }
    },
    onSuccess: () => { toast.success("Saved"); qc.invalidateQueries({ queryKey: ["inventory"] }); qc.invalidateQueries({ queryKey: ["inv-history", item.id] }); onDone(); },
    onError: (e) => toast.error((e as Error).message),
  });
  const sel = "h-11 w-full rounded-md border bg-background px-2 text-sm md:h-9";
  const label = "space-y-1 text-xs font-medium text-muted-foreground";
  return (
    <div className="space-y-3" onClick={(e) => e.stopPropagation()}>
      <div role="tablist" className="flex flex-wrap gap-1">
        {(["adjust", "transfer", "count", "history"] as const).map((k) => <Button key={k} role="tab" aria-selected={act === k} size="sm" variant={act === k ? "default" : "outline"} className="min-h-11 capitalize md:min-h-8" onClick={() => setAct(k)}>{k}</Button>)}
      </div>
      {act === "history" ? <History itemId={item.id} locs={locs} /> : (
        <form className="grid gap-2 md:grid-cols-5 md:items-end" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
          <label className={label}>{act === "transfer" ? "From" : "Location"}<select value={a} onChange={(e) => { setA(e.target.value); setMin(""); }} className={sel}>{locs.map((l) => <option key={l.id} value={l.id}>{l.name} ({byKey.get(`${item.id}|${l.id}`)?.qty ?? 0})</option>)}</select></label>
          {act === "transfer" && <label className={label}>To<select value={b} onChange={(e) => setB(e.target.value)} className={sel}>{locs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>}
          <label className={label}>{act === "adjust" ? "Change (+/−)" : act === "transfer" ? "Quantity" : "Counted qty"}<Input type="number" step="any" inputMode="decimal" value={n} onChange={(e) => setN(e.target.value)} className="h-11 md:h-9" placeholder={act === "count" ? String(cur?.qty ?? 0) : ""} /></label>
          {act === "count" && <label className={label}>Minimum (reorder at)<Input type="number" min="0" step="any" inputMode="decimal" value={min} onChange={(e) => setMin(e.target.value)} className="h-11 md:h-9" placeholder={cur?.min_qty != null ? String(cur.min_qty) : "none"} /></label>}
          <label className={cn(label, act !== "transfer" && act !== "count" && "md:col-span-2")}>{act === "adjust" ? "Reason (required)" : "Note"}<Input value={note} onChange={(e) => setNote(e.target.value)} className="h-11 md:h-9" maxLength={200} /></label>
          <Button type="submit" disabled={run.isPending} className="min-h-11 md:min-h-9">{act === "transfer" ? "Transfer" : "Save"}</Button>
        </form>
      )}
    </div>
  );
}

function History({ itemId, locs }: { itemId: string; locs: Loc[] }) {
  const q = useQuery({
    queryKey: ["inv-history", itemId],
    queryFn: async () => {
      const { data, error } = await supabase.from("inventory_movements").select("id,created_at,location_id,change,reason,note,work_order_id").eq("item_id", itemId).order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return data;
    },
  });
  const name = new Map(locs.map((l) => [l.id, l.name]));
  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!q.data?.length) return <p className="text-sm text-muted-foreground">No history yet.</p>;
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1">When</th><th>Location</th><th>What</th><th className="text-right">Change</th></tr></thead>
      <tbody>{q.data.map((m) => (
        <tr key={m.id} className="border-t"><td className="py-1 text-xs">{new Date(m.created_at).toLocaleString()}</td><td>{name.get(m.location_id) ?? "—"}</td><td>{MOVEMENT_LABEL[m.reason] ?? m.reason}{m.note && <span className="block text-xs text-muted-foreground">{m.note}</span>}</td><td className={cn("tabular text-right", Number(m.change) < 0 && "text-destructive")}>{Number(m.change) > 0 ? "+" : ""}{Number(m.change)}</td></tr>
      ))}</tbody>
    </table>
  );
}
