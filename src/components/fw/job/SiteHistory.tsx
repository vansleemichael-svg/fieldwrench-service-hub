import { Fragment, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ClipboardCheck, List, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { fmtDate, fmtMoney } from "@/lib/format";
import { jobNo } from "@/lib/pricing";
import { useMe } from "@/lib/auth";
import { ServiceHistory } from "@/components/fw/History";
import { cn } from "@/lib/utils";

import { EquipmentCategoryTabs, useEquipmentCategory } from "@/components/fw/EquipmentCategories";
import { EQUIPMENT_CATEGORY_LABEL, filterEquipment } from "@/lib/equipmentCategories";

const RANGES = [
  { k: "3", label: "Show 3 Months Back", months: 3 },
  { k: "6", label: "Show 6 Months Back", months: 6 },
  { k: "12", label: "Show 1 Year Back", months: 12 },
  { k: "36", label: "Show 3 Years Back", months: 36 },
  { k: "all", label: "Show All", months: 0 },
];

/** Wintac-style "Work History" for a location plus per-equipment history. */
export function SiteHistory({ locationId, customerId, linkTo, excludeId }: { locationId: string; customerId?: string | undefined; linkTo: "office" | "tech"; excludeId?: string | undefined }) {
  const { data: me } = useMe();
  const [range, setRange] = useState("3");
  const [open, setOpen] = useState<{ id: string; kind: "items" | "check" } | null>(null);
  const toggle = (id: string, kind: "items" | "check") => setOpen((o) => (o?.id === id && o.kind === kind ? null : { id, kind }));
  const months = RANGES.find((r) => r.k === range)!.months;
  const since = months ? new Date(Date.now() - months * 30.44 * 864e5).toISOString().slice(0, 10) : null;
  const q = useQuery({
    queryKey: ["site-history", locationId, since],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("site_history", since ? { _location: locationId, _since: since } : { _location: locationId });
      if (error) throw error;
      return data;
    },
  });
  const eq = useQuery({ queryKey: ["equipment", "loc", locationId], queryFn: async () => (await supabase.from("equipment").select("*").eq("location_id", locationId).order("equipment_type")).data ?? [] });
  const [category, setCategory] = useEquipmentCategory(`${linkTo}:history:${locationId}`);
  const visibleEquipment = filterEquipment(eq.data ?? [], category);
  const rows = (q.data ?? []).filter((r) => r.work_order_id !== excludeId);
  const JobLink = ({ id, children }: { id: string; children: React.ReactNode }) =>
    linkTo === "office" ? <Link to="/work-orders/$id" params={{ id }} className="font-mono text-xs text-primary hover:underline">{children}</Link> : <Link to="/tech/jobs/$id" params={{ id }} className="font-mono text-xs text-primary hover:underline">{children}</Link>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="History range" value={range} onChange={(e) => setRange(e.target.value)} className="h-10 rounded-md border bg-background px-2 text-sm">
          {RANGES.map((r) => <option key={r.k} value={r.k}>{r.label}</option>)}
        </select>
        {me?.isStaff && customerId && (
          <Button asChild size="sm" className="h-10"><Link to="/work-orders/new" search={{ customer: customerId, location: locationId }}><Plus /> Add New Job</Link></Button>
        )}
      </div>
      {q.isLoading ? <p className="text-sm text-muted-foreground">Loading history…</p> : q.error ? <p className="text-sm text-destructive">{(q.error as Error).message}</p> : rows.length === 0 ? (
        <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">No jobs in this range.</p>
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {rows.map((r) => (
              <li key={r.work_order_id} className="rounded-lg border bg-card p-3 text-sm">
                <div className="flex items-center justify-between"><span className="font-medium">{fmtDate(r.job_date)}</span><JobLink id={r.work_order_id}>{jobNo(r.customer_number, r.job_number)}</JobLink></div>
                <p className="mt-1 line-clamp-3">{r.description}</p>
                {r.completion_notes && <p className="mt-1 text-muted-foreground">{r.completion_notes}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  <span>{r.techs ?? "—"}</span><span>Inv {fmtMoney(r.inv_amt)}</span><span className={cn(Number(r.inv_amt) - Number(r.paid) > 0 && "font-semibold text-foreground")}>Bal {fmtMoney(Math.max(0, Number(r.inv_amt) - Number(r.paid)))}</span>
                  <button className="ml-auto inline-flex min-h-9 items-center gap-1 text-primary" onClick={() => toggle(r.work_order_id, "items")}><List className="h-4 w-4" /> Items</button>
                  <button className="inline-flex min-h-9 items-center gap-1 text-primary" onClick={() => toggle(r.work_order_id, "check")}><ClipboardCheck className="h-4 w-4" /> Checklist</button>
                </div>
                {open?.id === r.work_order_id && <div className="mt-2 rounded-md border bg-muted/30 p-2"><RowDetail kind={open.kind} woId={r.work_order_id} checklist={r.checklist} /></div>}
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto rounded-md border md:block">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                <tr>{["Job Date", "Job #", "Inv Date", "Due Date", "Work Description", "View Items", "View Checklist", "Tech", "Inv Amt", "Balance"].map((h) => <th key={h} className={cn("px-2 py-2 font-medium", (h === "Inv Amt" || h === "Balance") && "text-right")}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <Fragment key={r.work_order_id}>
                  <tr className="border-t align-top">
                    <td className="tabular whitespace-nowrap px-2 py-2">{fmtDate(r.job_date)}</td>
                    <td className="px-2 py-2"><JobLink id={r.work_order_id}>{jobNo(r.customer_number, r.job_number)}</JobLink></td>
                    <td className="tabular whitespace-nowrap px-2 py-2">{r.inv_date ? fmtDate(r.inv_date) : "—"}</td>
                    <td className="tabular whitespace-nowrap px-2 py-2">{r.due_date ? fmtDate(r.due_date) : "—"}</td>
                    <td className="max-w-md px-2 py-2"><p className="line-clamp-3">{r.description}</p>{r.completion_notes && <p className="text-xs text-muted-foreground">{r.completion_notes}</p>}</td>
                    <td className="px-2 py-2"><button className="text-primary hover:underline" onClick={() => toggle(r.work_order_id, "items")}>{r.line_count} items</button></td>
                    <td className="px-2 py-2"><button className="text-primary hover:underline" onClick={() => toggle(r.work_order_id, "check")}>View</button></td>
                    <td className="px-2 py-2 text-xs">{r.techs ?? "—"}</td>
                    <td className="tabular px-2 py-2 text-right">{fmtMoney(r.inv_amt)}</td>
                    <td className="tabular px-2 py-2 text-right font-medium">{fmtMoney(Math.max(0, Number(r.inv_amt) - Number(r.paid)))}</td>
                  </tr>
                  {open?.id === r.work_order_id && <tr className="bg-muted/30"><td colSpan={10} className="px-4 py-3"><RowDetail kind={open.kind} woId={r.work_order_id} checklist={r.checklist} /></td></tr>}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold">Equipment history</h3>
        <EquipmentCategoryTabs items={eq.data ?? []} value={category} onChange={setCategory} />
        {!eq.data?.length ? <p className="text-sm text-muted-foreground">No equipment on file.</p> : (
          <div className="space-y-2">
            {visibleEquipment.map((e) => (
              <details key={e.id} className="rounded-md border bg-card p-3">
                <summary className="cursor-pointer text-sm"><b>{e.name ?? e.equipment_type}</b> · {EQUIPMENT_CATEGORY_LABEL[e.category]} <span className="text-muted-foreground">· {e.manufacturer} · M: <span className="font-mono">{e.model ?? "—"}</span> · S: <span className="font-mono">{e.serial ?? "—"}</span>{e.install_date && ` · installed ${fmtDate(e.install_date)}`}</span></summary>
                <div className="mt-3"><ServiceHistory equipment={e.id} linkTo={linkTo} /></div>
              </details>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}

function RowDetail({ kind, woId, checklist }: { kind: "items" | "check"; woId: string; checklist: unknown }) {
  const q = useQuery({ queryKey: ["hist-items", woId], enabled: kind === "items", queryFn: async () => {
    const lines = (await supabase.from("work_order_line_items").select("*").eq("work_order_id", woId).order("created_at")).data ?? [];
    const ids = [...new Set(lines.map((l) => l.price_book_item_id).filter(Boolean))] as string[];
    const items = ids.length ? (await supabase.rpc("parts_catalog").select("id,part_number,unit").in("id", ids)).data ?? [] : [];
    const byId = new Map(items.map((i) => [i.id, i]));
    return lines.map((l) => ({ ...l, price_book_items: l.price_book_item_id ? byId.get(l.price_book_item_id) ?? null : null }));
  } });
  if (kind === "check") {
    const check = (checklist as { label: string; done: boolean }[] | null) ?? [];
    return !check.length ? <p className="text-sm text-muted-foreground">No checklist on this job.</p> : (
      <ul className="space-y-1.5 text-sm">{check.map((c, i) => <li key={i} className="flex items-center gap-2"><input type="checkbox" checked={c.done} readOnly className="h-4 w-4" />{c.label}</li>)}</ul>
    );
  }
  return !q.data?.length ? <p className="text-sm text-muted-foreground">{q.isLoading ? "Loading…" : "No items."}</p> : (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1">Code</th><th>Description</th><th className="text-right">Qty</th><th className="text-right">Amount</th></tr></thead>
      <tbody>{q.data.map((l) => <tr key={l.id} className="border-t"><td className="py-1.5 font-mono text-xs">{l.price_book_items?.part_number ?? "—"}</td><td>{l.description}{l.serial_number && <span className="block font-mono text-[11px] text-muted-foreground">M: {l.model_number} · S: {l.serial_number}</span>}</td><td className="tabular text-right">{Number(l.qty)} {l.price_book_items?.unit}</td><td className="tabular text-right">{fmtMoney(Number(l.qty) * Number(l.unit_price))}</td></tr>)}</tbody>
    </table>
  );
}
