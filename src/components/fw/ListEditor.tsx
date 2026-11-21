import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Swatches } from "./Swatches";

export type ListTable = "status_codes" | "summaries" | "project_managers" | "payment_references" | "tax_codes" | "assistant_roles" | "labor_types" | "price_levels" | "inventory_locations" | "udf_definitions";
export interface Col { key: string; label: string; type?: "text" | "number" | "color" | "checkbox" | "select" | "list"; options?: { value: string; label: string }[]; width?: string }

/** Generic inline editor for the small admin-managed lists (status codes, summaries, price levels…). */
export function ListEditor({ table, title, hint, cols, defaults, orderBy = "sort" }: { table: ListTable; title: string; hint?: string; cols: Col[]; defaults: Record<string, unknown>; orderBy?: string }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["list", table],
    queryFn: async () => {
      const { data, error } = await supabase.from(table).select("*").order(orderBy);
      if (error) throw error;
      return data as unknown as Record<string, unknown>[];
    },
  });
  const done = () => { qc.invalidateQueries({ queryKey: ["list", table] }); qc.invalidateQueries({ queryKey: ["lookups"] }); };
  const upd = async (id: string, patch: Record<string, unknown>) => {
    const { error } = await supabase.from(table).update(patch as never).eq("id", id);
    if (error) toast.error(error.message); else done();
  };
  const add = async () => {
    const sort = (q.data?.length ?? 0) + 1;
    const row = cols.some((c) => c.key === "sort") || "sort" in (q.data?.[0] ?? { sort: 1 }) ? { ...defaults, ...(orderBy === "sort" ? { sort } : {}) } : defaults;
    const { error } = await supabase.from(table).insert(row as never);
    if (error) toast.error(error.message); else done();
  };
  const del = async (id: string) => {
    if (!confirm("Delete this entry? Records using it will keep working but lose the reference.")) return;
    const { error } = await supabase.from(table).delete().eq("id", id);
    if (error) toast.error(error.message); else done();
  };
  return (
    <section className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2 border-b py-2"><h2 className="text-sm font-semibold">{title}</h2><Button size="sm" variant="outline" className="min-h-11 md:min-h-0" onClick={add}><Plus /> Add</Button></div>
      {hint && <p className="mb-2 text-xs text-muted-foreground">{hint}</p>}
      <table aria-label={title} className="stack-table settings-list-table compact-table w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground"><tr>{cols.map((c) => <th key={c.key} className="py-1 pr-2 font-medium" style={c.width ? { width: c.width } : undefined}>{c.label}</th>)}<th className="w-8" /></tr></thead>
        <tbody>
          {q.data?.map((r) => {
            const id = r["id"] as string;
            return (
              <tr key={id} className="border-t">
                {cols.map((c) => {
                  const v = r[c.key];
                  return (
                    <td key={c.key} className="py-1 pr-2" data-label={c.label}>
                      {c.type === "checkbox" ? <input type="checkbox" aria-label={c.label} checked={!!v} onChange={(e) => upd(id, { [c.key]: e.target.checked })} />
                        : c.type === "color" ? <Swatches label={c.label} value={String(v ?? "")} onChange={(col) => upd(id, { [c.key]: col })} className="md:w-[8.5rem]" />
                        : c.type === "select" ? <select aria-label={c.label} value={String(v ?? "")} onChange={(e) => upd(id, { [c.key]: e.target.value || null })} className="h-8 w-full rounded-md border bg-background px-2">{c.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                        : c.type === "list" ? <Input aria-label={c.label} defaultValue={((v as string[]) ?? []).join(", ")} onBlur={(e) => upd(id, { [c.key]: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} className="h-8" placeholder="comma separated" />
                        : <Input aria-label={c.label} type={c.type === "number" ? "number" : "text"} step="any" defaultValue={String(v ?? "")} onBlur={(e) => e.target.value !== String(v ?? "") && upd(id, { [c.key]: c.type === "number" ? Number(e.target.value) : e.target.value })} className="h-8" />}
                    </td>
                  );
                })}
                <td className="py-1 text-right"><Button variant="ghost" size="icon" aria-label="Delete" title="Delete entry" onClick={() => del(id)} className="min-h-11 min-w-11 text-muted-foreground hover:text-destructive md:min-h-0 md:min-w-0"><Trash2 className="h-4 w-4" /></Button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {q.data?.length === 0 && <p className="py-3 text-center text-sm text-muted-foreground">Nothing here yet.</p>}
    </section>
  );
}
