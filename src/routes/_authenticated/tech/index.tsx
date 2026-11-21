import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, History, MapPin, Pencil, Search, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { meQuery, settingsQuery, useMe } from "@/lib/auth";
import { getTechPreview, useTechIdentity } from "@/lib/techPreview";
import { techScheduleQuery, employeesQuery, useEmployees } from "@/lib/data";
import { statusCodesQuery, useStatusCodes } from "@/lib/lookups";
import { jobNo, rangeFor, RANGE_LABEL, type RangeKey } from "@/lib/pricing";
import { fmtDate, fmtTime, fullAddress, mapsUrl } from "@/lib/format";
import { dateKeyIn, firstJobToday } from "@/lib/driveTime";
import { getLeaveBy } from "@/lib/driveTime.functions";
import { EmptyState, ErrorState, Loading, StatusCodeBadge } from "@/components/fw/common";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useNotifications } from "@/lib/notifications";
import { shopStopsQuery } from "@/lib/shopStops";
import { ShopStopCard } from "@/components/fw/ShopStopCard";
import { stopFingerprint } from "@/lib/shopStopRules";

export const Route = createFileRoute("/_authenticated/tech/")({
  loader: async ({ context }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (!me) return;
    const preview = getTechPreview();
    const previewing = me.isStaff && (!!preview || !me.isTech);
    const settings = await context.queryClient.ensureQueryData(settingsQuery);
    const employeeId = previewing ? preview?.employeeId ?? null : me.employeeId;
    await Promise.all([
      context.queryClient.ensureQueryData(techScheduleQuery({ range: "today", inv: false, prop: false, employeeId: previewing ? preview?.employeeId ?? null : me.employeeId, previewing, userId: me.userId })),
      context.queryClient.ensureQueryData(statusCodesQuery),
      context.queryClient.ensureQueryData(shopStopsQuery(employeeId ? me.companyId : null, dateKeyIn(new Date(), settings?.time_zone), employeeId, me.userId)),
      ...(previewing ? [context.queryClient.ensureQueryData(employeesQuery)] : []),
    ]);
  },
  errorComponent: ({ error }) => <ErrorState error={error} />,
  notFoundComponent: () => <ErrorState error={new Error("Schedule not found")} />,
  head: () => ({ meta: [
    { title: "Today's job schedule — FieldWrench Pro" },
    { name: "description", content: "Your assigned service jobs and today's technician schedule in FieldWrench Pro." },
    { property: "og:title", content: "Today's job schedule — FieldWrench Pro" },
    { property: "og:description", content: "Your assigned service jobs and today's technician schedule in FieldWrench Pro." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: Schedule,
});

const DOC_LABEL: Record<string, string> = { work_order: "Work Order", invoice: "Invoice", proposal: "Proposal" };
const PAGE_SIZES = [10, 25, 50, 100, 500, 0];

function Schedule() {
  const { data: notifications } = useNotifications();
  const tag = (id: string) => { const n = notifications?.find((n) => n.work_order_id === id && !n.read_at && n.type !== "removed"); return n ? n.type === "assigned" ? "NEW" : "MOVED" : null; };
  const { data: me } = useMe();
  const { data: settings } = useSuspenseQuery(settingsQuery);
  const ident = useTechIdentity();
  const empId = ident.employeeId;
  const { data: emps } = useEmployees(ident.previewing);
  const whoName = ident.previewing ? emps?.find((e) => e.id === empId)?.full_name ?? "—" : me?.name;
  const { data: statusCodes } = useStatusCodes();
  const qc = useQueryClient();
  const [draft, setDraft] = useState({ range: "today" as RangeKey, inv: false, prop: false });
  const [applied, setApplied] = useState(draft);
  const [size, setSize] = useState(25);
  const [page, setPage] = useState(0);
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const q = useSuspenseQuery(techScheduleQuery({ ...applied, employeeId: empId, previewing: ident.previewing, userId: me?.userId ?? "" }));
  const stopDate = dateKeyIn(new Date(Date.now() + (applied.range === "tomorrow" ? 86_400_000 : 0)), settings?.time_zone);
  const { data: stops } = useSuspenseQuery(shopStopsQuery(empId ? me?.companyId ?? null : null, stopDate, empId, me?.userId ?? ""));
  const stop = stops.find((s) => s.employee_id === empId) ?? null;


  const filtered = useMemo(() => {
    const t = term.trim().toLowerCase();
    const rows = q.data ?? [];
    if (!t) return rows;
    return rows.filter((w) => [w.customers?.name, w.locations?.label, w.locations?.address, w.locations?.city, w.description, jobNo(w.customers?.customer_number, w.job_number)].some((s) => s?.toLowerCase().includes(t)));
  }, [q.data, term]);
  const pages = size ? Math.max(1, Math.ceil(filtered.length / size)) : 1;
  const rows = size ? filtered.slice(page * size, page * size + size) : filtered;
  // Only the day's earliest job ever asks for a drive time, and the server
  // re-checks that it really is the caller's first job before answering.
  const firstToday = useMemo(() => firstJobToday(q.data ?? [], settings?.time_zone, applied.range === "tomorrow" ? 1 : 0), [q.data, applied.range, settings?.time_zone]);
  const { data: drive } = useQuery({
    queryKey: ["leave-by", me?.companyId, firstToday?.id ?? null, empId, ident.previewing, stopFingerprint(stop)],
    enabled: !!firstToday && !ident.previewing,
    staleTime: 5 * 60_000,
    queryFn: () => { if (!firstToday) throw new Error("No first job"); return getLeaveBy({ data: { workOrderId: firstToday.id } }); },
  });

  const code = (id: string | null) => statusCodes?.find((s) => s.id === id);
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="p-4 md:p-6">
      <h1 className="font-display text-xl font-bold leading-tight md:text-2xl">Job Schedule for <span className="uppercase">{whoName}</span> <span className="text-muted-foreground">{format(new Date(), "MM/dd/yyyy")}</span></h1>
      {me?.isStaff && !me.employeeId && <p className="mt-2 rounded-md border bg-accent px-3 py-2 text-xs text-accent-foreground">Office preview: showing every technician's jobs.</p>}

      <div className="mt-4 grid gap-2 rounded-lg border bg-card p-3 md:flex md:flex-wrap md:items-center">
        <select aria-label="Date range" value={draft.range} onChange={(e) => setDraft({ ...draft, range: e.target.value as RangeKey })} className="h-11 rounded-md border bg-background px-2 text-sm">
          {(Object.keys(RANGE_LABEL) as RangeKey[]).map((k) => <option key={k} value={k}>{RANGE_LABEL[k]}</option>)}
        </select>
        <div className="flex gap-4">
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={draft.inv} onChange={(e) => setDraft({ ...draft, inv: e.target.checked })} />Include Invoices</label>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={draft.prop} onChange={(e) => setDraft({ ...draft, prop: e.target.checked })} />Include Proposals</label>
        </div>
        <Button className="h-11" onClick={() => { setApplied(draft); setPage(0); }}>Apply Filter</Button>
        <div className="flex gap-2 md:ml-auto">
          <select aria-label="Rows per page" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0); }} className="h-11 rounded-md border bg-background px-2 text-sm">
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n ? `${n} rows` : "All"}</option>)}
          </select>
          <div className="relative flex-1 md:w-64">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={term} onChange={(e) => { setTerm(e.target.value); setPage(0); }} placeholder="Search" className="h-11 pl-8" aria-label="Search jobs" />
          </div>
        </div>
      </div>

      {stop && <ShopStopCard stop={stop} timeZone={settings?.time_zone ?? "America/New_York"} previewing={ident.previewing} />}
      <div className="mt-4">
        {q.isLoading ? <div role="status" aria-label="Loading today's jobs" className="space-y-3"><span className="sr-only">Loading today's jobs</span>{[0, 1, 2].map((n) => <div key={n} className="space-y-3 rounded-lg border bg-card p-4"><div className="h-4 w-1/3 animate-pulse rounded bg-muted" /><div className="h-5 w-2/3 animate-pulse rounded bg-muted" /><div className="h-4 w-full animate-pulse rounded bg-muted" /></div>)}</div> : q.error ? <ErrorState error={q.error} retry={q.refetch} /> : rows.length === 0 ? <EmptyState title="No jobs found" hint="Try another date range or clear the search." /> : (
          <>
            {/* Mobile: tiles */}
            <ol className="space-y-3 md:hidden">
              {rows.map((w) => {
                const addr = w.locations ? fullAddress(w.locations) : "";
                const exp = open.has(w.id);
                return (
                  <li key={w.id} className="overflow-hidden rounded-xl border bg-card shadow-tile">
                    <Link to="/tech/jobs/$id" params={{ id: w.id }} className="block p-4 active:bg-muted">
                      <div className="flex items-center gap-2">
                        <StatusCodeBadge code={code(w.status_code_id)} />{tag(w.id) && <span className="rounded bg-primary px-1.5 py-0.5 text-xs font-bold text-primary-foreground">{tag(w.id)}</span>}
                        <span className="font-mono text-sm font-semibold">{jobNo(w.customers?.customer_number, w.job_number)}</span>
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">{DOC_LABEL[w.doc_type]}</span>
                        {w.work_order_assignments.length > 1 && <Users className="h-4 w-4 text-muted-foreground" aria-label="Multiple technicians" />}
                      </div>
                      <p className="tabular mt-2 text-sm font-semibold">{fmtDate(w.scheduled_date)} · {fmtTime(w.scheduled_start)}–{fmtTime(w.scheduled_end)}</p>
                      <p className="mt-1 text-lg font-semibold leading-tight">{w.locations?.label ?? w.customers?.name}</p>
                      {w.title && <p className="mt-0.5 text-sm font-medium">{w.title}</p>}
                      <p className="text-sm text-muted-foreground">{addr}</p>
                      {w.id === firstToday?.id && drive && (
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold">
                          <span className="tabular">Leave by {fmtTime(drive.leaveBy)} · {drive.minutes} min drive</span>
                          {drive.lateMinutes > 0 && <span className="text-destructive">Shop Stop conflicts with arrival by {drive.lateMinutes} min</span>}
                          <a href={drive.navUrl} target="_blank" rel="noreferrer" className="rounded-full border border-primary/40 px-2 py-0.5 font-medium text-primary active:bg-muted">Navigate</a>
                        </p>
                      )}
                      {w.ai_summary && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{w.ai_summary}</p>}
                    </Link>
                    <div className="px-4 pb-3">
                      <p className={cn("text-sm", !exp && "line-clamp-2")}>{w.description}</p>
                      {(w.description?.length ?? 0) > 90 && <button className="text-xs font-medium text-primary" onClick={() => toggle(w.id)}>{exp ? "Show less" : "Show more"}</button>}
                    </div>
                    <div className="grid grid-cols-3 border-t text-sm font-medium">
                      <a href={mapsUrl(addr)} target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center gap-1.5 text-primary active:bg-muted"><MapPin className="h-4 w-4" /> Map</a>
                      {w.locations ? <Link to="/tech/sites/$id" params={{ id: w.locations.id }} className="flex min-h-12 items-center justify-center gap-1.5 border-x active:bg-muted"><History className="h-4 w-4" /> History</Link> : <span />}
                      <Link to="/tech/jobs/$id" params={{ id: w.id }} className="flex min-h-12 items-center justify-center gap-1.5 active:bg-muted"><Pencil className="h-4 w-4" /> Open</Link>
                    </div>
                  </li>
                );
              })}
            </ol>
            {/* Desktop: dense table */}
            <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                  <tr>{["Location", "Job Number", "Scheduled Dates", "Type", "Status", "Services Scheduled", "History", "Actions"].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody>
                  {rows.map((w) => {
                    const addr = w.locations ? fullAddress(w.locations) : "";
                    const exp = open.has(w.id);
                    return (
                      <tr key={w.id} className="border-t align-top hover:bg-muted/30">
                        <td className="px-3 py-2"><p className="font-medium">{w.locations?.label ?? w.customers?.name}</p>{w.title && <p className="text-xs font-medium">{w.title}</p>}<p className="text-xs text-muted-foreground">{addr}</p>{w.ai_summary && <p className="line-clamp-2 text-xs text-muted-foreground">{w.ai_summary}</p>}</td>
                        <td className="px-3 py-2 font-mono text-xs">{jobNo(w.customers?.customer_number, w.job_number)}</td>
                        <td className="tabular whitespace-nowrap px-3 py-2">{fmtDate(w.scheduled_date)}<span className="block text-xs text-muted-foreground">{fmtTime(w.scheduled_start)}–{fmtTime(w.scheduled_end)}</span>{w.id === firstToday?.id && drive && <><span className="mt-0.5 block text-xs font-semibold">Leave by {fmtTime(drive.leaveBy)} · {drive.minutes} min drive <a href={drive.navUrl} target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-2 hover:underline">Navigate</a></span>{drive.lateMinutes > 0 && <span className="block whitespace-normal text-xs text-destructive">Shop Stop conflicts with arrival by {drive.lateMinutes} min</span>}</>}</td>
                        <td className="px-3 py-2 text-xs">{DOC_LABEL[w.doc_type]}</td>
                        <td className="px-3 py-2"><StatusCodeBadge code={code(w.status_code_id)} />{tag(w.id) && <span className="rounded bg-primary px-1.5 py-0.5 text-xs font-bold text-primary-foreground">{tag(w.id)}</span>}</td>
                        <td className="max-w-md px-3 py-2"><p className={cn(!exp && "line-clamp-2")}>{w.description}</p>{(w.description?.length ?? 0) > 120 && <button className="text-xs text-primary" onClick={() => toggle(w.id)}>{exp ? "less" : "more"}</button>}</td>
                        <td className="px-3 py-2">{w.locations && <Link to="/tech/sites/$id" params={{ id: w.locations.id }} aria-label="Site history" className="inline-flex rounded p-1.5 hover:bg-muted"><History className="h-4 w-4" /></Link>}</td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <a href={mapsUrl(addr)} target="_blank" rel="noreferrer" aria-label="Directions" className="inline-flex rounded p-1.5 text-primary hover:bg-muted"><MapPin className="h-4 w-4" /></a>
                          <Link to="/tech/jobs/$id" params={{ id: w.id }} aria-label="Open job" className="inline-flex rounded p-1.5 hover:bg-muted"><Pencil className="h-4 w-4" /></Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
              <span>{filtered.length} job{filtered.length === 1 ? "" : "s"}</span>
              {pages > 1 && (
                <div className="flex items-center gap-2">
                  <Button size="icon" variant="outline" className="h-10 w-10" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft /></Button>
                  <span>Page {page + 1} of {pages}</span>
                  <Button size="icon" variant="outline" className="h-10 w-10" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight /></Button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
