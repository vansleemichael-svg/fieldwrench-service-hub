import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Bell, CheckCheck, ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Loading, ErrorState } from "@/components/fw/common";
import { useNotifications, useReadNotification, type TechnicianNotification } from "@/lib/notifications";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useSettings } from "@/lib/auth";
export const Route = createFileRoute("/_authenticated/tech/notifications")({
  head: () => ({ meta: [{ title: "Notifications — FieldWrench Pro" }, { name: "description", content: "Your private technician schedule updates." }, { property: "og:title", content: "Notifications — FieldWrench Pro" }, { property: "og:description", content: "Your private technician schedule updates." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Notifications,
});
function Notifications() {
  const { data: settings } = useSettings();
  const q = useNotifications();
  const read = useReadNotification();
  const navigate = useNavigate();
  const [message, setMessage] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  async function open(n: TechnicianNotification) {
    setOpening(n.id);
    try {
      if (!n.read_at) await read.mutateAsync(n.id);
      if (n.type === "removed" || !n.work_order_id) { setMessage(n.message); return; }
      const { data, error } = await supabase.from("work_orders").select("id").eq("id", n.work_order_id).maybeSingle();
      if (error) throw error;
      if (!data) { setMessage("This job was moved off your schedule. " + n.message); return; }
      await navigate({ to: "/tech/jobs/$id", params: { id: data.id } });
    } catch (e) { toast.error((e as Error).message); } finally { setOpening(null); }
  }
  return <div className="min-w-0 p-3 md:p-5">
    <Link to="/tech" className="inline-flex min-h-11 items-center gap-1 text-sm"><ArrowLeft className="h-4 w-4" /> Schedule</Link>
    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2"><h1 className="flex items-center gap-2 text-xl font-bold"><Bell className="h-5 w-5" /> Notifications</h1><Button variant="outline" size="sm" className="min-h-11" disabled={read.isPending || !q.data?.some((n) => !n.read_at)} onClick={() => read.mutate(null)}><CheckCheck /> Mark all read</Button></div>
    {message && <div role="status" className="my-2 border-l-4 border-primary bg-accent p-3 text-sm">{message}<Button variant="ghost" size="sm" className="mt-1 block" onClick={() => setMessage(null)}>Dismiss</Button></div>}
    {q.isLoading ? <Loading /> : q.error ? <ErrorState error={q.error} retry={q.refetch} /> : !q.data?.length ? <p className="py-5 text-sm text-muted-foreground">No notifications yet.</p> : <ul className="divide-y">{q.data.map((n) => <li key={n.id} className={!n.read_at ? "bg-accent/40" : ""}><Button variant="ghost" className="h-auto min-h-12 w-full justify-start whitespace-normal rounded-none px-2 py-3 text-left" disabled={opening === n.id} onClick={() => void open(n)}><span className="min-w-0"><span className="block text-sm">{!n.read_at && <span className="mr-1 text-primary" aria-label="Unread">●</span>}{n.message}</span><span className="mt-1 block text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString("en-US", { timeZone: settings?.time_zone ?? "America/New_York", timeZoneName: "short" })}</span></span></Button>{!n.read_at && <Button variant="ghost" size="sm" className="mb-1 min-h-10" disabled={read.isPending} onClick={() => read.mutate(n.id)}>Mark read</Button>}</li>)}</ul>}
  </div>;
}