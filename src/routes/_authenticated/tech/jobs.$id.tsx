import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ArrowLeft, Car, LogIn, LogOut, MapPin, Navigation, Pause, Phone, PlayCircle } from "lucide-react";
import { minutesBetween, missingCheckoutFields } from "@/lib/checkout";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { logActivity, woDetailQuery, type WoDetail } from "@/lib/data";
import { useMe } from "@/lib/auth";
import { fmtDateTime, fmtTime, fullAddress, mapsUrl, type WoStatus } from "@/lib/format";
import { ErrorState, Loading, PriorityBadge, StatusBadge } from "@/components/fw/common";
import { JobWorkspace } from "@/components/fw/job/JobWorkspace";
import { jobNo } from "@/lib/pricing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useNotifications } from "@/lib/notifications";
import { useLocalDraft } from "@/lib/useLocalDraft";
import { requireWritten } from "@/lib/writeSafety";

export const Route = createFileRoute("/_authenticated/tech/jobs/$id")({
  loader: async ({ context, params }) => { await context.queryClient.ensureQueryData(woDetailQuery(params.id)); },
  errorComponent: ({ error }) => <ErrorState error={error} />,
  notFoundComponent: () => <ErrorState error={new Error("Job not found or not assigned to you")} />,
  head: () => ({ meta: [{ title: "Technician job — FieldWrench Pro" }, { name: "description", content: "Assigned service work order and technician job details." }, { property: "og:title", content: "Technician job — FieldWrench Pro" }, { property: "og:description", content: "Assigned service work order and technician job details." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: TechJob,
});

function TechJob() {
  const { id } = Route.useParams();
  const q = useSuspenseQuery(woDetailQuery(id));
  const { data: notifications } = useNotifications();
  const moved = notifications?.find((n) => n.work_order_id === id)?.type === "removed";
  if ((moved && !q.data) || (q.isSuccess && !q.data)) return <div className="p-4"><div role="alert" className="border-l-4 border-primary bg-accent p-3 text-sm font-semibold">This job was moved off your schedule</div><Link to="/tech" className="inline-flex min-h-12 items-center text-sm">Back to schedule</Link></div>;
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <ErrorState error={q.error ?? new Error("Job not found or not assigned to you")} retry={q.refetch} />;
  return <Job wo={q.data} moved={!!moved} />;
}

function Job({ wo, moved }: { wo: WoDetail; moved: boolean }) {
  const [tab, setTab] = useState("job");
  const qc = useQueryClient();
  const { data: me } = useMe();
  const loc = wo.locations;
  const cust = wo.customers;
  const addr = loc ? fullAddress(loc) : "";
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["wo", wo.id] });
    qc.invalidateQueries({ queryKey: ["activity", wo.id] });
    qc.invalidateQueries({ queryKey: ["time", wo.id] });
    qc.invalidateQueries({ queryKey: ["tech-sched"] });
  };

  const setStatus = useMutation({
    mutationFn: async (status: WoStatus) => {
      if (moved) throw new Error("This job was moved off your schedule");
      const { error } = await supabase.rpc("tech_job_action", { _wo: wo.id, _action: status });
      if (error) throw error;
    },
    onSuccess: (_d, s) => { toast.success(s === "en_route" ? "On your way — travel time started" : s === "in_progress" ? "Back on the job" : "Job on hold"); refresh(); },
    onError: (e) => toast.error((e as Error).message),
  });

  const checkIn = useMutation({
    mutationFn: async () => {
      if (moved) throw new Error("This job was moved off your schedule");
      const pos = await getPosition();
      const { error } = await supabase.rpc("tech_job_action", { _wo: wo.id, _action: "check_in", ... (pos ? { _position: pos } : {}) });
      if (error) throw error;
      return !!pos;
    },
    onSuccess: (gps) => { toast.success(gps ? "Checked in with location" : "Checked in"); refresh(); },
    onError: (e) => toast.error((e as Error).message),
  });

  const missing = missingCheckoutFields({
    description: wo.description, completion_notes: wo.completion_notes, status_code_id: wo.status_code_id,
    equipmentCount: wo.work_order_equipment.length, lineCount: wo.work_order_line_items.length,
    checklist: (Array.isArray(wo.checklist) ? wo.checklist : []) as { done: boolean }[],
    photoCount: wo.work_order_photos.length, signature_path: wo.signature_path,
  }, wo.job_groups?.required_fields);

  const checkOut = useMutation({
    mutationFn: async () => {
      if (moved) throw new Error("This job was moved off your schedule");
      if (missing.length) throw new Error("Complete the required fields first");
      const { error } = await supabase.rpc("tech_job_action", { _wo: wo.id, _action: "check_out" });
      if (error) throw error;
      return minutesBetween(wo.actual_start, new Date().toISOString());
    },
    onSuccess: (mins) => { toast.success(mins != null ? `Checked out · ${mins} min on site` : "Checked out"); refresh(); },
    onError: (e) => toast.error((e as Error).message),
  });

  const closed = wo.status === "completed" || wo.status === "invoiced" || wo.status === "cancelled" || !!wo.actual_end;
  const checkedIn = !!wo.actual_start;
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(timer); }, []);
  const elapsed = wo.actual_start ? minutesBetween(wo.actual_start, wo.actual_end ?? new Date(now).toISOString()) : null;
  function revealField(key: string) {
    setTab("job");
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const field = document.getElementById(`finish-${key}`);
      field?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      field?.focus({ preventScroll: true });
    }));
  }
  const timePanel = <section className="scroll-mt-36 space-y-2 border-b pb-3" id="finish-time">
    <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">Time on site</h2>{elapsed != null && <span role="status" className="text-sm tabular-nums">{elapsed} min{closed ? " total" : " elapsed"}</span>}</div>
    {checkedIn ? <div className="flex items-center justify-between gap-2"><p className="text-xs text-muted-foreground">Checked in {fmtTime(wo.actual_start)}{wo.actual_end && ` · Out ${fmtTime(wo.actual_end)}`}</p>{!closed && <Button size="sm" variant="outline" onClick={() => setStatus.mutate(wo.status === "on_hold" ? "in_progress" : "on_hold")} disabled={setStatus.isPending}>{wo.status === "on_hold" ? <PlayCircle /> : <Pause />}{wo.status === "on_hold" ? "Resume" : "Hold"}</Button>}</div> : !closed && <div className="grid grid-cols-2 gap-2"><Button variant="outline" onClick={() => setStatus.mutate("en_route")} disabled={setStatus.isPending || wo.status === "en_route"}><Car />{wo.status === "en_route" ? "En route" : "On my way"}</Button><Button onClick={() => checkIn.mutate()} disabled={checkIn.isPending}><LogIn />{checkIn.isPending ? "Checking in…" : "Check in"}</Button></div>}
  </section>;

  if (!loc || !cust) return <ErrorState error={new Error("Job details unavailable")} />;
  return (
    <div className="pb-72 md:pb-56">
      {moved && <div role="alert" className="border-l-4 border-primary bg-accent p-3 text-sm font-semibold">This job was moved off your schedule. Saving and check out are disabled; unsaved notes are kept on this device.</div>}
      <fieldset disabled={moved} className="min-w-0">
      <div className="border-b bg-card px-3 py-2">
        <Link to="/tech" className="mb-2 inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" /> Schedule</Link>
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold">{jobNo(cust.customer_number, wo.job_number)}</span>
          <StatusBadge status={wo.status} />
          <PriorityBadge priority={wo.priority} />
        </div>
        <h1 className="mt-1 font-display text-lg font-bold leading-tight">{cust.name}</h1>
        {loc.label && <p className="text-sm font-medium">{loc.label}</p>}
        <p className="flex items-start gap-1 text-sm"><MapPin className="mt-0.5 h-4 w-4 shrink-0" />{addr}{loc.access_notes && <span className="ml-1 text-muted-foreground">· {loc.access_notes}</span>}</p>
        <p className="text-sm text-muted-foreground">{wo.job_groups?.name} · {fmtTime(wo.scheduled_start)}–{fmtTime(wo.scheduled_end)}</p>
        {wo.ai_summary && <p className="mt-1 text-sm text-muted-foreground">{wo.ai_summary}</p>}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button asChild variant="outline" className="h-10 text-sm"><a href={mapsUrl(addr)} target="_blank" rel="noreferrer"><Navigation /> Directions</a></Button>
          <Button asChild variant="outline" className="h-10 text-sm" disabled={!cust.phone}><a href={cust.phone ? `tel:${cust.phone}` : undefined}><Phone /> Call</a></Button>
        </div>
      </div>

      <div className="p-3 md:p-4"><JobWorkspace wo={wo} mode="tech" tab={tab} onTab={setTab} timeExtra={timePanel} wrapExtra={<WorkPerformed key={wo.id} wo={wo} onDone={refresh} readOnly={closed} />} /></div>

      {!closed && <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-xl border-t bg-card p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:max-w-3xl">
        <div className="space-y-2">
          {!checkedIn && <p className="text-xs text-muted-foreground">Check in before checking out.</p>}
          {missing.length > 0 && <div id="missing" className="max-h-32 overflow-y-auto text-xs"><p className="font-semibold">Still needed:</p><ul className="flex flex-wrap gap-x-2 gap-y-1">{missing.map((m) => <li key={m.key}><Button variant="link" size="sm" className="h-auto min-h-8 px-0 text-xs" onClick={() => revealField(m.key)}>{m.label}</Button></li>)}</ul></div>}
          <Button className="h-12 w-full text-base" aria-describedby={missing.length ? "missing" : undefined} disabled={!checkedIn || missing.length > 0 || checkOut.isPending || moved} onClick={() => checkOut.mutate()}><LogOut />{checkOut.isPending ? "Checking out…" : "Check out"}</Button>
        </div>
      </div>}
      </fieldset>
    </div>
  );
}

function getPosition(): Promise<{ lat: number; lng: number; acc: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((res) => {
    const timer = setTimeout(() => res(null), 8000);
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(timer); res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); },
      () => { clearTimeout(timer); res(null); },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  });
}

function WorkPerformed({ wo, onDone, readOnly }: { wo: WoDetail; onDone: () => void; readOnly: boolean }) {
  const [notes, setNotes, clearDraft] = useLocalDraft(wo.id, "completion_notes", wo.completion_notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save() {
    if (notes === (wo.completion_notes ?? "")) return;
    if (saving || readOnly) return;
    setSaving(true); setError(null);
    try { requireWritten(await supabase.from("work_orders").update({ completion_notes: notes.trim() }).eq("id", wo.id).select("id").single()); clearDraft(); onDone(); } catch (e) { setError((e as Error).message); toast.error((e as Error).message); } finally { setSaving(false); }
  }
  return (
    <div className="space-y-2">
      <Textarea aria-label="Work performed" readOnly={readOnly} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={save} rows={4} maxLength={4000} />
      {!readOnly && <Button size="sm" variant="outline" onClick={save} disabled={saving || notes === (wo.completion_notes ?? "")}>{saving ? "Saving…" : "Save notes"}</Button>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
