import { createFileRoute } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { describeEvent, type ActivityRow } from "@/lib/platformActivity";
import { ActivityTimeline } from "@/components/platform/activity";
import { Card, Empty, PageTitle, SkeletonRows, useCompanies } from "@/components/platform/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/platform/activity")({
  head: () => ({ meta: [{ title: "Activity — FieldWrench Pro console" }, { name: "description", content: "Everything that happened across all companies." }, { property: "og:title", content: "Activity — FieldWrench Pro console" }, { property: "og:description", content: "Everything that happened across all companies." }] }),
  component: ActivityPage,
});

type Row = ActivityRow & { company_id: string | null; actor: string | null; total: number };
type Filters = { company: string; actor: string; action: string; from: string; to: string };
const EMPTY: Filters = { company: "", actor: "", action: "", from: "", to: "" };
const sel = "h-11 w-full rounded-md border bg-card px-2 text-sm";

function ActivityPage() {
  const companies = useCompanies();
  const [f, setF] = useState<Filters>(EMPTY);
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"timeline" | "table">("timeline");
  const opts = useQuery({ queryKey: ["platform", "activity-filters"], queryFn: async () => { const { data, error } = await supabase.rpc("platform_activity_filters"); if (error) throw error; return data as unknown as { actions: string[]; actors: { id: string; name: string }[] }; } });
  const q = useQuery({
    queryKey: ["platform", "activity", "page", f, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("platform_activity_page", {
        ...(f.company ? { _company: f.company } : {}), ...(f.actor ? { _actor: f.actor } : {}), ...(f.action ? { _action: f.action } : {}),
        ...(f.from ? { _from: f.from } : {}), ...(f.to ? { _to: f.to } : {}), _page: page,
      });
      if (error) throw error;
      return (data ?? []) as unknown as Row[];
    },
  });
  const set = (k: keyof Filters, v: string) => { setF((x) => ({ ...x, [k]: v })); setPage(0); };
  const total = Number(q.data?.[0]?.total ?? 0);
  const pages = Math.max(1, Math.ceil(total / 50));

  return (
    <>
      <PageTitle actions={
        <div className="inline-flex rounded-md border bg-card p-0.5" role="group" aria-label="View">
          {(["timeline", "table"] as const).map((v) => (
            <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v} className={cn("min-h-10 rounded px-3 text-sm font-medium capitalize", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>{v}</button>
          ))}
        </div>
      }>Activity</PageTitle>

      <Card className="mb-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1"><Label htmlFor="f-company">Company</Label>
            <select id="f-company" className={sel} value={f.company} onChange={(e) => set("company", e.target.value)}><option value="">All companies</option>{companies.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="f-actor">Actor</Label>
            <select id="f-actor" className={sel} value={f.actor} onChange={(e) => set("actor", e.target.value)}><option value="">Anyone</option>{opts.data?.actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="f-action">Action</Label>
            <select id="f-action" className={sel} value={f.action} onChange={(e) => set("action", e.target.value)}><option value="">All actions</option>{opts.data?.actions.map((a) => <option key={a} value={a}>{a.replaceAll("_", " ").toLowerCase()}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="f-from">From</Label><Input id="f-from" type="date" className="h-11 bg-card" value={f.from} onChange={(e) => set("from", e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="f-to">To</Label><Input id="f-to" type="date" className="h-11 bg-card" value={f.to} onChange={(e) => set("to", e.target.value)} /></div>
        </div>
        {JSON.stringify(f) !== JSON.stringify(EMPTY) && <Button variant="ghost" className="mt-2 min-h-11" onClick={() => { setF(EMPTY); setPage(0); }}>Clear filters</Button>}
      </Card>

      <Card className={view === "table" ? "p-0" : ""}>
        {q.error ? <p className="p-4 text-sm text-destructive">{(q.error as Error).message}</p>
          : q.isLoading ? <div className="p-4"><SkeletonRows n={8} /></div>
          : !q.data?.length ? <Empty title="No activity matches" hint="Try widening the dates or clearing a filter." />
          : view === "timeline" ? <ActivityTimeline rows={q.data} />
          : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="px-3 py-2 font-medium">Time</th><th className="px-3 py-2 font-medium">Actor</th><th className="px-3 py-2 font-medium">Company</th><th className="px-3 py-2 font-medium">Action</th><th className="px-3 py-2 font-medium">Target</th></tr></thead>
                <tbody>
                  {q.data.map((r, i) => (
                    <tr key={`${r.created_at}-${i}`} className="border-b last:border-0 align-top">
                      <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{new Date(r.created_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</td>
                      <td className="px-3 py-2">{r.actor_name ?? "System"}</td>
                      <td className="px-3 py-2">{r.company_name ?? "—"}</td>
                      <td className="px-3 py-2">{describeEvent(r)}</td>
                      <td className="px-3 py-2 text-muted-foreground">{r.entity ? r.entity.replaceAll("_", " ") : "—"}{r.n > 1 ? ` ×${r.n}` : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>

      <div className="mt-3 flex items-center justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{total} entries · page {page + 1} of {pages}</span>
        <div className="flex gap-2">
          <Button variant="outline" className="min-h-11" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Button variant="outline" className="min-h-11" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      </div>
    </>
  );
}
