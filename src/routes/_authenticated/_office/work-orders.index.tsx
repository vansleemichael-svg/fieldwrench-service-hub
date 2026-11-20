import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Bookmark, Search, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { WO_LIST_SELECT, useEmployees, useJobGroups, type WoListRow } from "@/lib/data";
import { useMe } from "@/lib/auth";
import { removeWoFiles } from "@/lib/media";
import { fmtDate, fmtTime, STATUSES, STATUS_DOT, STATUS_LABEL, type WoStatus, toDateKey } from "@/lib/format";
import { ConfirmDelete, DemoTag, EmptyState, ErrorState, Loading, PageHeader, PriorityBadge, StatusBadge } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { pickStrings } from "@/lib/search";
import { NewWorkOrderButton } from "@/components/fw/NewWorkOrderButton";

interface Search {
  q?: string;
  status?: string;
  group?: string;
  tech?: string;
  from?: string;
  to?: string;
}

export const Route = createFileRoute("/_authenticated/_office/work-orders/")({
  validateSearch: (s: Record<string, unknown>): Search => pickStrings(s, ["q", "status", "group", "tech", "from", "to"] as const),
  head: () => ({ meta: [{ title: "Work orders — FieldWrench Pro" }, { name: "description", content: "Search and filter all work orders." }, { property: "og:title", content: "Work orders — FieldWrench Pro" }, { property: "og:description", content: "Search and filter all work orders." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: WorkOrders,
});

const clean = (o: Record<string, string | undefined>): Search => pickStrings(o, ["q", "status", "group", "tech", "from", "to"] as const);
const today = () => toDateKey(new Date());
const PRESETS: { name: string; search: Search }[] = [
  { name: "All", search: {} },
  { name: "Open", search: { status: "scheduled,dispatched,en_route,in_progress,on_hold" } },
  { name: "Today", search: { from: "__today", to: "__today" } },
  { name: "Unscheduled", search: { status: "unscheduled" } },
  { name: "Ready to invoice", search: { status: "completed" } },
];
const VIEWS_KEY = "fw-saved-views";

function WorkOrders() {
  const s = Route.useSearch();
  const navigate = useNavigate({ from: "/work-orders/" });
  const qc = useQueryClient();
  const { data: me } = useMe();
  const canDelete = !!me?.can("delete_records");
  const del = useMutation({
    mutationFn: async (w: WoListRow) => {
      await removeWoFiles(w.id);
      const { error } = await supabase.rpc("delete_work_order", { _wo: w.id });
      if (error) throw error;
    },
    onSuccess: (_d, w) => {
      toast.success(`Deleted work order ${w.number}`);
      qc.invalidateQueries({ queryKey: ["wo-list"] });
    },
    onError: (e) => toast.error((e as Error).message),
  });
  const { data: emps } = useEmployees();
  const { data: groups } = useJobGroups();
  const [q, setQ] = useState(s.q ?? "");
  const [saved, setSaved] = useState<{ name: string; search: Search }[]>([]);
  useEffect(() => setSaved(JSON.parse(localStorage.getItem(VIEWS_KEY) ?? "[]")), []);
  useEffect(() => {
    const t = setTimeout(() => q !== (s.q ?? "") && navigate({ search: (p) => clean({ ...p, q }) }), 300);
    return () => clearTimeout(t);
  }, [q, s.q, navigate]);

  const resolve = (v?: string) => (v === "__today" ? today() : v);
  const statuses = s.status?.split(",") as WoStatus[] | undefined;
  const list = useQuery({
    queryKey: ["wo-list", s],
    queryFn: async () => {
      let qb = supabase.from("work_orders").select(WO_LIST_SELECT).order("scheduled_date", { ascending: false, nullsFirst: true }).order("created_at", { ascending: false }).limit(300);
      if (statuses?.length) qb = qb.in("status", statuses);
      if (s.group) qb = qb.eq("job_group_id", s.group);
      if (s.from) qb = qb.gte("scheduled_date", resolve(s.from)!);
      if (s.to) qb = qb.lte("scheduled_date", resolve(s.to)!);
      if (s.q) {
        const t = s.q.replace(/[%,()]/g, " ").trim();
        const { data: cust } = await supabase.from("customers").select("id").or(`name.ilike.%${t}%,company.ilike.%${t}%,phone.ilike.%${t}%`).limit(50);
        const ids = (cust ?? []).map((c) => c.id);
        qb = qb.or([`number.ilike.%${t}%`, `title.ilike.%${t}%`, `description.ilike.%${t}%`, ids.length ? `customer_id.in.(${ids.join(",")})` : null].filter(Boolean).join(","));
      }
      const { data, error } = await qb;
      if (error) throw error;
      let rows = data as unknown as WoListRow[];
      if (s.tech) rows = rows.filter((r) => r.work_order_assignments.some((a) => a.employee_id === s.tech));
      return rows;
    },
  });

  const toggleStatus = (st: WoStatus) => {
    const set = new Set(statuses ?? []);
    set.has(st) ? set.delete(st) : set.add(st);
    navigate({ search: (p) => clean({ ...p, status: [...set].join(",") }) });
  };
  const saveView = () => {
    const name = prompt("Name this view");
    if (!name) return;
    const next = [...saved.filter((v) => v.name !== name), { name, search: s }];
    setSaved(next);
    localStorage.setItem(VIEWS_KEY, JSON.stringify(next));
    toast.success(`Saved view “${name}”`);
  };
  const removeView = (name: string) => {
    const next = saved.filter((v) => v.name !== name);
    setSaved(next);
    localStorage.setItem(VIEWS_KEY, JSON.stringify(next));
  };
  const empName = (id: string) => emps?.find((e) => e.id === id);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [s.group, s.tech, s.from, s.to].filter(Boolean).length + (statuses?.length ? 1 : 0);
  const isActive = (v: Search) => JSON.stringify(v) === JSON.stringify(Object.fromEntries(Object.entries(s).filter(([, x]) => x)));

  return (
    <div>
      <PageHeader title="Work orders" subtitle={list.data ? `${list.data.length} shown` : undefined} actionsClassName="w-full md:w-auto" actions={<NewWorkOrderButton />} />
      <div className="space-y-3 border-b bg-card px-4 py-3 md:px-6">
        <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
          {[...PRESETS, ...saved].map((v) => (
            <span key={v.name} className="group inline-flex">
              <button onClick={() => navigate({ search: v.search })} className={cn("min-h-11 whitespace-nowrap rounded-md px-2.5 py-1 text-sm md:min-h-0", isActive(v.search) ? "bg-foreground text-background" : "hover:bg-muted")}>{v.name}</button>
              {saved.includes(v) && <button aria-label={`Delete view ${v.name}`} onClick={() => removeView(v.name)} className="hidden px-1 text-muted-foreground group-hover:inline"><X className="h-3 w-3" /></button>}
            </span>
          ))}
          <Button variant="ghost" size="sm" className="ml-auto shrink-0" onClick={saveView}><Bookmark /> Save view</Button>
        </div>
        <div className="relative md:hidden">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="WO #, customer, phone" className="h-11 pl-8" aria-label="Search work orders" />
        </div>
        <button type="button" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)} className="flex min-h-11 w-full items-center justify-between rounded-md border px-3 text-sm font-medium md:hidden">
          Filters{activeFilters ? ` (${activeFilters})` : ""} <span className="text-muted-foreground">{filtersOpen ? "Hide" : "Show"}</span>
        </button>
        <div className={cn("space-y-3", !filtersOpen && "hidden md:block")}>
        <div className="grid grid-cols-2 items-center gap-2 md:flex md:flex-wrap">
          <div className="relative hidden w-72 md:block">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="WO #, customer, phone, description" className="h-8 pl-8" />
          </div>
          <select value={s.group ?? ""} onChange={(e) => navigate({ search: (p) => clean({ ...p, group: e.target.value }) })} className="col-span-2 h-11 min-w-0 rounded-md border bg-background px-2 text-sm md:h-8" aria-label="Job group">
            <option value="">All job groups</option>
            {groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <select value={s.tech ?? ""} onChange={(e) => navigate({ search: (p) => clean({ ...p, tech: e.target.value }) })} className="col-span-2 h-11 min-w-0 rounded-md border bg-background px-2 text-sm md:h-8" aria-label="Technician">
            <option value="">All technicians</option>
            {emps?.map((e) => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
          <Input type="date" value={resolve(s.from) ?? ""} onChange={(e) => navigate({ search: (p) => clean({ ...p, from: e.target.value }) })} className="h-11 min-w-0 md:h-8 md:w-36" aria-label="From date" />
          <span className="hidden text-xs text-muted-foreground md:inline">to</span>
          <Input type="date" value={resolve(s.to) ?? ""} onChange={(e) => navigate({ search: (p) => clean({ ...p, to: e.target.value }) })} className="h-11 min-w-0 md:h-8 md:w-36" aria-label="To date" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((st) => (
            <button key={st} onClick={() => toggleStatus(st)} className={cn("inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-medium md:min-h-0 md:px-2.5", statuses?.includes(st) ? "border-foreground bg-foreground text-background" : "bg-card hover:bg-muted")}>
              <span className={cn("h-2 w-2 rounded-full", STATUS_DOT[st])} />{STATUS_LABEL[st]}
            </button>
          ))}
        </div>
        </div>
      </div>
      {list.isLoading ? <Loading /> : list.error ? <ErrorState error={list.error} retry={list.refetch} /> : !list.data?.length ? (
        <div className="p-6"><EmptyState title="No work orders match" hint="Try clearing filters." /></div>
      ) : (
        <>
        <table className="compact-table rows-link w-full text-sm">
          <thead className="bg-surface text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-2 pl-3 font-medium md:pl-6">WO #</th>
              <th className="py-2 font-medium">Customer / address</th>
              <th className="hidden py-2 font-medium sm:table-cell">Job group</th>
              <th className="hidden py-2 font-medium sm:table-cell">Scheduled</th>
              <th className="hidden py-2 font-medium md:table-cell">Technicians</th>
              <th className="py-2 font-medium">Status</th>
              {canDelete && <th className="py-2 pr-3 md:pr-6"><span className="sr-only">Actions</span></th>}
            </tr>
          </thead>
          <tbody>
            {list.data.map((w) => (
              <tr key={w.id} onClick={() => navigate({ to: "/work-orders/$id", params: { id: w.id } })}>
                <td className="py-2 pl-3 font-mono text-xs md:pl-6">{w.number} {w.is_demo && <DemoTag />}</td>
                <td className="py-2">
                  <p className="font-medium">{w.customers?.name} <PriorityBadge priority={w.priority} /></p>
                  {w.title && <p className="truncate text-xs font-medium">{w.title}</p>}
                  <p className="text-xs text-muted-foreground">{w.locations?.address}{w.locations?.city ? `, ${w.locations.city}` : ""}</p>
                </td>
                <td className="hidden py-2 sm:table-cell">{w.job_groups?.name ?? "—"}</td>
                <td className="hidden tabular py-2 sm:table-cell">{w.scheduled_date ? <>{fmtDate(w.scheduled_date)} <span className="text-muted-foreground">{fmtTime(w.scheduled_start)}</span></> : <span className="text-muted-foreground">—</span>}</td>
                <td className="hidden py-2 md:table-cell">
                  <div className="flex -space-x-1">
                    {w.work_order_assignments.map((a) => {
                      const e = empName(a.employee_id);
                      return <span key={a.employee_id} title={e?.full_name} className="grid h-6 w-6 place-items-center rounded-full border-2 border-card text-[10px] font-semibold text-primary-foreground" style={{ background: e?.color }}>{e?.full_name.split(" ").map((x) => x[0]).join("")}</span>;
                    })}
                  </div>
                </td>
                <td className="py-2"><StatusBadge status={w.status} /></td>
                {canDelete && <td className="py-2 pr-3 text-right md:pr-6"><ConfirmDelete label={`work order ${w.number}`} busy={del.isPending} onConfirm={() => del.mutate(w)} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
        </>
      )}
    </div>
  );
}
