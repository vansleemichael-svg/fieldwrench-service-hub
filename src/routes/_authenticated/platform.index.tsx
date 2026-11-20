import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ActivityTimeline } from "@/components/platform/activity";
import { Card, Empty, PageTitle, SkeletonRows, Sparkline } from "@/components/platform/ui";
import { Skeleton } from "@/components/ui/skeleton";
import type { ActivityRow } from "@/lib/platformActivity";

export const Route = createFileRoute("/_authenticated/platform/")({
  head: () => ({ meta: [{ title: "Overview — FieldWrench Pro console" }, { name: "description", content: "Platform-wide numbers for FieldWrench Pro." }, { property: "og:title", content: "Overview — FieldWrench Pro console" }, { property: "og:description", content: "Platform-wide numbers for FieldWrench Pro." }] }),
  component: Overview,
});

type Point = { day: string; companies: number; active_users: number; jobs: number; invites: number };
type OverviewData = { companies: number; active_users: number; jobs_week: number; open_invites: number; series: Point[] };

function Overview() {
  const q = useQuery({ queryKey: ["platform", "overview"], queryFn: async () => { const { data, error } = await supabase.rpc("platform_overview"); if (error) throw error; return data as unknown as OverviewData; } });
  const act = useQuery({ queryKey: ["platform", "activity", "recent"], queryFn: async () => { const { data, error } = await supabase.rpc("platform_activity_page", {}); if (error) throw error; return (data ?? []) as ActivityRow[]; } });
  const s = q.data?.series ?? [];
  const cards = [
    { label: "Companies", value: q.data?.companies, series: s.map((p) => p.companies) },
    { label: "Active users (30 days)", value: q.data?.active_users, series: s.map((p) => p.active_users) },
    { label: "Jobs this week", value: q.data?.jobs_week, series: s.map((p) => p.jobs) },
    { label: "Open invites", value: q.data?.open_invites, series: s.map((p) => p.invites) },
  ];
  return (
    <>
      <PageTitle>Overview</PageTitle>
      {q.error && <p className="mb-3 text-sm text-destructive">{(q.error as Error).message}</p>}
      <div className="-mx-4 mb-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:grid md:grid-cols-4 md:overflow-visible md:px-0">
        {cards.map((c) => (
          <div key={c.label} className="w-[70%] shrink-0 snap-start rounded-lg border bg-card p-4 md:w-auto">
            <div className="text-xs font-medium text-muted-foreground">{c.label}</div>
            {q.isLoading ? <Skeleton className="mt-2 h-8 w-16" /> : <div className="mt-1 text-2xl font-bold tabular-nums">{c.value ?? 0}</div>}
            <div className="mt-2">{q.isLoading ? <Skeleton className="h-7 w-full" /> : <Sparkline values={c.series} />}</div>
            <div className="text-[11px] text-muted-foreground">Last 30 days</div>
          </div>
        ))}
      </div>
      <Card title="Recent activity" actions={<Link to="/platform/activity" className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">See all</Link>}>
        {act.isLoading ? <SkeletonRows n={4} /> : act.data?.length ? <ActivityTimeline rows={act.data.slice(0, 12)} /> : <Empty title="Nothing has happened yet" hint="Creating a company or entering a workspace shows up here." />}
      </Card>
    </>
  );
}
