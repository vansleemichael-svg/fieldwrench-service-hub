import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useTechIdentity } from "@/lib/techPreview";
import { stockState } from "@/lib/inventoryRules";
import { EmptyState, Loading } from "@/components/fw/common";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/tech/truck")({
  head: () => ({ meta: [
    { title: "My truck — FieldWrench Pro" },
    { name: "description", content: "Parts on your truck and in the warehouse." },
    { property: "og:title", content: "My truck — FieldWrench Pro" },
    { property: "og:description", content: "Parts on your truck and in the warehouse." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: MyTruck,
});

type Row = { item_id: string; qty: number; min_qty: number | null; name: string; part_number: string | null; unit: string };

/** Read-only. Stock rows are limited by the database to the tech's own truck and warehouses; parts come from the cost-free catalog. */
function MyTruck() {
  const ident = useTechIdentity();
  const [t, setT] = useState("");
  const q = useQuery({
    queryKey: ["tech-truck", ident.employeeId],
    enabled: !!ident.employeeId,
    queryFn: async () => {
      const { data: locs, error } = await supabase.from("inventory_locations").select("id,name,kind,employee_id").or(`kind.eq.warehouse,employee_id.eq.${ident.employeeId}`).order("name");
      if (error) throw error;
      const ids = (locs ?? []).map((l) => l.id);
      if (!ids.length) return [];
      const { data: st, error: e2 } = await supabase.from("inventory_stock").select("item_id,location_id,qty,min_qty").in("location_id", ids).neq("qty", 0).limit(5000);
      if (e2) throw e2;
      const itemIds = [...new Set((st ?? []).map((s) => s.item_id))];
      const items = itemIds.length ? (await supabase.rpc("parts_catalog").select("id,name,part_number,unit").in("id", itemIds)).data ?? [] : [];
      const byId = new Map(items.map((i) => [i.id, i]));
      return (locs ?? []).map((l) => ({
        ...l,
        rows: (st ?? []).filter((s) => s.location_id === l.id).map((s) => ({ item_id: s.item_id, qty: Number(s.qty), min_qty: s.min_qty == null ? null : Number(s.min_qty), name: byId.get(s.item_id)?.name ?? "Part", part_number: byId.get(s.item_id)?.part_number ?? null, unit: byId.get(s.item_id)?.unit ?? "" })).sort((a, b) => a.name.localeCompare(b.name)) as Row[],
      })).sort((a, b) => (a.kind === "truck" ? -1 : 1) - (b.kind === "truck" ? -1 : 1));
    },
  });
  const term = t.trim().toLowerCase();
  const match = (r: Row) => !term || r.name.toLowerCase().includes(term) || (r.part_number ?? "").toLowerCase().includes(term);
  return (
    <div className="p-4 md:p-6">
      <h1 className="font-display text-2xl font-bold">My truck</h1>
      <div className="relative mt-3">
        <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={t} onChange={(e) => setT(e.target.value)} placeholder="Search parts" aria-label="Search parts" className="h-12 pl-8 text-base" />
      </div>
      <div className="mt-4 space-y-3">
        {!ident.employeeId ? <EmptyState title="No technician selected" /> : q.isLoading ? <Loading /> : !q.data?.length ? <EmptyState title="No truck or warehouse yet" hint="The office sets up trucks and warehouses." /> : q.data.map((l) => {
          const rows = l.rows.filter(match);
          const low = l.rows.filter((r) => stockState(r.qty, r.min_qty) !== "ok").length;
          return (
            <details key={l.id} open={l.kind === "truck"} className="group rounded-xl border bg-card">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-3">
                <span className="min-w-0 flex-1 truncate font-semibold">{l.kind === "truck" ? `${l.name} (my truck)` : l.name}</span>
                {low > 0 && <span className="rounded bg-warning/30 px-1.5 py-0.5 text-xs font-medium">{low} low</span>}
                <span className="text-sm text-muted-foreground">{l.rows.length}</span>
                <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              {!rows.length ? <p className="border-t px-4 py-3 text-sm text-muted-foreground">{term ? "No parts match." : "Empty."}</p> : (
                <ul className="divide-y border-t">
                  {rows.map((r) => {
                    const s = stockState(r.qty, r.min_qty);
                    return (
                      <li key={r.item_id} className="flex min-h-12 items-center gap-3 px-4 py-2">
                        <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{r.name}</p><p className="font-mono text-xs text-muted-foreground">{r.part_number ?? "—"}</p></div>
                        {s === "low" && <span className="text-xs font-medium">Low</span>}
                        <span className={cn("tabular text-base font-semibold", s === "negative" && "text-destructive")}>{r.qty} <span className="text-xs font-normal text-muted-foreground">{r.unit}</span></span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </details>
          );
        })}
      </div>
    </div>
  );
}
