import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Camera } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "@/lib/auth";
import { historyQuery } from "@/lib/data";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { StatusBadge } from "./common";

export function ServiceHistory({ location, equipment, excludeId, linkTo = "office" }: { location?: string | undefined; equipment?: string | undefined; excludeId?: string | undefined; linkTo?: "office" | "tech" | "none" }) {
  const { data, isLoading, error } = useQuery(historyQuery({ location, equipment }));
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading history…</p>;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  const rows = (data ?? []).filter((r) => r.work_order_id !== excludeId);
  if (!rows.length) return <p className="py-2 text-sm text-muted-foreground">No prior service on record.</p>;
  return (
    <ol className="relative space-y-4 border-l pl-5">
      {rows.map((r) => (
        <li key={r.work_order_id} className="relative">
          <span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-muted-foreground" />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{fmtDate(r.completed_at ?? r.scheduled_date)}</span>
            {linkTo === "office" ? (
              <Link to="/work-orders/$id" params={{ id: r.work_order_id }} className="font-mono text-xs text-primary hover:underline">{r.number}</Link>
            ) : (
              <span className="font-mono text-xs text-muted-foreground">{r.number}</span>
            )}
            <span className="text-muted-foreground">{r.job_group}</span>
            <StatusBadge status={r.status} />
          </div>
          <p className="mt-0.5 text-sm">{r.description}</p>
          {r.completion_notes && <p className="mt-0.5 text-sm text-muted-foreground">{r.completion_notes}</p>}
          <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
            {r.techs && <span>Tech: {r.techs}</span>}
            {r.parts && <span>Parts: {r.parts}</span>}
            {!!r.photo_count && <span className="inline-flex items-center gap-1"><Camera className="h-3 w-3" />{r.photo_count}</span>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ActivityLog({ workOrderId }: { workOrderId: string }) {
  const { data: me } = useMe();
  const { data, isLoading } = useQuery({
    queryKey: ["activity", workOrderId],
    queryFn: async () => {
      const [{ data: act }, { data: profiles }] = await Promise.all([
        supabase.from("work_order_activity").select("*").eq("work_order_id", workOrderId).order("created_at", { ascending: false }),
        supabase.from("profiles").select("id,full_name"),
      ]);
      const names = new Map((profiles ?? []).map((p) => [p.id, p.full_name]));
      return (act ?? []).map((a) => ({ ...a, who: a.actor ? names.get(a.actor) ?? "Team member" : "System" }));
    },
  });
  if (isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!data?.length) return <p className="text-sm text-muted-foreground">No activity yet.</p>;
  return (
    <ul className="space-y-2.5">
      {data.map((a) => (
        <li key={a.id} className="text-sm">
          <p className={a.kind === "note" ? "" : "text-muted-foreground"}>{a.message}</p>
          <p className="text-xs text-muted-foreground">{me?.isStaff ? `${a.who} · ` : ""}{fmtDateTime(a.created_at)}</p>
        </li>
      ))}
    </ul>
  );
}
