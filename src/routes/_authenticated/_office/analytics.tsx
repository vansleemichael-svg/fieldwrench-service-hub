import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { ErrorState, Loading, PageHeader, Section } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import { PinnedTabsList, pinnedTrigger } from "@/components/fw/PinnedTabs";
import { currentCompanyId, requirePermission, useMe, useSettings } from "@/lib/auth";
import { useEmployees, useJobGroups } from "@/lib/data";
import { fmtMoney, toDateKey } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  agingBucket, avg, balance, callbackIds, groupSum, hoursBetween, isDone, partCost, profit, r2, revenue, techStats, toCsv,
  type AClock, type AInvoice, type AJob, type AgingBucket,
} from "@/lib/analytics";

import { EquipmentCategoryTabs, useEquipmentCategory } from "@/components/fw/EquipmentCategories";
import { EQUIPMENT_CATEGORY_LABEL, filterEquipment } from "@/lib/equipmentCategories";

export const Route = createFileRoute("/_authenticated/_office/analytics")({
  beforeLoad: requirePermission("view_analytics"),
  head: () => ({ meta: [{ title: "Analytics — FieldWrench Pro" }, { name: "description", content: "Technician performance, revenue, operations and equipment analytics." }, { property: "og:title", content: "Analytics — FieldWrench Pro" }, { property: "og:description", content: "Technician performance, revenue, operations and equipment analytics." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Analytics,
});

const sel = "h-11 w-full rounded-md border bg-background px-2 text-base md:h-9 md:text-sm";
const hm = (m: number) => `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`;
const pct = (x: number | null) => (x == null ? "—" : `${Math.round(x * 100)}%`);
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function useAnalyticsData(from: string, to: string) {
  return useQuery({
    queryKey: ["analytics", from, to],
    queryFn: async () => {
      const [wo, inv, pay, clock, eq, fin] = await Promise.all([
        supabase.from("work_orders")
          .select("id,job_number,status,priority,created_at,scheduled_date,scheduled_start,completed_at,actual_start,actual_end,location_id,customer_id,duration_min,customers(name,price_levels(name)),price_levels(name),job_groups(name),work_order_assignments(employee_id,is_lead),work_order_equipment(equipment_id),work_order_line_items(qty,unit_price,unit_cost,line_type,description,price_book_item_id)")
          .or(`and(scheduled_date.gte.${from},scheduled_date.lte.${to}),and(scheduled_date.is.null,created_at.gte.${from},created_at.lte.${to}T23:59:59)`)
          .limit(5000),
        supabase.from("invoices").select("id,number,total,amount_paid,issued_at,due_at,status,customers(name)").limit(5000),
        supabase.from("payments").select("amount,created_at,payment_references(name)").gte("created_at", from).lte("created_at", `${to}T23:59:59`).limit(5000),
        supabase.from("time_clock_entries").select("employee_id,started_at,ended_at").eq("kind", "work").gte("started_at", from).lte("started_at", `${to}T23:59:59`).limit(10000),
        supabase.from("equipment").select("id,category,equipment_type,manufacturer,model,install_date,status,locations(label,address)").limit(10000),
        currentCompanyId().then((cid) => supabase.from("finance_settings").select("labor_cost_rate").eq("company_id", cid).maybeSingle()),
      ]);
      if (wo.error) throw wo.error;
      const jobs: AJob[] = (wo.data ?? []).map((w) => ({
        id: w.id, job_number: w.job_number, status: w.status, priority: w.priority, created_at: w.created_at, scheduled_date: w.scheduled_date,
        scheduled_start: w.scheduled_start, completed_at: w.completed_at, actual_start: w.actual_start, actual_end: w.actual_end,
        location_id: w.location_id, customer_id: w.customer_id, customer_name: w.customers?.name ?? "—", job_group: w.job_groups?.name ?? "No job type",
        price_level: w.price_levels?.name ?? w.customers?.price_levels?.name ?? "Default",
        lead: w.work_order_assignments.find((a) => a.is_lead)?.employee_id ?? w.work_order_assignments[0]?.employee_id ?? null,
        techs: w.work_order_assignments.map((a) => a.employee_id), equipment: w.work_order_equipment.map((e) => e.equipment_id),
        lines: w.work_order_line_items.map((l) => ({ ...l, qty: Number(l.qty), unit_price: Number(l.unit_price), unit_cost: Number(l.unit_cost) })),
      }));
      const invoices: AInvoice[] = (inv.data ?? []).map((i) => ({ id: i.id, number: i.number, customer: i.customers?.name ?? "—", total: Number(i.total), amount_paid: Number(i.amount_paid), issued_at: i.issued_at, due_at: i.due_at, status: i.status }));
      return {
        jobs, invoices, payments: (pay.data ?? []).map((p) => ({ amount: Number(p.amount), created_at: p.created_at, ref: p.payment_references?.name ?? "Other" })),
        clock: (clock.data ?? []) as AClock[], equipment: eq.data ?? [], laborRate: fin.data?.labor_cost_rate != null ? Number(fin.data.labor_cost_rate) : null,
      };
    },
  });
}

function Analytics() {
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const { data: emps } = useEmployees();
  const { data: groups } = useJobGroups();
  const today = new Date();
  const [from, setFrom] = useState(toDateKey(new Date(today.getFullYear(), today.getMonth() - 2, 1)));
  const [to, setTo] = useState(toDateKey(today));
  const [tech, setTech] = useState("");
  const [jobType, setJobType] = useState("");
  const showFin = !!me?.can("view_profit");
  const q = useAnalyticsData(from, to);

  const techs = useMemo(() => (emps ?? []).filter((e) => e.active).map((e) => ({ id: e.id, name: e.full_name })), [emps]);
  const jobs = useMemo(() => (q.data?.jobs ?? []).filter((j) => (!tech || j.techs.includes(tech)) && (!jobType || j.job_group === jobType)), [q.data, tech, jobType]);

  return (
    <div>
      <PageHeader title="Analytics" subtitle={showFin ? undefined : "Profit and cost figures are hidden for Office Staff."} />
      <div className="space-y-3 p-3 md:p-6">
        <div className="grid grid-cols-2 gap-2 rounded-lg border bg-card p-2.5 md:grid-cols-4">
          <div className="space-y-1"><Label htmlFor="af">From</Label><Input id="af" type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="h-11 text-base md:h-9 md:text-sm" /></div>
          <div className="space-y-1"><Label htmlFor="at">To</Label><Input id="at" type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="h-11 text-base md:h-9 md:text-sm" /></div>
          <div className="space-y-1"><Label htmlFor="atech">Technician</Label><select id="atech" className={sel} value={tech} onChange={(e) => setTech(e.target.value)}><option value="">All technicians</option>{techs.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="ajt">Job type</Label><select id="ajt" className={sel} value={jobType} onChange={(e) => setJobType(e.target.value)}><option value="">All job types</option>{groups?.map((g) => <option key={g.id} value={g.name}>{g.name}</option>)}</select></div>
        </div>
        {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} retry={q.refetch} /> : (
          <Tabs defaultValue="overview">
            <PinnedTabsList label="Analytics sections">
              {[["overview", "Overview"], ["techs", "Technicians"], ["money", "Money"], ["ops", "Operations"], ["equipment", "Equipment"]].map(([k, l]) => <TabsTrigger key={k} value={k!} className={pinnedTrigger}>{l}</TabsTrigger>)}
            </PinnedTabsList>
            <TabsContent value="overview"><Overview jobs={jobs} data={q.data!} techs={tech ? techs.filter((t) => t.id === tech) : techs} showFin={showFin} /></TabsContent>
            <TabsContent value="techs"><TechTab jobs={jobs} data={q.data!} techs={tech ? techs.filter((t) => t.id === tech) : techs} showFin={showFin} /></TabsContent>
            <TabsContent value="money"><MoneyTab jobs={jobs} data={q.data!} showFin={showFin} /></TabsContent>
            <TabsContent value="ops"><OpsTab jobs={jobs} techCount={techs.length} /></TabsContent>
            <TabsContent value="equipment"><EquipmentTab jobs={jobs} data={q.data!} /></TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}

type Data = NonNullable<ReturnType<typeof useAnalyticsData>["data"]>;
type T = { id: string; name: string };

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border bg-card p-2.5 md:p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="tabular mt-0.5 font-display text-lg font-bold md:text-xl">{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

interface Col<R> { key: keyof R & string; label: string; fmt?: (v: R[keyof R], r: R) => string; num?: boolean; hideOnPhone?: boolean }
function DataTable<R extends object>({ title, rows, cols, file, className }: { title: string; rows: R[]; cols: Col<R>[]; file: string; className?: string }) {
  const { data: me } = useMe();
  const canExport = !!me?.can("export_data");
  const [sort, setSort] = useState<{ key: keyof R & string; dir: 1 | -1 } | null>(null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    return [...rows].sort((a, b) => {
      const av = a[sort.key] as unknown, bv = b[sort.key] as unknown;
      const an = Number(av), bn = Number(bv);
      const cmp = av != null && bv != null && !Number.isNaN(an) && !Number.isNaN(bn) && (av as unknown) !== "" && (bv as unknown) !== ""
        ? an - bn
        : String(av ?? "").localeCompare(String(bv ?? ""));
      return cmp * sort.dir;
    });
  }, [rows, sort]);
  const exportCsv = () => {
    const csv = toCsv(rows.map((r) => Object.fromEntries(cols.map((c) => [c.label, r[c.key] as unknown]))));
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = `${file}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  return (
    <Section title={title} {...(className ? { className } : {})} actions={<Button size="sm" variant="outline" className="min-h-11 md:min-h-8" onClick={exportCsv} disabled={!rows.length || !canExport} title={canExport ? undefined : "You don't have permission to export"} aria-label={`Export ${title} as CSV`}><Download /> CSV</Button>}>
      {!rows.length ? <p className="text-sm text-muted-foreground">No data for these filters.</p> : (
        <div className="overflow-x-auto">
          <table className="compact-table w-full text-sm">
            <thead><tr className="border-b text-left text-xs text-muted-foreground">{cols.map((c) => (
              <th key={c.key} scope="col" aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined} className={cn("py-1.5 pr-3 font-medium", c.num && "text-right", c.hideOnPhone && "hidden sm:table-cell")}>
                <button type="button" className={cn("inline-flex min-h-6 items-center gap-0.5 hover:text-foreground", c.num && "flex-row-reverse")} onClick={() => setSort((s) => s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 })}>
                  {c.label}<span aria-hidden="true" className="text-[9px]">{sort?.key === c.key ? (sort.dir === 1 ? "▲" : "▼") : ""}</span>
                </button>
              </th>
            ))}</tr></thead>
            <tbody>{sorted.map((r, i) => <tr key={i} className="border-b last:border-0">{cols.map((c) => <td key={c.key} className={cn("py-1.5 pr-3", c.num && "tabular text-right", c.hideOnPhone && "hidden sm:table-cell")}>{c.fmt ? c.fmt(r[c.key], r) : String((r[c.key] as unknown) ?? "—")}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

const money = (v: unknown) => fmtMoney(Number(v));
function ChartBox({ title, children }: { title: string; children: React.ReactElement }) {
  return <Section title={title}><div className="h-40 w-full md:h-48"><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div></Section>;
}
const axis = { fontSize: 11, fill: "var(--muted-foreground)" };
const tip = { contentStyle: { background: "var(--card)", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, color: "var(--foreground)" } };

function monthly(jobs: AJob[]) {
  const m = new Map<string, { month: string; revenue: number; jobs: number }>();
  for (const j of jobs.filter(isDone)) {
    const k = (j.completed_at ?? j.scheduled_date ?? j.created_at).slice(0, 7);
    const cur = m.get(k) ?? { month: k, revenue: 0, jobs: 0 };
    cur.revenue = r2(cur.revenue + revenue(j)); cur.jobs++; m.set(k, cur);
  }
  return [...m.values()].sort((a, b) => a.month.localeCompare(b.month));
}

function techColumns(showFin: boolean): Col<ReturnType<typeof techStats>[number]>[] {
  return [
    { key: "name", label: "Technician" },
    { key: "jobs", label: "Completed", num: true },
    { key: "revenue", label: "Revenue", num: true, fmt: money },
    ...(showFin ? [{ key: "profit" as const, label: "Profit", num: true, fmt: money }] : []),
    { key: "avgTicket", label: "Avg ticket", num: true, fmt: money },
    { key: "onSiteMin", label: "On-site total", num: true, fmt: (v) => hm(Number(v)), hideOnPhone: true },
    { key: "avgOnSiteMin", label: "On-site avg", num: true, fmt: (v) => hm(Number(v)) },
    { key: "driveMin", label: "Drive time", num: true, fmt: (v) => hm(Number(v)), hideOnPhone: true },
    { key: "utilization", label: "Utilization", num: true, fmt: (v) => pct(v as number | null), hideOnPhone: true },
    { key: "callbackRate", label: "Callback rate", num: true, fmt: (v) => pct(v as number | null), hideOnPhone: true },
  ];
}

function Overview({ jobs, data, techs, showFin }: { jobs: AJob[]; data: Data; techs: T[]; showFin: boolean }) {
  const done = jobs.filter(isDone);
  const rev = done.reduce((s, j) => s + revenue(j), 0);
  const prof = done.reduce((s, j) => s + profit(j, data.laborRate), 0);
  const cb = callbackIds(jobs);
  const outstanding = data.invoices.reduce((s, i) => s + Math.max(0, balance(i)), 0);
  const rows = techStats(jobs, data.clock, techs, data.laborRate).sort((a, b) => b.revenue - a.revenue);
  const m = monthly(jobs);
  return (
    <div className="space-y-3 pt-1">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi label="Revenue" value={fmtMoney(rev)} hint={`${done.length} completed jobs`} />
        {showFin ? <Kpi label="Profit" value={fmtMoney(prof)} hint={data.laborRate == null ? "Labor cost not set" : `Labor at ${fmtMoney(data.laborRate)}/h`} /> : <Kpi label="Jobs in range" value={String(jobs.length)} />}
        <Kpi label="Average ticket" value={fmtMoney(done.length ? rev / done.length : 0)} />
        <Kpi label="Callback rate" value={pct(done.length ? done.filter((j) => cb.has(j.id)).length / done.length : null)} hint="Repeat visit within 30 days" />
        <Kpi label="Outstanding invoices" value={fmtMoney(outstanding)} />
        <Kpi label="Payments collected" value={fmtMoney(data.payments.reduce((s, p) => s + p.amount, 0))} />
        <Kpi label="Emergency jobs" value={String(jobs.filter((j) => j.priority === "emergency").length)} />
        <Kpi label="Unscheduled" value={String(jobs.filter((j) => j.status === "unscheduled").length)} />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <ChartBox title="Revenue by month">
          <LineChart data={m}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="month" tick={axis} /><YAxis tick={axis} width={60} /><Tooltip {...tip} formatter={(v: number) => fmtMoney(v)} /><Line type="monotone" dataKey="revenue" stroke="var(--primary)" strokeWidth={2} dot={{ r: 3 }} /></LineChart>
        </ChartBox>
        <ChartBox title="Completed jobs by month">
          <BarChart data={m}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="month" tick={axis} /><YAxis tick={axis} width={40} allowDecimals={false} /><Tooltip {...tip} /><Bar dataKey="jobs" fill="var(--link)" radius={[4, 4, 0, 0]} maxBarSize={48} /></BarChart>
        </ChartBox>
      </div>
      <DataTable title="Technician leaderboard" file="technician-leaderboard" rows={rows} cols={techColumns(showFin).slice(0, showFin ? 6 : 5).concat(techColumns(showFin).slice(-2))} />
    </div>
  );
}

function TechTab({ jobs, data, techs, showFin }: { jobs: AJob[]; data: Data; techs: T[]; showFin: boolean }) {
  const rows = techStats(jobs, data.clock, techs, data.laborRate).sort((a, b) => b.revenue - a.revenue);
  const total = rows.reduce((s, r) => ({ ...s, jobs: s.jobs + r.jobs, revenue: r2(s.revenue + r.revenue), profit: r2(s.profit + r.profit), onSiteMin: s.onSiteMin + r.onSiteMin, driveMin: s.driveMin + r.driveMin, clockedMin: s.clockedMin + r.clockedMin, callbacks: s.callbacks + r.callbacks }),
    { id: "total", name: "Total", jobs: 0, revenue: 0, profit: 0, onSiteMin: 0, avgOnSiteMin: 0, driveMin: 0, clockedMin: 0, utilization: null as number | null, avgTicket: 0, callbacks: 0, callbackRate: null as number | null });
  total.avgTicket = total.jobs ? r2(total.revenue / total.jobs) : 0;
  total.utilization = total.clockedMin ? Math.min(1, total.onSiteMin / total.clockedMin) : null;
  total.callbackRate = total.jobs ? total.callbacks / total.jobs : null;
  return (
    <div className="space-y-3 pt-1">
      <div className="grid gap-3 lg:grid-cols-2">
        <ChartBox title="Revenue by technician">
          <BarChart data={rows}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="name" tick={axis} interval={0} angle={-20} textAnchor="end" height={50} /><YAxis tick={axis} width={60} /><Tooltip {...tip} formatter={(v: number) => fmtMoney(v)} /><Bar dataKey="revenue" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={48} /></BarChart>
        </ChartBox>
        <DataTable title="Technician performance" file="technician-performance" rows={rows.length ? [...rows, total] : []} cols={techColumns(showFin)} />
      </div>
      <p className="text-xs text-muted-foreground">On-site time comes from technician check-in/check-out. Drive time is the gap between one check-out and the next check-in the same day. Utilization is on-site time divided by clocked-in time. Revenue goes to the lead technician.</p>
    </div>
  );
}

function MoneyTab({ jobs, data, showFin }: { jobs: AJob[]; data: Data; showFin: boolean }) {
  const done = jobs.filter(isDone);
  const m = monthly(jobs);
  const byType = groupSum(done, (j) => j.job_group, revenue);
  const byCust = groupSum(done, (j) => j.customer_name, revenue).slice(0, 25);
  const byTier = groupSum(done, (j) => j.price_level, revenue);
  const parts = new Map<string, { part: string; qty: number; revenue: number; cost: number }>();
  for (const j of done) for (const l of j.lines) if (l.line_type !== "labor" && l.line_type !== "service_call") {
    const p = parts.get(l.description) ?? { part: l.description, qty: 0, revenue: 0, cost: 0 };
    p.qty += l.qty; p.revenue = r2(p.revenue + l.qty * l.unit_price); p.cost = r2(p.cost + l.qty * l.unit_cost); parts.set(l.description, p);
  }
  const partRows = [...parts.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 25).map((p) => ({ ...p, margin: p.revenue ? (p.revenue - p.cost) / p.revenue : null }));
  const partRev = partRows.reduce((s, p) => s + p.revenue, 0), partCst = done.reduce((s, j) => s + partCost(j), 0);
  const now = new Date();
  const open = data.invoices.filter((i) => balance(i) > 0.005).map((i) => ({ number: i.number ?? "—", customer: i.customer, due: i.due_at ?? i.issued_at ?? "—", balance: balance(i), bucket: agingBucket(i, now) }));
  const buckets: AgingBucket[] = ["Current", "1–30", "31–60", "61–90", "90+"];
  const aging = buckets.map((b) => ({ bucket: b, invoices: open.filter((o) => o.bucket === b).length, balance: r2(open.filter((o) => o.bucket === b).reduce((s, o) => s + o.balance, 0)) }));
  const payByRef = groupSum(data.payments, (p) => p.ref, (p) => p.amount).map((x) => ({ method: x.key, amount: x.value }));
  const kv = (rows: { key: string; value: number }[]) => rows.map((r) => ({ name: r.key, revenue: r.value }));
  return (
    <div className="space-y-3 pt-1">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi label="Revenue" value={fmtMoney(done.reduce((s, j) => s + revenue(j), 0))} />
        {showFin && <Kpi label="Parts margin" value={pct(partRev ? (partRev - partCst) / partRev : null)} hint={`${fmtMoney(partRev)} sold · ${fmtMoney(partCst)} cost`} />}
        <Kpi label="Outstanding" value={fmtMoney(open.reduce((s, o) => s + o.balance, 0))} hint={`${open.length} invoices`} />
        <Kpi label="Payments collected" value={fmtMoney(data.payments.reduce((s, p) => s + p.amount, 0))} />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <ChartBox title="Revenue by month">
          <BarChart data={m}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="month" tick={axis} /><YAxis tick={axis} width={60} /><Tooltip {...tip} formatter={(v: number) => fmtMoney(v)} /><Bar dataKey="revenue" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={48} /></BarChart>
        </ChartBox>
        <DataTable title="Revenue by month" file="revenue-by-month" rows={m} cols={[{ key: "month", label: "Month" }, { key: "jobs", label: "Jobs", num: true }, { key: "revenue", label: "Revenue", num: true, fmt: money }]} />
        <DataTable title="Revenue by job type" file="revenue-by-job-type" rows={kv(byType)} cols={[{ key: "name", label: "Job type" }, { key: "revenue", label: "Revenue", num: true, fmt: money }]} />
        <DataTable title="Revenue by price tier" file="revenue-by-price-tier" rows={kv(byTier)} cols={[{ key: "name", label: "Price tier" }, { key: "revenue", label: "Revenue", num: true, fmt: money }]} />
        <DataTable title="Top customers" file="revenue-by-customer" rows={kv(byCust)} cols={[{ key: "name", label: "Customer" }, { key: "revenue", label: "Revenue", num: true, fmt: money }]} />
      </div>
      <DataTable title="Top-selling parts" file="top-parts" rows={partRows} cols={[{ key: "part", label: "Part" }, { key: "qty", label: "Qty", num: true }, { key: "revenue", label: "Sold", num: true, fmt: money }, ...(showFin ? [{ key: "cost" as const, label: "Cost", num: true, fmt: money, hideOnPhone: true }, { key: "margin" as const, label: "Margin", num: true, fmt: (v: unknown) => pct(v as number | null) }] : [])]} />
      <div className="grid gap-3 lg:grid-cols-2">
        <DataTable title="Invoice aging" file="invoice-aging" rows={aging} cols={[{ key: "bucket", label: "Days past due" }, { key: "invoices", label: "Invoices", num: true }, { key: "balance", label: "Balance", num: true, fmt: money }]} />
        <DataTable title="Payments collected" file="payments" rows={payByRef} cols={[{ key: "method", label: "Method" }, { key: "amount", label: "Amount", num: true, fmt: money }]} />
      </div>
      <DataTable title="Outstanding invoices" file="outstanding-invoices" rows={open.sort((a, b) => b.balance - a.balance)} cols={[{ key: "number", label: "Invoice" }, { key: "customer", label: "Customer" }, { key: "due", label: "Due", hideOnPhone: true }, { key: "bucket", label: "Aging", hideOnPhone: true }, { key: "balance", label: "Balance", num: true, fmt: money }]} />
    </div>
  );
}

function OpsTab({ jobs, techCount }: { jobs: AJob[]; techCount: number }) {
  const todayKey = toDateKey(new Date());
  const perDay = new Map<string, number>();
  for (const j of jobs) if (j.scheduled_date) perDay.set(j.scheduled_date, (perDay.get(j.scheduled_date) ?? 0) + 1);
  const days = [...perDay.entries()].sort().map(([day, n]) => ({ day: day.slice(5), jobs: n, capacity: techCount * 4 }));
  const unscheduled = jobs.filter((j) => j.status === "unscheduled");
  const overdue = jobs.filter((j) => j.scheduled_date && j.scheduled_date < todayKey && !isDone(j) && j.status !== "cancelled");
  const c2s = avg(jobs.map((j) => hoursBetween(j.created_at, j.scheduled_start)).filter((x): x is number => x != null && x >= 0));
  const s2c = avg(jobs.map((j) => hoursBetween(j.scheduled_start, j.completed_at)).filter((x): x is number => x != null && x >= 0));
  const c2c = avg(jobs.map((j) => hoursBetween(j.created_at, j.completed_at)).filter((x): x is number => x != null && x >= 0));
  const h = (x: number | null) => (x == null ? "—" : x >= 48 ? `${(x / 24).toFixed(1)} days` : `${x.toFixed(1)} h`);
  const mix = ["emergency", "high", "normal", "low"].map((p) => ({ priority: p, jobs: jobs.filter((j) => j.priority === p).length }));
  const busiest = WEEKDAYS.map((d, i) => ({ day: d, jobs: jobs.filter((j) => j.scheduled_date && new Date(`${j.scheduled_date}T12:00:00`).getDay() === i).length }));
  const list = (rows: AJob[]) => rows.map((j) => ({ job: j.job_number, customer: j.customer_name, type: j.job_group, date: j.scheduled_date ?? j.created_at.slice(0, 10), priority: j.priority }));
  const listCols: Col<ReturnType<typeof list>[number]>[] = [{ key: "job", label: "Job #" }, { key: "customer", label: "Customer" }, { key: "type", label: "Job type", hideOnPhone: true }, { key: "date", label: "Date" }, { key: "priority", label: "Priority", hideOnPhone: true }];
  return (
    <div className="space-y-3 pt-1">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Kpi label="Created → scheduled" value={h(c2s)} />
        <Kpi label="Scheduled → completed" value={h(s2c)} />
        <Kpi label="Created → completed" value={h(c2c)} />
        <Kpi label="Emergency share" value={pct(jobs.length ? mix[0]!.jobs / jobs.length : null)} hint={`${mix[0]!.jobs} emergency · ${jobs.length - mix[0]!.jobs} routine`} />
      </div>
      <ChartBox title={`Jobs per day vs capacity (${techCount} techs × 4 jobs)`}>
        <BarChart data={days}><CartesianGrid stroke="var(--border)" strokeDasharray="3 3" /><XAxis dataKey="day" tick={axis} /><YAxis tick={axis} width={36} allowDecimals={false} /><Tooltip {...tip} /><Bar dataKey="jobs" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={48} /><Bar dataKey="capacity" fill="var(--muted-foreground)" fillOpacity={0.25} radius={[4, 4, 0, 0]} maxBarSize={48} /></BarChart>
      </ChartBox>
      <div className="grid gap-3 lg:grid-cols-2">
        <DataTable title="Emergency vs routine" file="priority-mix" rows={mix} cols={[{ key: "priority", label: "Priority" }, { key: "jobs", label: "Jobs", num: true }]} />
        <DataTable title="Busiest days" file="busiest-days" rows={busiest} cols={[{ key: "day", label: "Day" }, { key: "jobs", label: "Jobs", num: true }]} />
      </div>
      <DataTable title={`Overdue jobs (${overdue.length})`} file="overdue-jobs" rows={list(overdue)} cols={listCols} />
      <DataTable title={`Unscheduled jobs (${unscheduled.length})`} file="unscheduled-jobs" rows={list(unscheduled)} cols={listCols} />
    </div>
  );
}

function EquipmentTab({ jobs, data }: { jobs: AJob[]; data: Data }) {
  const [category, setCategory] = useEquipmentCategory("office:analytics:equipment");
  const equipment = filterEquipment(data.equipment, category);
  const visits = new Map<string, number>();
  for (const j of jobs) for (const e of j.equipment) visits.set(e, (visits.get(e) ?? 0) + 1);
  const byModel = new Map<string, { brand: string; model: string; units: number; visits: number }>();
  for (const e of equipment) {
    const v = visits.get(e.id) ?? 0;
    if (v < 2) continue;
    const k = `${e.manufacturer ?? "Unknown"}|${e.model ?? "—"}`;
    const cur = byModel.get(k) ?? { brand: e.manufacturer ?? "Unknown", model: e.model ?? "—", units: 0, visits: 0 };
    cur.units++; cur.visits += v; byModel.set(k, cur);
  }
  const now = Date.now();
  const eol = equipment
    .filter((e) => e.install_date && e.status !== "retired")
    .map((e) => ({ type: `${EQUIPMENT_CATEGORY_LABEL[e.category]} · ${e.equipment_type}`, brand: e.manufacturer ?? "—", model: e.model ?? "—", site: e.locations?.label ?? e.locations?.address ?? "—", installed: e.install_date!, age: Math.floor((now - Date.parse(e.install_date!)) / (365.25 * 86400000)) }))
    .filter((e) => e.age >= 12)
    .sort((a, b) => b.age - a.age);
  return (
    <div className="space-y-3 pt-1">
      <EquipmentCategoryTabs items={data.equipment} value={category} onChange={setCategory} />
      <DataTable title="Repeat-failure equipment (2+ visits in range)" file="repeat-failures" rows={[...byModel.values()].sort((a, b) => b.visits - a.visits)} cols={[{ key: "brand", label: "Brand" }, { key: "model", label: "Model" }, { key: "units", label: "Units", num: true }, { key: "visits", label: "Visits", num: true }]} />
      <DataTable title="Equipment nearing end of life (12+ years)" file="end-of-life" rows={eol} cols={[{ key: "type", label: "Type" }, { key: "brand", label: "Brand" }, { key: "model", label: "Model" }, { key: "site", label: "Site", hideOnPhone: true }, { key: "installed", label: "Installed", hideOnPhone: true }, { key: "age", label: "Age (yrs)", num: true }]} />
    </div>
  );
}
