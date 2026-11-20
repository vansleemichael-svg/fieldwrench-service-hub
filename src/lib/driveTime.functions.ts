import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { dateKeyIn, driveMinutes, mapsDirectionsUrl } from "./driveTime";

const CACHE_MS = 30 * 60_000; // one Maps call per job at most every 30 minutes

export interface LeaveBy {
  leaveBy: string;
  minutes: number;
  navUrl: string;
}

/**
 * Drive time for the technician's first job of the day.
 *
 * "First job" is recomputed here from every job assigned to the caller, so a
 * hand-made request for a later job returns null and the app can only ever show
 * one "leave by" line. Any missing address, key, or Maps failure returns null so
 * the schedule simply shows nothing.
 */
export const getLeaveBy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { workOrderId: string }) => {
    if (typeof d?.workOrderId !== "string" || !/^[0-9a-f-]{36}$/i.test(d.workOrderId)) throw new Error("Invalid id");
    return { workOrderId: d.workOrderId };
  })
  .handler(async ({ data, context }): Promise<LeaveBy | null> => {
    const key = process.env["GOOGLE_MAPS_API_KEY"];
    if (!key) return null;

    // Someone with their own field identity only; office staff get no line.
    const { data: emp } = await context.supabase
      .from("employees")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!emp) return null;

    // RLS read: the caller must be able to see this job at all.
    const { data: wo, error } = await context.supabase
      .from("work_orders")
      .select("id,company_id,scheduled_date,scheduled_start,locations(address,city,state,zip)")
      .eq("id", data.workOrderId)
      .maybeSingle();
    if (error || !wo || !wo.scheduled_date || !wo.scheduled_start) return null;

    const { data: cfg } = await context.supabase
      .from("app_settings")
      .select("time_zone,company_address")
      .eq("company_id", wo.company_id)
      .maybeSingle();
    const origin = cfg?.company_address?.trim();
    if (!origin) return null;

    // The day's first assigned job, in the company's own time zone.
    // Today's or tomorrow's first job only.
    const today = dateKeyIn(new Date(), cfg?.time_zone);
    const tomorrow = dateKeyIn(new Date(Date.now() + 86_400_000), cfg?.time_zone);
    if (wo.scheduled_date !== today && wo.scheduled_date !== tomorrow) return null;
    const { data: first } = await context.supabase
      .from("work_orders")
      .select("id,assigned:work_order_assignments!inner(employee_id)")
      .eq("assigned.employee_id", emp.id)
      .eq("doc_type", "work_order")
      .neq("status", "cancelled")
      .eq("scheduled_date", wo.scheduled_date)
      .order("scheduled_start", { ascending: true })
      .order("id", { ascending: true })
      .limit(1);
    if (first?.[0]?.id !== wo.id) return null;

    const startMs = new Date(wo.scheduled_start).getTime();
    if (!Number.isFinite(startMs) || startMs < Date.now()) return null; // already started

    const l = wo.locations;
    const dest = [l?.address, [l?.city, l?.state].filter(Boolean).join(", "), l?.zip].filter(Boolean).join(" ");
    if (!dest) return null;

    const sourceKey = `${origin}|${dest}|${wo.scheduled_start}`;
    // The cache table is service-role only; reaching this point already required
    // an RLS-visible job, the caller's own employee record, and the day's first slot.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cached } = await supabaseAdmin
      .from("job_drive_times")
      .select("source_key,duration_s,leave_by,fetched_at")
      .eq("work_order_id", wo.id)
      .maybeSingle();
    if (
      cached &&
      cached.source_key === sourceKey &&
      cached.duration_s != null &&
      cached.leave_by &&
      Date.now() - new Date(cached.fetched_at).getTime() < CACHE_MS
    ) {
      return { leaveBy: cached.leave_by, minutes: driveMinutes(Number(cached.duration_s)), navUrl: mapsDirectionsUrl(origin, dest) };
    }

    let durationS: number | null = null;
    try {
      const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": key,
          "X-Goog-FieldMask": "routes.duration",
        },
        // arrivalTime is transit-only, so live traffic is read at request time and
        // the leave-by time is the job start minus that drive.
        body: JSON.stringify({
          origin: { address: origin },
          destination: { address: dest },
          travelMode: "DRIVE",
          routingPreference: "TRAFFIC_AWARE",
        }),
      });
      if (res.ok) {
        const j = (await res.json()) as { routes?: { duration?: string }[] };
        const s = j.routes?.[0]?.duration;
        if (s) durationS = Math.round(Number(s.replace(/s$/, "")));
      }
    } catch {
      return null;
    }
    if (!durationS || !Number.isFinite(durationS)) return null;

    const leaveBy = new Date(startMs - durationS * 1000);
    await supabaseAdmin
      .from("job_drive_times")
      .upsert({ work_order_id: wo.id, source_key: sourceKey, duration_s: durationS, leave_by: leaveBy.toISOString(), fetched_at: new Date().toISOString() });

    return { leaveBy: leaveBy.toISOString(), minutes: driveMinutes(durationS), navUrl: mapsDirectionsUrl(origin, dest) };
  });
