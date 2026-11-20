import { resolveTechColors, useTechColorChoices } from "@/lib/techColors";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarRange, Clock, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { WO_LIST_SELECT, useEmployees, type WoListRow } from "@/lib/data";
import { fmtTime, STATUSES, STATUS_DOT, STATUS_LABEL, toDateKey, fullAddress } from "@/lib/format";
import { EmptyState, ErrorState, Loading, PageHeader, PriorityBadge, Section, StatusBadge } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { NewWorkOrderButton } from "@/components/fw/NewWorkOrderButton";

export const Route = createFileRoute("/_authenticated/_office/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — FieldWrench Pro" }, { name: "description", content: "Today's jobs, queue and utilization." }, { property: "og:title", content: "Dashboard — FieldWrench Pro" }, { property: "og:description", content: "Today's jobs, queue and utilization." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Dashboard,
});

function Dashboard() {
  const today = toDateKey(new Date());
  const { data: emps } = useEmployees();
  const q = useQuery({
    queryKey: ["dashboard", today],
    queryFn: async () => {
      const [t, u, o] = await Promise.all([
        supabase.from("work_orders").select(WO_LIST_SELECT).eq("scheduled_date", today).order("scheduled_start"),
        supabase.from("work_orders").select(WO_LIST_SELECT).eq("status", "unscheduled").order("created_at"),
        supabase.from("work_orders").select(WO_LIST_SELECT).lt("scheduled_date", today).in("status", ["scheduled", "dispatched", "en_route", "in_progress", "on_hold"]).order("scheduled_date"),
      ]);
      const err = t.error ?? u.error ?? o.error;
      if (err) throw err;
      return { today: (t.data ?? []) as unknown as WoListRow[], queue: (u.data ?? []) as unknown as WoListRow[], overdue: (o.data ?? []) as unknown as WoListRow[] };
    },
  });
  const { data: choices } = useTechColorChoices();
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error ?? new Error("Couldn't load today's jobs")} retry={q.refetch} />;
  const d = q.data;
  const active = (emps ?? []).filter((e) => e.active);
  const techColors = resolveTechColors(active.map((e) => e.id), choices ?? {});
  const byStatus = STATUSES.map((s) => ({ s, n: d.today.filter((w) => w.status === s).length })).filter((x) => x.n);

  return (
    <div>
      <PageHeader title="Dashboard" subtitle={new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} actionsClassName="w-full md:w-auto" actions={<><Button variant="outline" className="hidden md:inline-flex" asChild><Link to="/dispatch"><CalendarRange /> Open dispatch</Link></Button><NewWorkOrderButton /></>} />
      <div className="grid grid-cols-2 gap-3 p-3 md:gap-4 md:p-6 lg:grid-cols-4">
        {[
          { l: "Jobs today", v: d.today.length, i: CalendarRange },
          { l: "Unscheduled", v: d.queue.length, i: Clock },
          { l: "Overdue", v: d.overdue.length, i: AlertTriangle },
          { l: "Active techs", v: active.length, i: Users },
        ].map((k) => (
          <div key={k.l} className="min-w-0 rounded-lg border bg-card p-3 md:p-4">
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground"><span className="truncate">{k.l}</span><k.i className="h-4 w-4 shrink-0" /></div>
            <p className="tabular mt-2 font-display text-3xl font-bold">{k.v}</p>
          </div>
        ))}

        <Section title="Today by status" className="col-span-2 min-w-0">
          {byStatus.length === 0 ? <p className="text-sm text-muted-foreground">Nothing scheduled today.</p> : (
            <>
              <div className="flex h-3 overflow-hidden rounded-full">
                {byStatus.map((x) => <div key={x.s} className={STATUS_DOT[x.s]} style={{ flex: x.n }} />)}
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
                {byStatus.map((x) => <li key={x.s} className="flex min-w-0 items-center gap-2"><span className={cn("h-2 w-2 shrink-0 rounded-full", STATUS_DOT[x.s])} /><span className="truncate">{STATUS_LABEL[x.s]}</span><span className="tabular ml-auto font-medium">{x.n}</span></li>)}
              </ul>
            </>
          )}
        </Section>

        <Section title="Technician utilization (scheduled hours / 8h)" className="col-span-2 min-w-0">
          <ul className="space-y-2">
            {active.map((e) => {
              const mins = d.today.filter((w) => w.work_order_assignments.some((a) => a.employee_id === e.id)).reduce((s, w) => s + w.duration_min, 0);
              const pct = Math.min(100, Math.round((mins / 480) * 100));
              return (
                <li key={e.id} className="flex items-center gap-3 text-sm">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `var(--${techColors[e.id] ?? "tc-10"})` }} />
                  <span className="w-24 shrink-0 truncate sm:w-32">{e.full_name}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${pct}%` }} /></div>
                  <span className="tabular w-12 text-right text-muted-foreground">{pct}%</span>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section title="Today's jobs" className="col-span-2 min-w-0">
          {d.today.length === 0 ? <EmptyState title="No jobs today" /> : <JobList rows={d.today} />}
        </Section>
        <div className="col-span-2 min-w-0 space-y-4">
          <Section title="Unscheduled queue">{d.queue.length === 0 ? <p className="text-sm text-muted-foreground">Queue is clear.</p> : <JobList rows={d.queue} />}</Section>
          <Section title="Overdue">{d.overdue.length === 0 ? <p className="text-sm text-muted-foreground">Nothing overdue.</p> : <JobList rows={d.overdue} />}</Section>
        </div>
      </div>
    </div>
  );
}

function JobList({ rows }: { rows: WoListRow[] }) {
  return (
    <ul className="-my-2 divide-y">
      {rows.map((w) => (
        <li key={w.id}>
          <Link to="/work-orders/$id" params={{ id: w.id }} className="flex items-center gap-3 py-2 text-sm hover:bg-muted/50">
            <span className="tabular w-14 shrink-0 text-xs text-muted-foreground">{fmtTime(w.scheduled_start)}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{w.customers?.name} <PriorityBadge priority={w.priority} /></p>
              <p className="truncate text-xs text-muted-foreground">{w.locations && fullAddress(w.locations)} · {w.job_groups?.name}</p>
            </div>
            <StatusBadge status={w.status} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
