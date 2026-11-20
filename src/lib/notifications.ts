import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMe } from "./auth";
import type { Database } from "@/integrations/supabase/types";
import { requireWritten } from "./writeSafety";
export type TechnicianNotification = Database["public"]["Tables"]["notifications"]["Row"];
export function useNotifications() {
  const { data: me } = useMe();
  return useQuery({ queryKey: ["notifications", me?.userId], enabled: !!me, queryFn: async () => {
    if (!me) return [];
    const { data, error } = await supabase.from("notifications").select("*").eq("recipient_user_id", me.userId).order("created_at", { ascending: false });
    if (error) throw error;
    return data;
  } });
}
export function useReadNotification() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  return useMutation({ mutationFn: async (id: string | null) => {
    if (!me) throw new Error("Sign in first");
    let q = supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("recipient_user_id", me.userId).is("read_at", null);
    if (id) q = q.eq("id", id);
    const result = await q.select("id");
    if (result.error) throw result.error;
    if (id) requireWritten(result);
  }, onSuccess: () => { void qc.invalidateQueries({ queryKey: ["notifications"] }); }, onError: (e) => toast.error(e.message) });
}
/** One layout-level subscription owns live jobs, alerts, and background recovery. */
export function useTechLive() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const seen = useRef(new Set<string>());
  useEffect(() => {
    if (!me) return;
    const refresh = () => {
      for (const key of ["tech-sched", "wo", "activity", "time", "notifications"]) void qc.invalidateQueries({ queryKey: [key] });
    };
    const alert = (n: TechnicianNotification) => {
      if (seen.current.has(n.id) || n.read_at) return;
      seen.current.add(n.id);
      toast(n.message, { duration: 6000 });
    };
    let stopped = false;
    let cursor = new Date().toISOString();
    const recover = async () => {
      refresh();
      const after = cursor;
      const next = new Date().toISOString();
      const { data, error } = await supabase.from("notifications").select("*").eq("recipient_user_id", me.userId).gt("created_at", after).order("created_at");
      if (!error && !stopped) { data?.forEach(alert); cursor = next; }
    };
    const ch = supabase.channel(`tech-live-${me.userId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_user_id=eq.${me.userId}` }, (p) => { alert(p.new as TechnicianNotification); refresh(); })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "notifications", filter: `recipient_user_id=eq.${me.userId}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "work_orders" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "work_order_assignments" }, refresh)
      .subscribe((status) => { if (status === "SUBSCRIBED") void recover(); });
    const visible = () => { if (document.visibilityState === "visible") void recover(); };
    const resume = () => { void recover(); };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("focus", resume);
    // Removed rows can cease matching Realtime RLS; private removal alerts and
    // a small foreground poll cover that without retaining revoked job data.
    const poll = window.setInterval(() => { if (document.visibilityState === "visible" && navigator.onLine) void recover(); }, 30000);
    return () => { stopped = true; void supabase.removeChannel(ch); clearInterval(poll); document.removeEventListener("visibilitychange", visible); window.removeEventListener("online", resume); window.removeEventListener("pageshow", resume); window.removeEventListener("focus", resume); };
  }, [me?.userId, qc]);
}